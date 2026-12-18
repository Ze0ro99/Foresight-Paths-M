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
  assert.match(migration, /created_by text not null/);
  assert.match(migration, /user_id text not null/);
  assert.match(migration, /author_id text not null/);
  assert.match(migration, /reporter_id text not null/);
  assert.match(migration, /actor_id text not null/);
  assert.match(migration, /auth\\.jwt\\(\\) ->> 'sub'/);
  const executableMigration = migration.replace(/^--.*$/gm, '');
  assert.equal(executableMigration.includes('auth.uid()'), false);
  assert.doesNotMatch(migration, /references auth\\.users/);
});

test('community access is bounded by the HTTPS OIDC issuer allowlist and signed claims', () => {
  assert.match(migration, /private\\.community_trusted_issuers/);
  assert.match(migration, /trusted\\.issuer = \\(select auth\\.jwt\\(\\) ->> 'iss'\\)/);
  assert.match(migration, /private\\.community_is_pi_identity\\(\\)/);
  assert.match(migration, /community_role/);
  assert.match(migration, /as restrictive for all to authenticated/i);
});

test('public Realtime channels are not used; room topics are private and authorized by Pi RLS', () => {
  assert.match(migration, /community:room:/);
  assert.match(migration, /community_realtime_read_broadcast_pi/);
  assert.match(migration, /community_realtime_insert_broadcast_pi/);
  assert.match(migration, /private\\.community_can_read_room/);
  assert.match(migration, /private\\.community_can_post/);
});

test('moderation events are append-only and private report details stay owner/moderator scoped', () => {
  assert.match(migration, /community_reject_moderation_event_mutation/);
  assert.match(migration, /before update or delete on public\\.community_moderation_events/i);
  assert.match(migration, /reporter_id = \\(select auth\\.jwt\\(\\) ->> 'sub'\\)/);
  assert.match(migration, /community_reports_pi_issuer_guard/);
});

test('follow-up RLS policies wrap auth JWT lookups in a statement-level SELECT', () => {
  assert.equal(jwtCacheMigration.includes('(select auth.jwt()) ->> \'sub\''), true);
  assert.equal(performanceMigration.includes('community_trusted_issuers_deny_api_roles'), true);
});

test('Pi Supabase token endpoint uses only the existing verified Pi session and is not cacheable', () => {
  assert.match(tokenRoute, /getPiRequestIdentity\\(request\\)/);
  assert.match(tokenRoute, /identity\\.user\\.uid/);
  assert.match(tokenRoute, /PI_COMMUNITY_MODERATOR_UIDS/);
  assert.match(tokenRoute, /Cache-Control', 'private, no-store/);
  assert.doesNotMatch(tokenRoute, /request\\.json\\(\\)|body\\.uid|body\\.role/);
});

test('discovery and JWKS endpoints never expose private key material', () => {
  assert.match(issuerRoute, /createPiSupabaseOidcDiscovery/);
  assert.match(jwksRoute, /createPiSupabaseJwks/);
  assert.doesNotMatch(jwksRoute, /privateKeyPem|export\\(\\{[^}]*private/);
});

test('Community uses the unified Pi session and an in-memory access token, not a second email login', () => {
  assert.match(portal, /usePiSession\\(\\)/);
  assert.match(portal, /createPiSupabaseBrowserClient/);
  assert.match(portal, /accessToken/);
  assert.match(browserClient, /persistSession: false/);
  assert.match(browserClient, /foresight:pi-session-updated/);
  assert.doesNotMatch(portal, /signInWithPassword|signInWithOtp|email/);
  assert.match(page, /PortalFrame/);
});

test('Community broadcasts message IDs only and re-reads the canonical row under RLS', () => {
  assert.match(portal, /payload: \\{ messageId: message\\.id \\}/);
  assert.match(portal, /payload\\?\\.messageId/);
  assert.match(portal, /from\\('community_messages'\\)/);
  assert.match(portal, /eq\\('moderation_status', 'visible'\\)/);
});

test('Community portal is available from localized navigation and no voice recording is implied', () => {
  assert.equal(nav.includes("href: '/portals/community'"), true);
  assert.match(nav, /مجتمع Foresight/);
  assert.match(portal, /translation_consent: false/);
  assert.doesNotMatch(portal, /getUserMedia|MediaRecorder|voiceRecording|audioRecording/i);
});
