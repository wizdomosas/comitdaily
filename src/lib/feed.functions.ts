import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const MILESTONES = new Set([7, 14, 21, 30, 50, 75, 100, 150, 200, 250, 365, 500, 1000]);

export type ReactionType = "heart" | "fire" | "clap" | "muscle";

export type FeedItem = {
  id: string;
  created_at: string;
  event_type: string; // checkin | streak_extended | streak_milestone | grace_day_used | streak_broke | partner_joined | streak_restarted
  message: string;
  user: { id: string; name: string | null; avatar_url: string | null } | null;
  commitment: { id: string; commitment_type: string; target_label: string } | null;
  // checkin-specific
  checkin_id?: string | null;
  reactions?: { type: ReactionType; count: number; mine: boolean }[];
  // milestone-specific
  milestone_days?: number | null;
};

export const getFeed = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    // active or latest commitment
    const { data: commitment } = await supabase
      .from("commitments")
      .select("id, commitment_type, target_label, created_by, partner_id")
      .or(`created_by.eq.${userId},partner_id.eq.${userId}`)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!commitment) return { items: [] as FeedItem[], commitmentId: null as string | null };

    const { data: events } = await supabase
      .from("activity_feed")
      .select("id, created_at, event_type, message, user_id")
      .eq("commitment_id", commitment.id)
      .order("created_at", { ascending: false })
      .limit(100);

    const evts = events ?? [];
    const userIds = Array.from(new Set(evts.map((e) => e.user_id).filter(Boolean))) as string[];

    const { data: profiles } = userIds.length
      ? await supabase.from("profiles").select("id, name, avatar_url").in("id", userIds)
      : { data: [] as { id: string; name: string | null; avatar_url: string | null }[] };
    const profMap = new Map((profiles ?? []).map((p) => [p.id, p]));

    // For checkin events, find matching checkin row + reactions
    const checkinEvts = evts.filter((e) => e.event_type === "checkin" && e.user_id);
    const checkinKeyToId = new Map<string, string>();
    if (checkinEvts.length) {
      // fetch all checkins for this commitment
      const { data: checkins } = await supabase
        .from("checkins")
        .select("id, user_id, date")
        .eq("commitment_id", commitment.id);
      for (const c of checkins ?? []) {
        checkinKeyToId.set(`${c.user_id}|${c.date}`, c.id);
      }
    }

    const checkinIds: string[] = [];
    for (const e of checkinEvts) {
      const date = e.created_at.slice(0, 10);
      const key = `${e.user_id}|${date}`;
      const cid = checkinKeyToId.get(key);
      if (cid) checkinIds.push(cid);
    }

    const { data: reactions } = checkinIds.length
      ? await supabase
          .from("reactions")
          .select("checkin_id, from_user_id, reaction_type")
          .in("checkin_id", checkinIds)
      : { data: [] as { checkin_id: string; from_user_id: string; reaction_type: string }[] };

    const rxMap = new Map<string, { type: ReactionType; count: number; mine: boolean }[]>();
    for (const r of reactions ?? []) {
      const list = rxMap.get(r.checkin_id) ?? [];
      const existing = list.find((x) => x.type === r.reaction_type);
      if (existing) {
        existing.count += 1;
        if (r.from_user_id === userId) existing.mine = true;
      } else {
        list.push({
          type: r.reaction_type as ReactionType,
          count: 1,
          mine: r.from_user_id === userId,
        });
      }
      rxMap.set(r.checkin_id, list);
    }

    const items: FeedItem[] = evts.map((e) => {
      const base: FeedItem = {
        id: e.id,
        created_at: e.created_at,
        event_type: e.event_type,
        message: e.message,
        user: e.user_id ? (profMap.get(e.user_id) ?? null) : null,
        commitment: {
          id: commitment.id,
          commitment_type: commitment.commitment_type,
          target_label: commitment.target_label,
        },
      };
      if (e.event_type === "checkin") {
        const date = e.created_at.slice(0, 10);
        const cid = e.user_id ? checkinKeyToId.get(`${e.user_id}|${date}`) : null;
        base.checkin_id = cid ?? null;
        base.reactions = cid ? (rxMap.get(cid) ?? []) : [];
      }
      if (e.event_type === "streak_extended") {
        const m = /to (\d+) day/.exec(e.message);
        const n = m ? Number(m[1]) : null;
        base.milestone_days = n;
        if (n && MILESTONES.has(n)) base.event_type = "streak_milestone";
      }
      return base;
    });

    return { items, commitmentId: commitment.id };
  });

const toggleSchema = z.object({
  checkinId: z.string().uuid(),
  reactionType: z.enum(["heart", "fire", "clap", "muscle"]),
});

export const toggleReaction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => toggleSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: existing } = await supabase
      .from("reactions")
      .select("id")
      .eq("checkin_id", data.checkinId)
      .eq("from_user_id", userId)
      .eq("reaction_type", data.reactionType)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase.from("reactions").delete().eq("id", existing.id);
      if (error) throw new Error(error.message);
      return { ok: true as const, removed: true };
    }

    const { error } = await supabase.from("reactions").insert({
      checkin_id: data.checkinId,
      from_user_id: userId,
      reaction_type: data.reactionType,
    });
    if (error) throw new Error(error.message);

    // Push notification to the check-in's owner
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { sendPushToUser } = await import("@/lib/push.server");
      const { data: checkin } = await supabaseAdmin
        .from("checkins")
        .select("user_id")
        .eq("id", data.checkinId)
        .maybeSingle();
      if (checkin && checkin.user_id !== userId) {
        const { data: me } = await supabaseAdmin
          .from("profiles")
          .select("name")
          .eq("id", userId)
          .maybeSingle();
        const myName = me?.name?.trim() || "Your partner";
        const emoji =
          data.reactionType === "heart"
            ? "❤️"
            : data.reactionType === "fire"
              ? "🔥"
              : data.reactionType === "clap"
                ? "👏"
                : "💪";
        await sendPushToUser(checkin.user_id, "reactions", {
          title: `${myName} reacted to your check-in`,
          body: `${myName} sent you ${emoji}`,
          url: "/feed",
          tag: `reaction-${data.checkinId}-${userId}-${data.reactionType}`,
        });
      }
    } catch (err) {
      console.warn("[push] reaction notify failed", err);
    }

    return { ok: true as const, removed: false };
  });
