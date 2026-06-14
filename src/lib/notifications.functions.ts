import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const subSchema = z.object({
  subscription: z.record(z.string(), z.unknown()),
});

export const savePushSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => subSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("profiles")
      .update({ push_subscription: data.subscription as never })
      .eq("id", userId);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

const tzSchema = z.object({ timezone: z.string().min(1).max(64) });

export const saveTimezone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => tzSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("profiles")
      .update({ timezone: data.timezone })
      .eq("id", userId);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

const prefsSchema = z.object({
  partner_checkin: z.boolean().optional(),
  daily_reminder: z.boolean().optional(),
  streak_milestone: z.boolean().optional(),
  partner_inactive: z.boolean().optional(),
  reactions: z.boolean().optional(),
});

export const saveNotificationPreferences = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => prefsSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: existing } = await supabase
      .from("profiles")
      .select("notification_preferences")
      .eq("id", userId)
      .maybeSingle();
    const merged = {
      ...((existing?.notification_preferences as Record<string, boolean>) ?? {}),
      ...data,
    };
    const { error } = await supabase
      .from("profiles")
      .update({ notification_preferences: merged as never })
      .eq("id", userId);
    if (error) throw new Error(error.message);
    return { ok: true as const, preferences: merged };
  });
