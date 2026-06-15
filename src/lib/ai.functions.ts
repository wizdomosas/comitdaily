import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const COMMITMENT_LABEL: Record<string, string> = {
  walk_daily: "Walk Daily",
  exercise_daily: "Exercise Daily",
  drink_water: "Drink Water Daily",
  pray_daily: "Pray Daily",
  bible_study: "Bible Study Daily",
  morning_devotion: "Morning Devotion",
  read_daily: "Read Daily",
  journal_daily: "Journal Daily",
  study_daily: "Study Daily",
};

const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
// Lovable AI Gateway model (Claude-class). If unavailable, fallback to gemini flash.
const MODEL = "google/gemini-3-flash-preview";

function localDateStr(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function todayStr() {
  return localDateStr(new Date());
}
function dayName(d: Date) {
  return d.toLocaleDateString("en-US", { weekday: "long" });
}
function last7Dates(): string[] {
  const out: string[] = [];
  const d = new Date();
  for (let i = 6; i >= 0; i--) {
    const dd = new Date(d);
    dd.setDate(d.getDate() - i);
    out.push(localDateStr(dd));
  }
  return out;
}

async function callAi(systemPrompt: string, userPrompt: string): Promise<string> {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("LOVABLE_API_KEY missing");

  const res = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      max_tokens: 200,
      temperature: 0.8,
    }),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    if (res.status === 429) throw new Error("Rate limited — please try again in a moment.");
    if (res.status === 402) throw new Error("AI credits exhausted. Add credits to continue.");
    throw new Error(`AI gateway error ${res.status}: ${txt.slice(0, 200)}`);
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Empty AI response");
  return text;
}

/* ----------------------------- shared loader ----------------------------- */

async function loadContext(
  supabase: import("@supabase/supabase-js").SupabaseClient,
  userId: string,
  commitmentId: string,
) {
  const { data: commitment } = await supabase
    .from("commitments")
    .select("id, commitment_type, target_label, created_by, partner_id, ai_partner_active, ai_partner_mode")
    .eq("id", commitmentId)
    .maybeSingle();
  if (!commitment) throw new Error("Commitment not found");
  if (commitment.created_by !== userId && commitment.partner_id !== userId)
    throw new Error("Not a member");

  const { data: profile } = await supabase
    .from("profiles")
    .select("name")
    .eq("id", userId)
    .maybeSingle();

  const { data: streak } = await supabase
    .from("streaks")
    .select("current_streak")
    .eq("commitment_id", commitmentId)
    .is("ended_at", null)
    .maybeSingle();

  const dates = last7Dates();
  const { data: checkins } = await supabase
    .from("checkins")
    .select("date, user_id")
    .eq("commitment_id", commitmentId)
    .eq("user_id", userId)
    .in("date", dates);

  const checkedSet = new Set((checkins ?? []).map((c) => c.date));
  const history = dates.map((d) => checkedSet.has(d));

  return {
    commitment,
    name: profile?.name ?? "friend",
    streak: streak?.current_streak ?? 0,
    history, // last 7 days, oldest -> today
    label: COMMITMENT_LABEL[commitment.commitment_type] ?? commitment.commitment_type,
  };
}

/* --------------------------- daily message ------------------------------- */

const idSchema = z.object({ commitmentId: z.string().uuid() });

export const getDailyAiMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const today = todayStr();

    // Already have today's message?
    const { data: existing } = await supabase
      .from("ai_messages")
      .select("id, message, created_at")
      .eq("commitment_id", data.commitmentId)
      .eq("user_id", userId)
      .eq("message_type", "daily_checkin")
      .gte("created_at", `${today}T00:00:00`)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existing) return { message: existing.message, cached: true };

    const ctx = await loadContext(supabase, userId, data.commitmentId);
    const missedYesterday = ctx.history[5] === false; // index 5 = yesterday

    const systemPrompt = `You are an accountability partner inside an app called Commit. Your user has committed to ${ctx.label} — specifically ${ctx.commitment.target_label}.

Your job is to send them a short, human daily message that motivates them to check in today.

Rules:
- Maximum 2 sentences
- Never use generic phrases like "You got this" or "Keep it up" — be specific to their commitment
- Reference their streak if it is above 5 days
- If they missed yesterday, acknowledge it briefly and move forward — do not dwell
- Sound like a thoughtful friend, not a bot
- No emojis unless it feels completely natural
- Do not start with "Hey" or "Hi [name]"`;

    const userPrompt = `Current context:
- User name: ${ctx.name}
- Commitment: ${ctx.label}, ${ctx.commitment.target_label}
- Current streak: ${ctx.streak} days
- Last 7 days (oldest to today): ${ctx.history.map((b) => (b ? "✓" : "·")).join(" ")}
- Missed yesterday: ${missedYesterday ? "yes" : "no"}
- Today is: ${dayName(new Date())}

Write the message now.`;

    const message = await callAi(systemPrompt, userPrompt);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("ai_messages").insert({
      commitment_id: data.commitmentId,
      user_id: userId,
      message,
      message_type: "daily_checkin",
    });

    return { message, cached: false };
  });

/* -------------------------- check-in response ---------------------------- */

export const getCheckinResponse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const ctx = await loadContext(supabase, userId, data.commitmentId);

    const systemPrompt = `The user just checked in for ${ctx.label}. Their streak is now ${ctx.streak} days.

Send a 1-2 sentence response acknowledging their check-in.
Be warm and specific.
Reference the streak number if above 7.
Do not be over-enthusiastic.
Sound calm and genuine.`;

    const userPrompt = `User: ${ctx.name}. Commitment: ${ctx.commitment.target_label}. Streak: ${ctx.streak}. Write the response.`;

    const message = await callAi(systemPrompt, userPrompt);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("ai_messages").insert({
      commitment_id: data.commitmentId,
      user_id: userId,
      message,
      message_type: "response",
    });

    return { message };
  });

/* ------------------------------- bridge ---------------------------------- */

export const evaluateAiBridge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: commitment } = await supabase
      .from("commitments")
      .select("id, created_by, partner_id, ai_partner_active, ai_partner_mode, status")
      .eq("id", data.commitmentId)
      .maybeSingle();
    if (!commitment) throw new Error("Commitment not found");
    if (commitment.created_by !== userId && commitment.partner_id !== userId)
      throw new Error("Not a member");
    if (commitment.status !== "active") return { bridgeActive: !!commitment.ai_partner_active };
    if (commitment.ai_partner_mode === "primary") return { bridgeActive: true };

    const partnerId =
      commitment.created_by === userId ? commitment.partner_id : commitment.created_by;
    if (!partnerId) return { bridgeActive: !!commitment.ai_partner_active };

    // Last partner check-in
    const { data: lastPartner } = await supabase
      .from("checkins")
      .select("date")
      .eq("commitment_id", data.commitmentId)
      .eq("user_id", partnerId)
      .order("date", { ascending: false })
      .limit(1)
      .maybeSingle();

    const today = new Date();
    const last = lastPartner ? new Date(lastPartner.date + "T00:00:00") : null;
    const daysAway = last
      ? Math.floor((today.getTime() - last.getTime()) / 86_400_000)
      : 999;

    const shouldActivate = daysAway >= 7;

    if (shouldActivate && !commitment.ai_partner_active) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin
        .from("commitments")
        .update({ ai_partner_active: true, ai_partner_mode: "bridge" })
        .eq("id", commitment.id);
      await supabaseAdmin.from("activity_feed").insert({
        commitment_id: commitment.id,
        user_id: userId,
        event_type: "ai_bridge_active",
        message: "AI bridge active — your streak is protected.",
      });
      return { bridgeActive: true, justActivated: true, daysAway };
    }

    return { bridgeActive: !!commitment.ai_partner_active, daysAway };
  });
