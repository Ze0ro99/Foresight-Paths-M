-- Optional encrypted PioneerVault sync.
-- The browser encrypts the complete vault before this table receives any data.
-- This table intentionally has no anon/authenticated policy and no plaintext note columns.

create table if not exists public.pioneer_vault_syncs (
  owner_pi_uid text primary key
    check (length(btrim(owner_pi_uid)) between 3 and 160),
  revision bigint not null default 1
    check (revision between 1 and 9007199254740991),
  envelope jsonb not null
    check (
      jsonb_typeof(envelope) = 'object'
      and envelope ?& array['version', 'cipher', 'kdf', 'iterations', 'salt', 'iv', 'ciphertext']
      and (envelope - 'version' - 'cipher' - 'kdf' - 'iterations' - 'salt' - 'iv' - 'ciphertext') = '{}'::jsonb
      and envelope->>'version' = '1'
      and envelope->>'cipher' = 'AES-256-GCM'
      and envelope->>'kdf' = 'PBKDF2-SHA256'
      and envelope->>'iterations' = '600000'
      and length(envelope->>'salt') = 24
      and length(envelope->>'iv') = 16
      and length(envelope->>'ciphertext') between 24 and 1398124
      and octet_length(envelope::text) <= 1450000
    ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.pioneer_vault_syncs enable row level security;

-- Supabase projects may grant Data API roles broad defaults on new public tables.
-- Remove those grants explicitly. The app server uses only its elevated server key
-- after verifying the encrypted Pi application session against Pi Platform.
revoke all privileges on table public.pioneer_vault_syncs from public, anon, authenticated;
grant select, insert, update, delete on table public.pioneer_vault_syncs to service_role;

comment on table public.pioneer_vault_syncs is
  'Optional client-side encrypted PioneerVault backup. Stores only an AES-256-GCM envelope, never note plaintext or the user''s passphrase. Access is server-only after Pi UID verification; no anon/authenticated policy is intentionally defined.';
comment on column public.pioneer_vault_syncs.owner_pi_uid is
  'Verified Pi Platform UID from the current encrypted Pi application session; not a Supabase Auth UID.';
comment on column public.pioneer_vault_syncs.envelope is
  'Strict version-1 PBKDF2-SHA256/AES-256-GCM envelope. Decryption occurs only in the Pioneer browser.';
