import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const panel = readFileSync(new URL('../components/ReputationLeaderboardPanel.tsx', import.meta.url), 'utf8');
const community = readFileSync(new URL('../app/portals/community/page.tsx', import.meta.url), 'utf8');
const piNext = readFileSync(new URL('../docs/PI_NEXT_SUBMISSION_2027.md', import.meta.url), 'utf8');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');

test('leaderboard panel is mounted in the community portal', () => {
  assert.match(community, /ReputationLeaderboardPanel/);
});

test('leaderboard renders honest empty state, no fabricated scores or payout promise', () => {
  assert.match(panel, /\/api\/community\/reputation/);
  assert.match(panel, /No verified community events this week yet/);
  assert.match(panel, /no payout promise/);
  assert.doesNotMatch(panel, /Math\.random|mock|sampleData|demoPoints/i);
});

test('Pi Next disclosure: Premium open, Link Sentinel closed behind gates', () => {
  assert.match(piNext, /Premium product is an owner-approved/);
  assert.match(piNext, /Link Sentinel remains closed/);
  assert.match(piNext, /fresh viable Mainnet fee quote/);
  assert.doesNotMatch(piNext, /new sales paused/);
});

test('README sales state matches reopened Premium and closed Link', () => {
  assert.match(readme, /Premium new sales were reopened on 30 December 2026/);
  assert.match(readme, /Link Sentinel checkout remains closed/);
  assert.doesNotMatch(readme, /new subscription sales are closed\/under maintenance/);
});
