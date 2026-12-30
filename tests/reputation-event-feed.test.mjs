import assert from 'node:assert/strict';
import test from 'node:test';
import { currentWeekStartIso, listingRowsToVerifiedEvents } from '../lib/reputation-event-feed.mjs';
import { weeklyLeaderboard } from '../lib/reputation-teams.mjs';

const weekStart = '2026-12-28T00:00:00.000Z';

test('only published listings become verified events, deduplicated by id', () => {
  const events = listingRowsToVerifiedEvents([
    { id: 'a', creator_label: 'Alpha', listing_status: 'published', created_at: '2026-12-29T10:00:00Z' },
    { id: 'a', creator_label: 'Alpha', listing_status: 'published', created_at: '2026-12-29T10:00:00Z' },
    { id: 'b', creator_label: 'Beta', listing_status: 'suspended', created_at: '2026-12-29T11:00:00Z' },
    { id: 'c', creator_label: '', listing_status: 'published', created_at: '2026-12-29T12:00:00Z' },
    { id: 'd', creator_label: 'Delta', listing_status: 'published', created_at: 'not-a-date' },
  ]);
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, 'listing_published');
  assert.equal(events[0].verified, true);
  assert.equal(events[0].idempotencyKey, 'listing:a');
  assert.equal(events[0].displayLabel, 'Alpha');
});

test('board scores real published listings and stays empty without them', () => {
  const events = listingRowsToVerifiedEvents([
    { id: 'a', creator_label: 'Alpha', listing_status: 'published', created_at: '2026-12-29T10:00:00Z' },
    { id: 'b', creator_label: 'Alpha', listing_status: 'published', created_at: '2026-12-30T10:00:00Z' },
    { id: 'c', creator_label: 'Beta', listing_status: 'published', created_at: '2026-12-20T10:00:00Z' },
  ]);
  const board = weeklyLeaderboard(events, weekStart);
  assert.equal(board.length, 1);
  assert.equal(board[0].points, 16);
  assert.equal(board[0].events, 2);
  assert.deepEqual(weeklyLeaderboard([], weekStart), []);
  assert.deepEqual(listingRowsToVerifiedEvents([]), []);
});

test('week start is Monday UTC', () => {
  assert.equal(currentWeekStartIso(new Date('2026-12-31T01:00:00Z')), '2026-12-28T00:00:00.000Z');
});
