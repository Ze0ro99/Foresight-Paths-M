import test from 'node:test';
import assert from 'node:assert/strict';
import { getGovernanceVoteStatus } from '../lib/governance-vote-status.mjs';

test('shows the current majority trend but never enables execution without a quorum policy', () => {
  const result = getGovernanceVoteStatus({votesFor:8,votesAgainst:3});
  assert.equal(result.trend,'for_leading');
  assert.equal(result.status,'quorum_policy_missing');
  assert.equal(result.executionAllowed,false);
});

test('does not call a tie a majority', () => {
  const result = getGovernanceVoteStatus({votesFor:4,votesAgainst:4,quorumRequired:5,votingClosed:true});
  assert.equal(result.trend,'tie');
  assert.equal(result.status,'quorum_not_met');
});

test('only reports approved for owner review after explicit quorum and closed ballot', () => {
  assert.equal(getGovernanceVoteStatus({votesFor:6,votesAgainst:2,quorumRequired:5,votingClosed:false}).status,'voting_open');
  const result=getGovernanceVoteStatus({votesFor:6,votesAgainst:2,quorumRequired:5,votingClosed:true});
  assert.equal(result.status,'approved_for_owner_review');
  assert.equal(result.executionAllowed,false);
});

test('marks no-majority closed ballots as requiring rejection or re-proposal', () => {
  assert.equal(getGovernanceVoteStatus({votesFor:2,votesAgainst:5,quorumRequired:4,votingClosed:true}).status,'rejected_or_reproposal_needed');
});

test('fails closed for invalid vote counts and quorum values', () => {
  assert.equal(getGovernanceVoteStatus({votesFor:-1,votesAgainst:1}).status,'unavailable');
  assert.equal(getGovernanceVoteStatus({votesFor:1,votesAgainst:1,quorumRequired:0}).status,'invalid_quorum_policy');
});
