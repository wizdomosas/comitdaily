// Server-only push sender. Never import from client-reachable modules at top level.
import webpush from "web-push";
import { VAPID_PUBLIC_KEY } from "./push-config";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

let configured = false;
function ensureConfigured() {
  if (configured) return;
  const subject = process.env.VAPID_SUBJECT || "mailto:hello@commit.app";
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!privateKey) {
    throw new Error("VAPID_PRIVATE_KEY is not configured");
  }
  webpush.setVapidDetails(subject, VAPID_PUBLIC_KEY, privateKey);
  configured = true;
}

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
};

export type NotificationKind =
  | "partner_checkin"
  | "daily_reminder"
  | "streak_milestone"
  | "streak_broke"
  | "grace_used"
  | "partner_inactive"
  | "reactions";

/** Send a push notification to a single user, respecting their preferences.
 * Silently swallows errors so notification failures never break a write. */
export async function sendPushToUser(
  userId: string,
  kind: NotificationKind,
  payload: PushPayload
): Promise<void> {
  try {
    ensureConfigured();
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("push_subscription, notification_preferences")
      .eq("id", userId)
      .maybeSingle();

    const sub = profile?.push_subscription as
      | { endpoint: string; keys: { p256dh: string; auth: string } }
      | null
      | undefined;
    if (!sub || !sub.endpoint) return;

    const prefs = (profile?.notification_preferences ?? {}) as Record<string, boolean>;
    if (prefs[kind] === false) return;

    await webpush.sendNotification(
      sub as webpush.PushSubscription,
      JSON.stringify(payload),
      { TTL: 60 * 60 * 24 }
    );
  } catch (err: unknown) {
    const status = (err as { statusCode?: number })?.statusCode;
    // Stale subscription — clear it
    if (status === 404 || status === 410) {
      try {
        await supabaseAdmin
          .from("profiles")
          .update({ push_subscription: null })
          .eq("id", userId);
      } catch {
        /* ignore */
      }
    } else {
      console.warn("[push] send failed", err);
    }
  }
}
