import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(
  new URL('../supabase/migrations/20261219040000_restrict_public_read_model_dml.sql', import.meta.url),
  'utf8',
);

const readModels = [
  'agent_catalog_templates',
  'agent_catalog_counts',
  'pi_chain_activity_windows',
  'pi_chain_indexer_status',
  'pi_chain_network_overview',
  'pi_chain_recent_activity',
];

test('Mainnet catalog and Pi chain read models are SELECT-only for client roles', () => {
  const list = readModels.map((name) => 'public\\.' + name).join('[\\s\\S]*?');
  assert.match(migration, new RegExp('revoke all privileges on table[\\s\\S]*?' + list + '[\\s\\S]*?from anon, authenticated', 'i'));
  assert.match(migration, new RegExp('grant select on table[\\s\\S]*?' + list + '[\\s\\S]*?to anon, authenticated', 'i'));
});

test('pending Community wrappers remove default PUBLIC and anon execution', () => {
  for (const signature of [
    'community_is_moderator\\(\\)',
    'community_moderate_message\\(uuid, text, text\\)',
  ]) {
    assert.match(migration, new RegExp('revoke all privileges on function public\\.' + signature + '\\s+from public, anon', 'i'));
    assert.match(migration, new RegExp('grant execute on function public\\.' + signature + '\\s+to authenticated, service_role', 'i'));
  }
});

test('Mainnet ACL migration does not change rows, RLS policies, or financial gates', () => {
  assert.doesNotMatch(migration, /drop table|truncate|delete\s+from|update\s+public|insert\s+into|enable.*payment|enable.*payout/i);
  assert.doesNotMatch(migration, /alter table .*disable row level security/i);
});
const communityIdentityMigration = readFileSync(
  new URL('../supabase/migrations/20261218102831_pi_community_identity_core.sql', import.meta.url),
  'utf8',
);

test('ACL migration follows the Community helper definitions it hardens', () => {
  const helperMigrationPath = '20261218102831_pi_community_identity_core.sql';
  const aclMigrationPath = '20261219040000_restrict_public_read_model_dml.sql';
  assert.ok(helperMigrationPath.localeCompare(aclMigrationPath) < 0);
  assert.match(communityIdentityMigration, /create or replace function public\.community_is_moderator\(\)/i);
  assert.match(communityIdentityMigration, /create or replace function public\.community_moderate_message\([\s\S]*?_message_id uuid,[\s\S]*?_action text,[\s\S]*?_reason text default/i);
});
