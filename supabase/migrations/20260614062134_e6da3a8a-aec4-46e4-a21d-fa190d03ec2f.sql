ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS push_subscription jsonb,
  ADD COLUMN IF NOT EXISTS notification_preferences jsonb NOT NULL DEFAULT '{"partner_checkin":true,"daily_reminder":true,"streak_milestone":true,"partner_inactive":true,"reactions":true}'::jsonb,
  ADD COLUMN IF NOT EXISTS timezone text;

-- Track sent reminders so the hourly cron doesn't double-send
CREATE TABLE IF NOT EXISTS public.notification_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  dedupe_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, dedupe_key)
);

GRANT SELECT, INSERT ON public.notification_log TO authenticated;
GRANT ALL ON public.notification_log TO service_role;
ALTER TABLE public.notification_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users read own notif log" ON public.notification_log
  FOR SELECT TO authenticated USING (auth.uid() = user_id);