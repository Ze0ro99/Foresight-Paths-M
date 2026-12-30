import assert from 'node:assert/strict';
import test from 'node:test';
import { reputationScore, weeklyLeaderboard, teamLeaderboard } from '../lib/reputation-teams.mjs';
import { canTransitionTakedown, validateTakedownRequest, nextTakedownState } from '../lib/listing-takedown.mjs';
import { MAP_INDICATORS, liveIndicators } from '../lib/map-indicators.mjs';

const week = '2026-12-28T00:00:00Z';
const events = [
  { piUid: 'a', kind: 'verified_report', verified: true, at: '2026-12-29T10:00:00Z' },
  { piUid: 'a', kind: 'evidence_review', verified: true, at: '2026-12-30T10:00:00Z' },
  { piUid: 'b', kind: 'verified_report', verified: false, at: '2026-12-29T10:00:00Z' },
  { piUid: 'b', kind: 'spam_confirmed', verified: true, at: '2026-12-29T11:00:00Z' },
  { piUid: 'c', kind: 'verified_report', verified: true, at: '2027-01-10T10:00:00Z' },
];

test('reputation counts verified events only, never fabricated', () => {
  assert.deepEqual(reputationScore(events.filter((e) => e.piUid === 'a')), { points: 16, countedEvents: 2, issued: true });
  assert.equal(reputationScore([]).issued, false);
  assert.equal(reputationScore(events.filter((e) => e.piUid === 'b')).points, 0);
});

test('weekly leaderboard is window-bound and ranked', () => {
  const board = weeklyLeaderboard(events, week);
  assert.equal(board.length, 1);
  assert.equal(board[0].piUid, 'a');
  assert.equal(board[0].rank, 1);
});

test('team leaderboard sums verified member points only', () => {
  const teams = teamLeaderboard([{ id: 't1', name: 'Alpha', memberPiUids: ['a', 'b'] }, { id: 't2', name: 'Empty', memberPiUids: [] }], events, week);
  assert.equal(teams.length, 1);
  assert.equal(teams[0].points, 16);
});

test('takedown requires review; no automatic hiding', () => {
  assert.equal(canTransitionTakedown('draft', 'upheld_hidden'), false);
  assert.equal(nextTakedownState({ state: 'owner_notified' }, 'upheld_hidden', 'claimant').ok, false);
  assert.equal(nextTakedownState({ state: 'owner_notified' }, 'upheld_hidden', 'reviewer').listingHidden, true);
  assert.equal(validateTakedownRequest({ listingId: 'x' }).valid, false);
});

test('indicator catalog is honest about offline layers', () => {
  const ships = MAP_INDICATORS.find((i) => i.id === 'ships_ais');
  assert.equal(ships.status, 'offline_no_provider');
  assert.ok(liveIndicators().every((i) => i.source));
});
