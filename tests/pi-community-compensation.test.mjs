import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('community compensation is one campaign with a 30-hour server window and a 45-day app entitlement', async () => {
  const migration = await read('../supabase/migrations/20261223110000_pi_community_compensation_and_legacy_paid.sql');
  assert.match(migration, /now\(\) \+ interval '30 hours'/i);
  assert.match(migration, /reward_days integer not null check \(reward_days = 45\)/i);
  assert.match(migration, /max_rewards_per_referrer integer not null default 1 check \(max_rewards_per_referrer = 1\)/i);
  assert.match(migration, /unique \(campaign_key, referrer_pi_uid\)/i);
  assert.match(migration, /expires_at = greatest\(public\.pi_subscription_entitlements\.expires_at, v_now\)[\s\S]*interval '45 days'/i);
  assert.match(migration, /grant execute on function public\.submit_pi_community_compensation_nominations\(text, text\[\]\) to service_role/i);
  assert.match(migration, /grant execute on function public\.confirm_pi_community_compensation_referrer\(text, text\) to service_role/i);
});

test('five nominations and five confirmations must match on unique Pi identities before reward', async () => {
  const migration = await read('../supabase/migrations/20261223110000_pi_community_compensation_and_legacy_paid.sql');
  const nominate = migration.slice(migration.indexOf('create or replace function public.submit_pi_community_compensation_nominations'), migration.indexOf('create or replace function public.confirm_pi_community_compensation_referrer'));
  const confirm = migration.slice(migration.indexOf('create or replace function public.confirm_pi_community_compensation_referrer'), migration.indexOf('create or replace function public.get_pi_community_compensation_status'));
  const award = migration.slice(migration.indexOf('create or replace function public.award_pi_community_compensation'), migration.indexOf('create or replace function public.submit_pi_community_compensation_nominations'));
  assert.match(nominate, /cardinality\(p_referred_pi_uids\) <> 5/);
  assert.match(nominate, /count\(\*\)::integer[\s\S]*from public\.pi_referral_profiles/);
  assert.match(nominate, /campaign_submission_already_used/);
  assert.match(confirm, /no_matching_nomination/);
  assert.match(confirm, /existing_referral_attribution_mismatch/);
  assert.match(confirm, /public\.pi_referrals historical/);
  assert.match(migration, /primary key \(campaign_key, referred_pi_uid\)/);
  assert.match(award, /v_nominated <> 5 or v_confirmed <> 5/);
  assert.match(award, /community-compensation:community-compensation/);
  const referredLock = nominate.indexOf('community-compensation-referred:');
  const referrerLock = nominate.indexOf('community-compensation:community-compensation-2026-12-23:');
  assert.ok(referredLock >= 0 && referrerLock > referredLock, 'nomination must lock referred identities before the referrer');
  assert.match(migration, /alter table public\.pi_community_compensation_nominations enable row level security/i);
  assert.match(migration, /revoke all on table[\s\S]*from public, anon, authenticated/i);
});

test('Community campaign API derives both participants from verified Pi sessions', async () => {
  const route = await read('../app/api/pi/community-compensation/route.ts');
  assert.equal((route.match(/getPiRequestIdentity\(request\)/g) ?? []).length, 2);
  assert.match(route, /identity\.user\.uid/);
  assert.match(route, /submitPiCommunityCompensationNominations/);
  assert.match(route, /confirmPiCommunityCompensationReferrer/);
  assert.doesNotMatch(route, /parsed\.value\.piUid|parsed\.value\.referredBy/);
});

test('Community campaign UI hides after the server-provided 30-hour window and exposes both confirmation sides', async () => {
  const migration = await read('../supabase/migrations/20261223110000_pi_community_compensation_and_legacy_paid.sql');
  const ui = await read('../components/CommunityCompensationCampaign.tsx');
  assert.match(ui, /campaign\?\.campaignActive/);
  assert.match(ui, /Date\.parse\(campaign\.endsAt\)/);
  assert.match(ui, /payload\.serverNow/);
  assert.match(ui, /serverOffsetMs/);
  assert.match(migration, /'serverNow', v_now/);
  assert.match(ui, /submit_nominations/);
  assert.match(ui, /confirm_referrer/);
  assert.match(ui, /Pi UID/);
});


test('community compensation API is fail-closed until its separate Mainnet feature flag is enabled', async () => {
  assert.match(route, /process\.env\.PI_COMMUNITY_COMPENSATION_ENABLED === 'true'/);
  const getGuard = route.indexOf('if (!isCommunityCompensationEnabled())');
  const getRpc = route.indexOf('getPiCommunityCompensationStatus(identity.user.uid)');
  const postGuard = route.indexOf('if (!isCommunityCompensationEnabled())', getGuard + 1);
  const postRpc = route.indexOf('submitPiCommunityCompensationNominations({');
  assert.ok(getGuard >= 0 && getRpc > getGuard);
  assert.ok(postGuard > getGuard && postRpc > postGuard);
});
