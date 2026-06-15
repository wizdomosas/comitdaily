
ALTER TABLE public.commitments
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'UTC';

ALTER TABLE public.streaks
  ADD COLUMN IF NOT EXISTS started_at date,
  ADD COLUMN IF NOT EXISTS ended_at date,
  ADD COLUMN IF NOT EXISTS last_evaluated_date date,
  ADD COLUMN IF NOT EXISTS grace_month text;

-- Drop the one-row-per-commitment unique constraint so we can keep history.
ALTER TABLE public.streaks DROP CONSTRAINT IF EXISTS streaks_commitment_id_key;

-- Only one ACTIVE streak per commitment.
CREATE UNIQUE INDEX IF NOT EXISTS streaks_active_unique
  ON public.streaks (commitment_id)
  WHERE ended_at IS NULL;

-- Backfill grace_month for existing rows.
UPDATE public.streaks
  SET grace_month = to_char(now(), 'YYYY-MM')
  WHERE grace_month IS NULL;
