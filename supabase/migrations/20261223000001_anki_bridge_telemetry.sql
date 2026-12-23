-- Applied live to Supabase project jmtqixgtuavpjwkurakt via MCP apply_migration
-- Migration name: anki_bridge_telemetry
-- Purpose: Cloud telemetry mirror for Anki FSRS decks and daily review buckets
--          so ArachnoForge stays aware of Anki reviews across PC and mobile.

CREATE TABLE IF NOT EXISTS public.anki_deck_telemetry (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  deck_name text NOT NULL,
  total_cards integer NOT NULL DEFAULT 0,
  due_today integer NOT NULL DEFAULT 0,
  learning_cards integer NOT NULL DEFAULT 0,
  new_cards integer NOT NULL DEFAULT 0,
  review_cards integer NOT NULL DEFAULT 0,
  hard_cards integer NOT NULL DEFAULT 0,
  avg_stability numeric(8,2),
  avg_difficulty numeric(5,2),
  retention_14d numeric(5,2),
  reviews_14d integer NOT NULL DEFAULT 0,
  minutes_14d numeric(8,1) NOT NULL DEFAULT 0,
  earliest_due_date date,
  synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, deck_name)
);

CREATE TABLE IF NOT EXISTS public.anki_daily_reviews (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  deck_name text NOT NULL,
  review_count integer NOT NULL DEFAULT 0,
  study_minutes numeric(8,1) NOT NULL DEFAULT 0,
  again_count integer NOT NULL DEFAULT 0,
  good_or_easy_count integer NOT NULL DEFAULT 0,
  max_revlog_id bigint NOT NULL DEFAULT 0,
  synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day, deck_name)
);

CREATE INDEX IF NOT EXISTS idx_anki_deck_telemetry_user_synced
  ON public.anki_deck_telemetry (user_id, synced_at DESC);

CREATE INDEX IF NOT EXISTS idx_anki_daily_reviews_user_day
  ON public.anki_daily_reviews (user_id, day DESC);

ALTER TABLE public.anki_deck_telemetry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.anki_daily_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mfa_required ON public.anki_deck_telemetry;
CREATE POLICY mfa_required
  ON public.anki_deck_telemetry
  AS RESTRICTIVE
  FOR ALL
  USING (public.os_mfa_satisfied())
  WITH CHECK (public.os_mfa_satisfied());

DROP POLICY IF EXISTS anki_deck_telemetry_owner_all ON public.anki_deck_telemetry;
CREATE POLICY anki_deck_telemetry_owner_all
  ON public.anki_deck_telemetry
  AS PERMISSIVE
  FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS mfa_required ON public.anki_daily_reviews;
CREATE POLICY mfa_required
  ON public.anki_daily_reviews
  AS RESTRICTIVE
  FOR ALL
  USING (public.os_mfa_satisfied())
  WITH CHECK (public.os_mfa_satisfied());

DROP POLICY IF EXISTS anki_daily_reviews_owner_all ON public.anki_daily_reviews;
CREATE POLICY anki_daily_reviews_owner_all
  ON public.anki_daily_reviews
  AS PERMISSIVE
  FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
