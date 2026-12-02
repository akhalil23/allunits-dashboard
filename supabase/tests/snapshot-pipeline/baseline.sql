-- Mirrors the production objects the snapshot pipeline depends on (state before remediation).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE TYPE public.app_role AS ENUM ('admin','unit_user','university_viewer','pillar_champion','board_member','healthcare_admin','healthcare_executive','healthcare_viewer');
CREATE TABLE public.user_roles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, role public.app_role NOT NULL, unit_id text, created_at timestamptz DEFAULT now(), is_active boolean NOT NULL DEFAULT true);
CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role AND is_active = true) $$;
CREATE TABLE public.monthly_snapshot_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), month text NOT NULL UNIQUE, published_at timestamptz NOT NULL DEFAULT now(),
  total_units int NOT NULL, succeeded_units int NOT NULL, budget_included boolean NOT NULL DEFAULT false, notes text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.monthly_unit_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), publication_id uuid NOT NULL REFERENCES public.monthly_snapshot_publications(id) ON DELETE CASCADE,
  month text NOT NULL, unit_id text NOT NULL, view_type text NOT NULL, payload jsonb NOT NULL, observed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (publication_id, unit_id, view_type));
CREATE INDEX idx_monthly_unit_snapshots_lookup ON public.monthly_unit_snapshots(month, unit_id, view_type);
CREATE TABLE public.monthly_budget_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), publication_id uuid NOT NULL UNIQUE REFERENCES public.monthly_snapshot_publications(id) ON DELETE CASCADE,
  month text NOT NULL, payload jsonb NOT NULL, observed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.monthly_refresh_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), month text NOT NULL, attempt_number int NOT NULL, started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz, status text NOT NULL DEFAULT 'in_progress', duration_ms int, error_message text,
  units_succeeded int NOT NULL DEFAULT 0, units_failed int NOT NULL DEFAULT 0, budget_status text, details jsonb NOT NULL DEFAULT '{}'::jsonb, triggered_by text NOT NULL DEFAULT 'cron');
CREATE INDEX idx_monthly_refresh_attempts_month ON public.monthly_refresh_attempts(month, started_at DESC);
CREATE TABLE public.monthly_refresh_state (
  id text PRIMARY KEY DEFAULT 'singleton' CHECK (id = 'singleton'), current_status text NOT NULL DEFAULT 'idle', active_month text,
  active_publication_id uuid REFERENCES public.monthly_snapshot_publications(id) ON DELETE SET NULL, last_success_at timestamptz, last_attempt_at timestamptz,
  attempts_this_month int NOT NULL DEFAULT 0, next_retry_at timestamptz, last_error text, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.internal_job_tokens (name text PRIMARY KEY, token text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.monthly_snapshot_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_unit_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_budget_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_refresh_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_refresh_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.internal_job_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read publications" ON public.monthly_snapshot_publications FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can read unit snapshots" ON public.monthly_unit_snapshots FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can read budget snapshots" ON public.monthly_budget_snapshots FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can read refresh state" ON public.monthly_refresh_state FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can read refresh attempts" ON public.monthly_refresh_attempts FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;  -- production currently grants writes to all three (RLS is the only guard)
