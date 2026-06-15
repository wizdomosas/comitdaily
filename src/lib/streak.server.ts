// Server-only streak engine. Implements the canonical streak rules:
// - A day is "complete" for a pair only when BOTH partners checked in
//   (or, in AI-partner mode, the single human user checked in).
// - Calendar dates are computed in the COMMITMENT's timezone.
// - Grace days: max 2/month/pair, reset on the 1st. Consumed only when
//   exactly one partner missed. Both miss = break (no grace consumed).
// - When a streak breaks, the row is closed with ended_at and a new
//   active row begins at 0. longest_streak persists.

export function localDateInTz(date: Date, timeZone: string): string {
  // Returns YYYY-MM-DD in the given IANA tz.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function addDays(yyyyMmDd: string, days: number): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function monthKey(yyyyMmDd: string): string {
  return yyyyMmDd.slice(0, 7); // YYYY-MM
}

type Supa = Awaited<ReturnType<typeof import("@/integrations/supabase/client.server").getAdmin>>;
// fallback type: use any to avoid coupling
type AdminClient = any;

interface StreakRow {
  id: string;
  current_streak: number;
  longest_streak: number;
  grace_days_used_this_month: number;
  grace_month: string | null;
  started_at: string | null;
  ended_at: string | null;
  last_updated: string | null;
  last_evaluated_date: string | null;
}

/**
 * Get (or create) the active streak row for a commitment.
 * Resets grace_days_used_this_month when grace_month rolls over.
 */
export async function getOrCreateActiveStreak(
  supabaseAdmin: AdminClient,
  commitmentId: string,
  today: string,
): Promise<StreakRow> {
  const { data: existing } = await supabaseAdmin
    .from("streaks")
    .select(
      "id, current_streak, longest_streak, grace_days_used_this_month, grace_month, started_at, ended_at, last_updated, last_evaluated_date",
    )
    .eq("commitment_id", commitmentId)
    .is("ended_at", null)
    .maybeSingle();

  const thisMonth = monthKey(today);

  if (existing) {
    if (existing.grace_month !== thisMonth) {
      const { data: reset } = await supabaseAdmin
        .from("streaks")
        .update({ grace_days_used_this_month: 0, grace_month: thisMonth })
        .eq("id", existing.id)
        .select(
          "id, current_streak, longest_streak, grace_days_used_this_month, grace_month, started_at, ended_at, last_updated, last_evaluated_date",
        )
        .maybeSingle();
      return reset as StreakRow;
    }
    return existing as StreakRow;
  }

  const { data: created, error } = await supabaseAdmin
    .from("streaks")
    .insert({
      commitment_id: commitmentId,
      current_streak: 0,
      longest_streak: 0,
      grace_days_used_this_month: 0,
      grace_month: thisMonth,
    })
    .select(
      "id, current_streak, longest_streak, grace_days_used_this_month, grace_month, started_at, ended_at, last_updated, last_evaluated_date",
    )
    .single();
  if (error) throw new Error(error.message);
  return created as StreakRow;
}

/**
 * Apply a "both completed today" event to the active streak.
 * Idempotent: calling multiple times for the same day yields the same state.
 */
export async function recordBothCompleted(
  supabaseAdmin: AdminClient,
  commitmentId: string,
  day: string,
): Promise<{ current: number; longest: number; extended: boolean }> {
  const row = await getOrCreateActiveStreak(supabaseAdmin, commitmentId, day);

  // Already credited for this day → no-op (idempotent).
  if (row.last_updated === day) {
    return { current: row.current_streak, longest: row.longest_streak, extended: false };
  }

  const yesterday = addDays(day, -1);
  // Continuity: previous day must be the last_updated (either both-done or
  // grace-protected). Otherwise we are starting fresh in this row.
  const continued = row.last_updated === yesterday;
  const newCurrent = (continued ? row.current_streak : 0) + 1;
  const newLongest = Math.max(row.longest_streak, newCurrent);
  const startedAt = row.started_at ?? day;

  await supabaseAdmin
    .from("streaks")
    .update({
      current_streak: newCurrent,
      longest_streak: newLongest,
      last_updated: day,
      last_evaluated_date: day,
      started_at: startedAt,
    })
    .eq("id", row.id);

  return { current: newCurrent, longest: newLongest, extended: true };
}

/**
 * Close the active streak (it just broke) and immediately open a fresh one at 0.
 * Carries longest_streak forward.
 */
async function breakStreak(
  supabaseAdmin: AdminClient,
  commitmentId: string,
  endedOn: string,
  reason: "both_missed" | "grace_exhausted",
): Promise<{ previous: number; longest: number }> {
  const row = await getOrCreateActiveStreak(supabaseAdmin, commitmentId, endedOn);
  const previous = row.current_streak;
  const longest = row.longest_streak;

  await supabaseAdmin
    .from("streaks")
    .update({ ended_at: endedOn, last_evaluated_date: endedOn })
    .eq("id", row.id);

  // Open a fresh active row, carrying longest_streak.
  await supabaseAdmin.from("streaks").insert({
    commitment_id: commitmentId,
    current_streak: 0,
    longest_streak: longest,
    grace_days_used_this_month: 0,
    grace_month: monthKey(endedOn),
  });

  await supabaseAdmin.from("activity_feed").insert({
    commitment_id: commitmentId,
    user_id: null,
    event_type: "streak_broke",
    message:
      reason === "both_missed"
        ? `Streak ended at ${previous} day${previous === 1 ? "" : "s"}.`
        : `Streak ended at ${previous} day${previous === 1 ? "" : "s"}. No grace days left.`,
  });

  return { previous, longest };
}

/**
 * Evaluate a single past day for a commitment and apply outcomes.
 * Idempotent — uses last_evaluated_date as a cursor.
 *
 * Returns the action taken so callers can log/notify.
 */
export async function evaluateDay(
  supabaseAdmin: AdminClient,
  commitmentId: string,
  day: string,
): Promise<
  | { action: "skipped"; reason: string }
  | { action: "both_done" }
  | { action: "grace_used"; remaining: number }
  | { action: "broken"; previous: number; reason: "both_missed" | "grace_exhausted" }
> {
  const { data: commitment } = await supabaseAdmin
    .from("commitments")
    .select("id, created_by, partner_id, status, ai_partner_active")
    .eq("id", commitmentId)
    .maybeSingle();
  if (!commitment) return { action: "skipped", reason: "commitment_missing" };
  if (commitment.status !== "active") return { action: "skipped", reason: "not_active" };

  const row = await getOrCreateActiveStreak(supabaseAdmin, commitmentId, day);
  if (row.last_evaluated_date && row.last_evaluated_date >= day) {
    return { action: "skipped", reason: "already_evaluated" };
  }

  const { data: checks } = await supabaseAdmin
    .from("checkins")
    .select("user_id")
    .eq("commitment_id", commitmentId)
    .eq("date", day);
  const checkedIds = new Set((checks ?? []).map((c: { user_id: string }) => c.user_id));

  const members = [commitment.created_by, commitment.partner_id].filter(Boolean) as string[];
  const aiActive = !!commitment.ai_partner_active;

  // In AI-partner mode the "pair" is the user + AI: any human checkin counts as both.
  if (aiActive) {
    if (checkedIds.size >= 1) {
      await recordBothCompleted(supabaseAdmin, commitmentId, day);
      return { action: "both_done" };
    }
    // No checkin at all in AI mode → grace logic still applies (1 missed)
  }

  if (!aiActive && members.length < 2) {
    // No partner yet — don't break or count.
    await supabaseAdmin
      .from("streaks")
      .update({ last_evaluated_date: day })
      .eq("id", row.id);
    return { action: "skipped", reason: "no_partner" };
  }

  const completedCount = aiActive ? (checkedIds.size >= 1 ? 2 : 0) : checkedIds.size;

  if (completedCount === 2) {
    await recordBothCompleted(supabaseAdmin, commitmentId, day);
    return { action: "both_done" };
  }

  if (completedCount === 0) {
    // BOTH miss → break, no grace consumed.
    const { previous } = await breakStreak(supabaseAdmin, commitmentId, day, "both_missed");
    return { action: "broken", previous, reason: "both_missed" };
  }

  // Exactly one partner missed → grace day eligible.
  const thisMonth = monthKey(day);
  const used =
    row.grace_month === thisMonth ? row.grace_days_used_this_month : 0;

  if (used < 2) {
    await supabaseAdmin
      .from("streaks")
      .update({
        grace_days_used_this_month: used + 1,
        grace_month: thisMonth,
        last_updated: day, // grace protects continuity
        last_evaluated_date: day,
      })
      .eq("id", row.id);

    await supabaseAdmin.from("activity_feed").insert({
      commitment_id: commitmentId,
      user_id: null,
      event_type: "grace_day_used",
      message: `Grace day used. Streak protected (${2 - (used + 1)} left this month).`,
    });

    return { action: "grace_used", remaining: 2 - (used + 1) };
  }

  // No grace left → break.
  const { previous } = await breakStreak(supabaseAdmin, commitmentId, day, "grace_exhausted");
  return { action: "broken", previous, reason: "grace_exhausted" };
}
