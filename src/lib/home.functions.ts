import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const checkinSchema = z.object({ commitmentId: z.string().uuid() });
const reactionSchema = z.object({
  checkinId: z.string().uuid(),
  reactionType: z.enum(["heart", "fire", "clap", "muscle"]),
});

export const performCheckin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => checkinSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Verify membership + load timezone-aware fields
    const { data: commitment, error: cErr } = await supabase
      .from("commitments")
      .select(
        "id, created_by, partner_id, status, commitment_type, ai_partner_active, timezone",
      )
      .eq("id", data.commitmentId)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!commitment) throw new Error("Commitment not found");
    if (commitment.status !== "active") throw new Error("Commitment is not active");
    if (commitment.created_by !== userId && commitment.partner_id !== userId) {
      throw new Error("Not a member of this commitment");
    }

    const { localDateInTz, recordBothCompleted } = await import("@/lib/streak.server");
    const tz = (commitment as { timezone?: string }).timezone || "UTC";
    const today = localDateInTz(new Date(), tz);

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

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Determine if BOTH partners have now completed today.
    const { data: todays } = await supabaseAdmin
      .from("checkins")
      .select("user_id")
      .eq("commitment_id", data.commitmentId)
      .eq("date", today);
    const checkedIds = new Set((todays ?? []).map((r) => r.user_id));

    const members = [commitment.created_by, commitment.partner_id].filter(Boolean) as string[];
    const aiActive = !!commitment.ai_partner_active;
    const bothCheckedIn = aiActive
      ? checkedIds.has(userId)
      : members.length === 2 && members.every((id) => checkedIds.has(id));

    let newCurrentStreak = 0;
    if (bothCheckedIn) {
      const result = await recordBothCompleted(supabaseAdmin, data.commitmentId, today);
      newCurrentStreak = result.current;

      await supabaseAdmin.from("activity_feed").insert({
        commitment_id: data.commitmentId,
        user_id: userId,
        event_type: "streak_extended",
        message: `Streak extended to ${result.current} day${result.current === 1 ? "" : "s"}.`,
      });

      // Milestone push to both members
      const MILESTONES = new Set([7, 14, 30, 60, 100]);
      if (MILESTONES.has(result.current)) {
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
            title: `${result.current} days. Together.`,
            body: `You and ${partnerName} have shown up ${result.current} days straight.`,
            url: "/home",
            tag: `milestone-${commitment.id}-${result.current}`,
          });
        }
      }
    }

    // Push: notify the OTHER partner that this user checked in.
    if (!aiActive) {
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
          .is("ended_at", null)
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

    return {
      ok: true as const,
      alreadyDone: false,
      bothCheckedIn,
      currentStreak: newCurrentStreak,
    };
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

/**
 * "Skip today" UX action. The authoritative streak evaluation runs at
 * midnight (local) via the streak-rollover cron — this server function
 * only surfaces current state to the UI so the user immediately sees
 * the consequence of skipping. No streak mutation happens here.
 */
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
      .select("current_streak, grace_days_used_this_month")
      .eq("commitment_id", data.commitmentId)
      .is("ended_at", null)
      .maybeSingle();

    const used = streak?.grace_days_used_this_month ?? 0;
    const current = streak?.current_streak ?? 0;
    const graceAvailable = used < 2;

    return {
      ok: true as const,
      graceUsed: graceAvailable,
      graceRemaining: Math.max(0, 2 - used - (graceAvailable ? 1 : 0)),
      currentStreak: current,
      previousStreak: current,
    };
  });
