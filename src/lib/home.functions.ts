import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const checkinSchema = z.object({ commitmentId: z.string().uuid() });
const reactionSchema = z.object({
  checkinId: z.string().uuid(),
  reactionType: z.enum(["heart", "fire", "clap", "muscle"]),
});

function todayLocal(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function yesterdayLocal(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const performCheckin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => checkinSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const today = todayLocal();

    // Verify membership
    const { data: commitment, error: cErr } = await supabase
      .from("commitments")
      .select("id, created_by, partner_id, status, commitment_type, ai_partner_active")
      .eq("id", data.commitmentId)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!commitment) throw new Error("Commitment not found");
    if (commitment.status !== "active") throw new Error("Commitment is not active");
    if (commitment.created_by !== userId && commitment.partner_id !== userId) {
      throw new Error("Not a member of this commitment");
    }

    // Already checked in?
    const { data: existing } = await supabase
      .from("checkins")
      .select("id")
      .eq("commitment_id", data.commitmentId)
      .eq("user_id", userId)
      .eq("date", today)
      .maybeSingle();

    if (existing) return { ok: true as const, alreadyDone: true };

    const { error: insErr } = await supabase.from("checkins").insert({
      commitment_id: data.commitmentId,
      user_id: userId,
      date: today,
    });
    if (insErr) throw new Error(insErr.message);

    // Activity feed
    await supabase.from("activity_feed").insert({
      commitment_id: data.commitmentId,
      user_id: userId,
      event_type: "checkin",
      message: "Checked in for today.",
    });

    // Streak update — use admin to upsert
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Find today's checkins for both members
    const { data: todays } = await supabaseAdmin
      .from("checkins")
      .select("user_id")
      .eq("commitment_id", data.commitmentId)
      .eq("date", today);
    const userIds = new Set((todays ?? []).map((r) => r.user_id));

    const members = [commitment.created_by, commitment.partner_id].filter(Boolean) as string[];
    // When AI partner is active (primary or bridge mode), single-user check-in advances streak.
    const bothCheckedIn = commitment.ai_partner_active
      ? userIds.has(userId)
      : members.length === 2 && members.every((id) => userIds.has(id));

    if (bothCheckedIn) {
      const { data: streak } = await supabaseAdmin
        .from("streaks")
        .select("id, current_streak, longest_streak, last_updated")
        .eq("commitment_id", data.commitmentId)
        .maybeSingle();

      const yest = yesterdayLocal();
      const continued = streak?.last_updated === yest;
      const newCurrent = (continued ? streak.current_streak : 0) + 1;
      const longest = Math.max(streak?.longest_streak ?? 0, newCurrent);

      if (streak) {
        await supabaseAdmin
          .from("streaks")
          .update({
            current_streak: newCurrent,
            longest_streak: longest,
            last_updated: today,
          })
          .eq("id", streak.id);
      } else {
        await supabaseAdmin.from("streaks").insert({
          commitment_id: data.commitmentId,
          current_streak: newCurrent,
          longest_streak: longest,
          last_updated: today,
          grace_days_used_this_month: 0,
        });
      }

      await supabaseAdmin.from("activity_feed").insert({
        commitment_id: data.commitmentId,
        user_id: userId,
        event_type: "streak_extended",
        message: `Streak extended to ${newCurrent} day${newCurrent === 1 ? "" : "s"}.`,
      });

      // Push: milestone notification to both members
      const MILESTONES = new Set([7, 14, 30, 60, 100]);
      if (MILESTONES.has(newCurrent)) {
        const { sendPushToUser } = await import("@/lib/push.server");
        const { data: profs } = await supabaseAdmin
          .from("profiles")
          .select("id, name")
          .in("id", members);
        const nameById = new Map((profs ?? []).map((p) => [p.id, p.name]));
        for (const uid of members) {
          const partnerName =
            nameById.get(uid === members[0] ? members[1] ?? "" : members[0]) ?? "Your partner";
          await sendPushToUser(uid, "streak_milestone", {
            title: `${newCurrent} days. Together.`,
            body: `You and ${partnerName} have shown up ${newCurrent} days straight.`,
            url: "/home",
            tag: `milestone-${commitment.id}-${newCurrent}`,
          });
        }
      }
    }

    // Push: notify the OTHER partner that this user checked in.
    if (!commitment.ai_partner_active) {
      const partnerId =
        commitment.created_by === userId ? commitment.partner_id : commitment.created_by;
      if (partnerId) {
        const { sendPushToUser } = await import("@/lib/push.server");
        const { data: me } = await supabaseAdmin
          .from("profiles")
          .select("name")
          .eq("id", userId)
          .maybeSingle();
        const { data: streakRow } = await supabaseAdmin
          .from("streaks")
          .select("current_streak")
          .eq("commitment_id", data.commitmentId)
          .maybeSingle();
        const myName = me?.name?.trim() || "Your partner";
        const streakDays = streakRow?.current_streak ?? 0;
        await sendPushToUser(partnerId, "partner_checkin", {
          title: `${myName} showed up today.`,
          body: `Don't leave them waiting. Your streak is at ${streakDays} day${streakDays === 1 ? "" : "s"}.`,
          url: "/home",
          tag: `partner-checkin-${today}`,
        });
      }
    }

    return { ok: true as const, alreadyDone: false, bothCheckedIn };
  });

export const sendReaction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => reactionSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase.from("reactions").insert({
      checkin_id: data.checkinId,
      from_user_id: userId,
      reaction_type: data.reactionType,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const missedCheckin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => checkinSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: commitment, error: cErr } = await supabase
      .from("commitments")
      .select("id, created_by, partner_id, status")
      .eq("id", data.commitmentId)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!commitment) throw new Error("Commitment not found");
    if (commitment.created_by !== userId && commitment.partner_id !== userId) {
      throw new Error("Not a member of this commitment");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: streak } = await supabaseAdmin
      .from("streaks")
      .select("id, current_streak, longest_streak, grace_days_used_this_month, last_updated")
      .eq("commitment_id", data.commitmentId)
      .maybeSingle();

    const used = streak?.grace_days_used_this_month ?? 0;
    const current = streak?.current_streak ?? 0;
    const today = todayLocal();

    if (used < 2) {
      if (streak) {
        await supabaseAdmin
          .from("streaks")
          .update({ grace_days_used_this_month: used + 1 })
          .eq("id", streak.id);
      } else {
        await supabaseAdmin.from("streaks").insert({
          commitment_id: data.commitmentId,
          current_streak: 0,
          longest_streak: 0,
          grace_days_used_this_month: 1,
          last_updated: today,
        });
      }
      await supabaseAdmin.from("activity_feed").insert({
        commitment_id: data.commitmentId,
        user_id: userId,
        event_type: "grace_day_used",
        message: "Grace day used. Streak protected.",
      });
      return {
        ok: true as const,
        graceUsed: true,
        graceRemaining: Math.max(0, 2 - (used + 1)),
        currentStreak: current,
        previousStreak: current,
      };
    }

    if (streak) {
      await supabaseAdmin
        .from("streaks")
        .update({ current_streak: 0, last_updated: today })
        .eq("id", streak.id);
    }
    await supabaseAdmin.from("activity_feed").insert({
      commitment_id: data.commitmentId,
      user_id: userId,
      event_type: "streak_broke",
      message: `Streak ended at ${current} day${current === 1 ? "" : "s"}.`,
    });

    return {
      ok: true as const,
      graceUsed: false,
      graceRemaining: 0,
      currentStreak: 0,
      previousStreak: current,
    };
  });
