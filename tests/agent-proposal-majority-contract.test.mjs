import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261208160000_agent_proposal_majority_gate.sql', import.meta.url), 'utf8');
const edge = readFileSync(new URL('../supabase/functions/agent-workbench/index.ts', import.meta.url), 'utf8');

test('governance gate serializes votes and requires three distinct voters', () => {
  assert.match(migration, /for update/i);
  assert.match(migration, /v_minimum_participants constant integer := 3/i);
  assert.match(migration, /on conflict \(proposal_id, owner_pi_uid\) do nothing/i);
  assert.match(migration, /v_total >= v_minimum_participants/i);
});

test('only strict majority changes proposal status and ties remain open', () => {
  assert.match(migration, /v_votes_for > v_votes_against then\s+v_status := 'approved'/i);
  assert.match(migration, /v_votes_against > v_votes_for then\s+v_status := 'rejected'/i);
  assert.match(migration, /tie_deferred_open_for_further_votes/i);
  assert.match(migration, /executionState', 'not_executed'/i);
});

test('edge function uses the atomic database RPC, never direct client-side status updates', () => {
  const start = edge.indexOf('async function castVote(');
  const end = edge.indexOf('async function createSubscriptionPreview', start);
  const body = edge.slice(start, end);
  assert.match(body, /admin\.rpc\("cast_agent_proposal_vote"/);
  assert.doesNotMatch(body, /from\("agent_proposal_votes"\)\.insert/);
});
