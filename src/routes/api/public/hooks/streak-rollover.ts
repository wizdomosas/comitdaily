// Hourly cron: for every active commitment whose timezone just crossed midnight,
// evaluate yesterday (BOTH checked / one missed / both missed) and apply
// streak/grace consequences. Idempotent — safe to run multiple times.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/streak-rollover")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apikey = request.headers.get("apikey");
        if (!apikey || apikey !== process.env.SUPABASE_PUBLISHABLE_KEY) {
          return new Response("unauthorized", { status: 401 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sendPushToUser } = await import("@/lib/push.server");
        const { localDateInTz, addDays, evaluateDay } = await import("@/lib/streak.server");

        const { data: commitments } = await supabaseAdmin
          .from("commitments")
          .select("id, created_by, partner_id, timezone, ai_partner_active")
          .eq("status", "active");

        const now = new Date();
        let evaluated = 0;
        let broken = 0;
        let graceUsed = 0;

        for (const c of commitments ?? []) {
          const tz = c.timezone || "UTC";
          // Determine local hour to ensure we only roll over once per day at ~midnight.
          let localHour: number;
          let localToday: string;
          try {
            const parts = new Intl.DateTimeFormat("en-CA", {
              timeZone: tz,
              hour: "2-digit",
              hour12: false,
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            }).formatToParts(now);
            const get = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
            localHour = Number(get("hour"));
            localToday = localDateInTz(now, tz);
          } catch {
            continue;
          }
          // Only act in the first hour after midnight local — keeps load light & deterministic.
          if (localHour !== 0) continue;

          const yesterday = addDays(localToday, -1);
          const result = await evaluateDay(supabaseAdmin, c.id, yesterday);
          evaluated++;

          const members = [c.created_by, c.partner_id].filter(Boolean) as string[];

          if (result.action === "broken") {
            broken++;
            for (const uid of members) {
              await sendPushToUser(uid, "streak_broke", {
                title: "Your streak ended.",
                body:
                  result.reason === "both_missed"
                    ? `You ended at ${result.previous} day${result.previous === 1 ? "" : "s"}. A new one starts today.`
                    : `Grace days are gone. You ended at ${result.previous} day${result.previous === 1 ? "" : "s"}.`,
                url: "/home",
                tag: `streak-broke-${c.id}-${yesterday}`,
              });
            }
          } else if (result.action === "grace_used") {
            graceUsed++;
            for (const uid of members) {
              await sendPushToUser(uid, "grace_used", {
                title: "Grace day used.",
                body: `Your streak is protected. ${result.remaining} grace day${result.remaining === 1 ? "" : "s"} left this month.`,
                url: "/home",
                tag: `grace-${c.id}-${yesterday}`,
              });
            }
          }
        }

        return Response.json({ ok: true, evaluated, broken, graceUsed });
      },
    },
  },
});
