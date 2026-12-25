\set ON_ERROR_STOP on

-- Minimal Supabase-compatible PostgreSQL 17 baseline for the v2.1.0
-- compensation/legacy-claim migration contract test. This is synthetic data
-- in a disposable CI database; it is never copied to Supabase Mainnet.
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'CREATE ROLE anon NOLOGIN';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'CREATE ROLE authenticated NOLOGIN';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'CREATE ROLE service_role NOLOGIN BYPASSRLS';
  END IF;
END
$roles$;

CREATE TABLE public.pi_subscription_entitlements (
  owner_pi_uid text PRIMARY KEY,
  plan_key text NOT NULL,
  status text NOT NULL,
  started_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  last_payment_id text,
  entitlement_source text NOT NULL DEFAULT 'pi_paid',
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT pi_subscription_entitlement_source_check
    CHECK (entitlement_source IN ('pi_paid', 'referral', 'mixed'))
);

CREATE TABLE public.pi_referral_profiles (
  pi_uid text PRIMARY KEY CHECK (length(btrim(pi_uid)) BETWEEN 3 AND 160),
  referral_code text NOT NULL UNIQUE CHECK (referral_code ~ '^[A-F0-9]{16}$'),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE public.pi_referrals (
  referred_pi_uid text PRIMARY KEY
    REFERENCES public.pi_referral_profiles(pi_uid) ON DELETE RESTRICT,
  referrer_pi_uid text NOT NULL
    REFERENCES public.pi_referral_profiles(pi_uid) ON DELETE RESTRICT,
  referral_code text NOT NULL
    REFERENCES public.pi_referral_profiles(referral_code) ON UPDATE RESTRICT,
  qualified_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT pi_referrals_no_self_referral CHECK (referred_pi_uid <> referrer_pi_uid)
);

ALTER TABLE public.pi_subscription_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pi_referral_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pi_referrals ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.pi_subscription_entitlements,
  public.pi_referral_profiles,
  public.pi_referrals
TO service_role;

INSERT INTO public.pi_subscription_entitlements (
  owner_pi_uid, plan_key, status, started_at, expires_at,
  last_payment_id, entitlement_source, updated_at
) VALUES (
  'legacy-uid-02',
  'monthly-30d',
  'active',
  pg_catalog.now() - interval '5 days',
  pg_catalog.now() + interval '10 days',
  'existing-verified-payment',
  'pi_paid',
  pg_catalog.now()
);
