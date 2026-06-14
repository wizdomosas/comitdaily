// Hourly cron endpoint. For each user whose local time is 20:xx, if they haven't
// checked in today on their active commitment, send a reminder push.
// Also sends "partner_inactive" warnings when a partner has been silent 3+ days.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/daily-reminder")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Lightweight shared-secret check via apikey header (Supabase anon key)
        const apikey = request.headers.get("apikey");
        if (!apikey || apikey !== process.env.SUPABASE_PUBLISHABLE_KEY) {
          return new Response("unauthorized", { status: 401 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sendPushToUser } = await import("@/lib/push.server");

        // Pull all users with a timezone + active commitment
        const { data: profiles } = await supabaseAdmin
          .from("profiles")
          .select("id, name, timezone, push_subscription");

        const now = new Date();
        let remindersSent = 0;
        let inactiveSent = 0;

        for (const p of profiles ?? []) {
          if (!p.timezone || !p.push_subscription) continue;

          // What hour is it in the user's timezone?
          let localHour: number;
          let localDate: string;
          try {
            const parts = new Intl.DateTimeFormat("en-CA", {
              timeZone: p.timezone,
              hour: "2-digit",
              hour12: false,
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            }).formatToParts(now);
            const get = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
            localHour = Number(get("hour"));
            localDate = `${get("year")}-${get("month")}-${get("day")}`;
          } catch {
            continue;
          }
          if (localHour !== 20) continue;

          // Find active commitment for this user
          const { data: commitment } = await supabaseAdmin
            .from("commitments")
            .select("id, created_by, partner_id, commitment_type, target_label")
            .eq("status", "active")
            .or(`created_by.eq.${p.id},partner_id.eq.${p.id}`)
            .order("started_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (!commitment) continue;

          // Already checked in today?
          const { data: todayCheckin } = await supabaseAdmin
            .from("checkins")
            .select("id")
            .eq("commitment_id", commitment.id)
            .eq("user_id", p.id)
            .eq("date", localDate)
            .maybeSingle();
          if (todayCheckin) continue;

          // De-dupe via notification_log
          const { data: alreadyLogged } = await supabaseAdmin
            .from("notification_log")
            .select("id")
            .eq("user_id", p.id)
            .eq("kind", "daily_reminder")
            .eq("dedupe_key", localDate)
            .maybeSingle();
          if (alreadyLogged) continue;

          await sendPushToUser(p.id, "daily_reminder", {
            title: "Today's commitment is still waiting.",
            body: `${commitment.commitment_type} · ${commitment.target_label}`,
            url: "/checkin",
            tag: `daily-${localDate}`,
          });
          await supabaseAdmin
            .from("notification_log")
            .insert({ user_id: p.id, kind: "daily_reminder", dedupe_key: localDate });
          remindersSent++;

          // Partner-inactive check — has the partner been silent 3+ days?
          const partnerId =
            commitment.created_by === p.id ? commitment.partner_id : commitment.created_by;
          if (partnerId) {
            const threeDaysAgo = new Date();
            threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
            const cutoff = threeDaysAgo.toISOString().slice(0, 10);
            const { data: recent } = await supabaseAdmin
              .from("checkins")
              .select("id")
              .eq("commitment_id", commitment.id)
              .eq("user_id", partnerId)
              .gte("date", cutoff)
              .limit(1);
            if (!recent || recent.length === 0) {
              const inactiveKey = `${localDate}-partner-${partnerId}`;
              const { data: alreadyInactive } = await supabaseAdmin
                .from("notification_log")
                .select("id")
                .eq("user_id", p.id)
                .eq("kind", "partner_inactive")
                .eq("dedupe_key", inactiveKey)
                .maybeSingle();
              if (!alreadyInactive) {
                await sendPushToUser(p.id, "partner_inactive", {
                  title: "Checking in on your streak",
                  body: "Your partner hasn't been active. Commit is watching over your streak.",
                  url: "/home",
                });
                await supabaseAdmin.from("notification_log").insert({
                  user_id: p.id,
                  kind: "partner_inactive",
                  dedupe_key: inactiveKey,
                });
                inactiveSent++;
              }
            }
          }
        }

        return Response.json({ ok: true, remindersSent, inactiveSent });
      },
    },
  },
});
