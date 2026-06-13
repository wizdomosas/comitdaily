
-- 1) Extend commitments
ALTER TABLE public.commitments
  ADD COLUMN IF NOT EXISTS ai_partner_active boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ai_partner_mode text;

ALTER TABLE public.commitments
  DROP CONSTRAINT IF EXISTS commitments_ai_partner_mode_check;
ALTER TABLE public.commitments
  ADD CONSTRAINT commitments_ai_partner_mode_check
  CHECK (ai_partner_mode IS NULL OR ai_partner_mode IN ('primary','bridge'));

-- 2) ai_messages table
CREATE TABLE IF NOT EXISTS public.ai_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commitment_id uuid NOT NULL REFERENCES public.commitments(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  message text NOT NULL,
  message_type text NOT NULL CHECK (message_type IN ('daily_checkin','response','milestone','reengagement')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_messages_commitment_created_idx
  ON public.ai_messages (commitment_id, created_at DESC);

GRANT SELECT ON public.ai_messages TO authenticated;
GRANT ALL ON public.ai_messages TO service_role;

ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members can read ai_messages" ON public.ai_messages;
CREATE POLICY "Members can read ai_messages"
  ON public.ai_messages
  FOR SELECT
  TO authenticated
  USING (public.is_commitment_member(commitment_id));
