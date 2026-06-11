
-- PROFILES
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text,
  phone text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- COMMITMENTS
CREATE TABLE public.commitments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL CHECK (category IN ('health','faith','personal_growth')),
  commitment_type text NOT NULL,
  target_label text NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  partner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  invite_token text UNIQUE NOT NULL DEFAULT encode(gen_random_bytes(12),'hex'),
  status text NOT NULL DEFAULT 'pending_partner' CHECK (status IN ('pending_partner','active','paused')),
  started_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.commitments TO authenticated;
GRANT ALL ON public.commitments TO service_role;
ALTER TABLE public.commitments ENABLE ROW LEVEL SECURITY;

-- Helper function: is the current user a member of a commitment?
CREATE OR REPLACE FUNCTION public.is_commitment_member(_commitment_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.commitments
    WHERE id = _commitment_id
      AND (created_by = auth.uid() OR partner_id = auth.uid())
  );
$$;

-- CHECKINS
CREATE TABLE public.checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commitment_id uuid NOT NULL REFERENCES public.commitments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  checked_in_at timestamptz NOT NULL DEFAULT now(),
  date date NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  UNIQUE (commitment_id, user_id, date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.checkins TO authenticated;
GRANT ALL ON public.checkins TO service_role;
ALTER TABLE public.checkins ENABLE ROW LEVEL SECURITY;

-- STREAKS
CREATE TABLE public.streaks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commitment_id uuid NOT NULL UNIQUE REFERENCES public.commitments(id) ON DELETE CASCADE,
  current_streak integer NOT NULL DEFAULT 0,
  longest_streak integer NOT NULL DEFAULT 0,
  last_updated date,
  grace_days_used_this_month integer NOT NULL DEFAULT 0
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.streaks TO authenticated;
GRANT ALL ON public.streaks TO service_role;
ALTER TABLE public.streaks ENABLE ROW LEVEL SECURITY;

-- ACTIVITY FEED
CREATE TABLE public.activity_feed (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commitment_id uuid NOT NULL REFERENCES public.commitments(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('checkin','streak_milestone','grace_day_used','streak_broke','partner_joined','streak_restarted')),
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.activity_feed TO authenticated;
GRANT ALL ON public.activity_feed TO service_role;
ALTER TABLE public.activity_feed ENABLE ROW LEVEL SECURITY;

-- REACTIONS
CREATE TABLE public.reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  checkin_id uuid NOT NULL REFERENCES public.checkins(id) ON DELETE CASCADE,
  from_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reaction_type text NOT NULL CHECK (reaction_type IN ('heart','fire','clap','muscle')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (checkin_id, from_user_id, reaction_type)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reactions TO authenticated;
GRANT ALL ON public.reactions TO service_role;
ALTER TABLE public.reactions ENABLE ROW LEVEL SECURITY;

-- POLICIES: profiles
CREATE POLICY "Users can view their own profile"
  ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid());
CREATE POLICY "Users can view partner profiles"
  ON public.profiles FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.commitments c
    WHERE (c.created_by = auth.uid() AND c.partner_id = profiles.id)
       OR (c.partner_id = auth.uid() AND c.created_by = profiles.id)
  ));
CREATE POLICY "Users can view profiles by invite lookup"
  ON public.profiles FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.commitments c WHERE c.created_by = profiles.id
  ));
CREATE POLICY "Users can insert their own profile"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());
CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid());

-- POLICIES: commitments
CREATE POLICY "Members can view their commitments"
  ON public.commitments FOR SELECT TO authenticated
  USING (created_by = auth.uid() OR partner_id = auth.uid());
CREATE POLICY "Authenticated users can view commitment by invite token"
  ON public.commitments FOR SELECT TO authenticated
  USING (status = 'pending_partner');
CREATE POLICY "Users can create commitments"
  ON public.commitments FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());
CREATE POLICY "Members can update their commitments"
  ON public.commitments FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR partner_id = auth.uid());

-- POLICIES: checkins
CREATE POLICY "Members can view checkins"
  ON public.checkins FOR SELECT TO authenticated
  USING (public.is_commitment_member(commitment_id));
CREATE POLICY "Users can insert their own checkins"
  ON public.checkins FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_commitment_member(commitment_id));

-- POLICIES: streaks
CREATE POLICY "Members can view streaks"
  ON public.streaks FOR SELECT TO authenticated
  USING (public.is_commitment_member(commitment_id));
CREATE POLICY "Members can update streaks"
  ON public.streaks FOR UPDATE TO authenticated
  USING (public.is_commitment_member(commitment_id));
CREATE POLICY "Members can insert streaks"
  ON public.streaks FOR INSERT TO authenticated
  WITH CHECK (public.is_commitment_member(commitment_id));

-- POLICIES: activity_feed
CREATE POLICY "Members can view activity"
  ON public.activity_feed FOR SELECT TO authenticated
  USING (public.is_commitment_member(commitment_id));
CREATE POLICY "Members can insert activity"
  ON public.activity_feed FOR INSERT TO authenticated
  WITH CHECK (public.is_commitment_member(commitment_id));

-- POLICIES: reactions
CREATE POLICY "Members can view reactions"
  ON public.reactions FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.checkins ch
    WHERE ch.id = reactions.checkin_id
      AND public.is_commitment_member(ch.commitment_id)
  ));
CREATE POLICY "Users can add their own reactions"
  ON public.reactions FOR INSERT TO authenticated
  WITH CHECK (from_user_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.checkins ch
    WHERE ch.id = reactions.checkin_id
      AND public.is_commitment_member(ch.commitment_id)
  ));
CREATE POLICY "Users can remove their own reactions"
  ON public.reactions FOR DELETE TO authenticated
  USING (from_user_id = auth.uid());

-- Auto-create profile on user signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, name, phone)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', ''),
    COALESCE(NEW.raw_user_meta_data->>'phone', '')
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
