import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const migration = await readFile(new URL('supabase/migrations/20261218102831_pi_community_identity_core.sql', root), 'utf8');
const performanceMigration = await readFile(new URL('supabase/migrations/20261218103205_pi_community_rls_initplan.sql', root), 'utf8');
const jwtCacheMigration = await readFile(new URL('supabase/migrations/20261218103529_pi_community_rls_auth_jwt_cache.sql', root), 'utf8');
const tokenRoute = await readFile(new URL('app/api/auth/supabase-token/route.ts', root), 'utf8');
const issuerRoute = await readFile(new URL('app/.well-known/openid-configuration/route.ts', root), 'utf8');
const jwksRoute = await readFile(new URL('app/.well-known/jwks.json/route.ts', root), 'utf8');
const browserClient = await readFile(new URL('lib/supabase/pi-client.ts', root), 'utf8');
const portal = await readFile(new URL('components/CommunityPortal.tsx', root), 'utf8');
const page = await readFile(new URL('app/portals/community/page.tsx', root), 'utf8');
const nav = await readFile(new URL('components/GatewayNavigation.tsx', root), 'utf8');

test('community identity subjects use Pi UID text, not auth.users UUIDs or auth.uid()', () => {
  for (const column of [
    'created_by text not null',
    'user_id text not null',
    'author_id text not null',
    'reporter_id text not null',
    'actor_id text not null',
  ]) assert.ok(migration.includes(column));
  const executableMigration = migration.replace(/^--.*$/gm, '');
  assert.equal(executableMigration.includes('auth.uid()'), false);
  assert.equal(executableMigration.includes('references auth.users'), false);
  assert.ok(migration.includes("auth.jwt() ->> 'sub'"));
});

test('community access is bounded by the HTTPS OIDC issuer allowlist and signed claims', () => {
  assert.ok(migration.includes('private.community_trusted_issuers'));
  assert.ok(migration.includes("trusted.issuer = (select auth.jwt() ->> 'iss')"));
  assert.ok(migration.includes('private.community_is_pi_identity()'));
  assert.ok(migration.includes('community_role'));
  assert.ok(migration.includes('as restrictive for all to authenticated'));
});

test('private Realtime topics are authorized using the Community Pi RLS predicates', () => {
  for (const value of [
    'community:room:',
    'community_realtime_read_broadcast_pi',
    'community_realtime_insert_broadcast_pi',
    'private.community_can_read_room',
    'private.community_can_post',
  ]) assert.ok(migration.includes(value));
});

test('moderation and reports retain owner scoping and append-only audit behavior', () => {
  for (const value of [
    'community_reject_moderation_event_mutation',
    'before update or delete on public.community_moderation_events',
    'reporter_id = (select auth.jwt() ->> ',
    'community_reports_pi_issuer_guard',
  ]) assert.ok(migration.includes(value));
});

test('RLS performance migrations cache JWT claims and deny issuer-table API access', () => {
  assert.ok(performanceMigration.includes('community_trusted_issuers_deny_api_roles'));
  assert.ok(jwtCacheMigration.includes('(select auth.jwt()) ->> ' + "'sub'"));
});

test('Pi Supabase token endpoint uses the verified Pi session only and is not cacheable', () => {
  for (const value of [
    'getPiRequestIdentity(request)',
    'identity.user.uid',
    'PI_COMMUNITY_MODERATOR_UIDS',
    "Cache-Control', 'private, no-store",
  ]) assert.ok(tokenRoute.includes(value));
  assert.equal(tokenRoute.includes('request.json()'), false);
  assert.equal(tokenRoute.includes('body.uid'), false);
  assert.equal(tokenRoute.includes('body.role'), false);
});

test('discovery and JWKS routes expose only the public signing keys', () => {
  assert.ok(issuerRoute.includes('createPiSupabaseOidcDiscovery'));
  assert.ok(jwksRoute.includes('createPiSupabaseJwks'));
  assert.equal(jwksRoute.includes('privateKeyPem'), false);
});

test('Community uses the single Pi session and an in-memory Supabase access token', () => {
  for (const value of [
    'usePiSession()',
    'createPiSupabaseBrowserClient',
  ]) assert.ok(portal.includes(value));
  assert.ok(browserClient.includes('accessToken: getPiSupabaseAccessToken'));
  assert.ok(browserClient.includes('persistSession: false'));
  assert.ok(browserClient.includes('foresight:pi-session-updated'));
  assert.equal(portal.includes('signInWithPassword'), false);
  assert.equal(portal.includes('signInWithOtp'), false);
  assert.ok(page.includes('PortalFrame'));
});

test('Realtime messages publish IDs only and re-fetch canonical rows under RLS', () => {
  assert.ok(portal.includes('payload: { messageId: message.id }'));
  assert.ok(portal.includes('payload?.messageId'));
  assert.ok(portal.includes("from('community_messages')"));
  assert.ok(portal.includes("eq('moderation_status', 'visible')"));
});

test('Community portal is present in navigation and does not imply voice recording', () => {
  assert.ok(nav.includes("href: '/portals/community'"));
  assert.ok(nav.includes('مجتمع Foresight'));
  assert.ok(portal.includes('translation_consent: false'));
  assert.equal(portal.includes('getUserMedia'), false);
  assert.equal(portal.includes('MediaRecorder'), false);
});
