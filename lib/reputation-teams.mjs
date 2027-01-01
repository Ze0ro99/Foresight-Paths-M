/**
 * Reputation, teams and weekly leaderboards — deterministic scoring from
 * VERIFIED community events only. No event, no points: nothing here invents
 * activity, and points are a display score, never a Pi/PFO payout promise.
 * Issuance stays gated until verified events, anti-abuse review and an
 * appeal path are operating (see docs/REPUTATION_TEAMS_DESIGN.md).
 */
export const REPUTATION_EVENT_POINTS = Object.freeze({
  verified_report: 10,
  evidence_review: 6,
  proposal_supported: 4,
  listing_published: 8,
  help_answer_accepted: 5,
  moderation_upheld: -15,
  spam_confirmed: -25,
});

export function isVerifiedEvent(event) {
  return Boolean(event && event.verified === true && event.piUid
    && Object.hasOwn(REPUTATION_EVENT_POINTS, event.kind)
    && Number.isFinite(Date.parse(event.at)));
}

/** Clock-skew allowance for event timestamps slightly ahead of `now`. */
export const REPUTATION_FUTURE_SKEW_MS = 5 * 60 * 1000;

function resolveNowMs(now) {
  if (now === null || now === undefined) return Date.now();
  const ms = now instanceof Date ? now.getTime()
    : typeof now === 'string' ? Date.parse(now)
      : Number(now);
  return Number.isFinite(ms) ? ms : Date.now();
}

/**
 * Dedupe verified events by idempotency key (falling back to
 * uid+kind+time) and drop events dated beyond now + small skew, so a
 * replayed feed row or a future-dated row can never score twice or early.
 */
export function dedupeVerifiedEvents(events = [], { now = null } = {}) {
  const nowMs = resolveNowMs(now);
  const seen = new Set();
  const deduped = [];
  for (const event of Array.isArray(events) ? events : []) {
    if (!isVerifiedEvent(event)) continue;
    const at = Date.parse(event.at);
    if (at > nowMs + REPUTATION_FUTURE_SKEW_MS) continue;
    const key = typeof event.idempotencyKey === 'string' && event.idempotencyKey.trim()
      ? event.idempotencyKey.trim()
      : `${event.piUid}|${event.kind}|${event.at}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(event);
  }
  return deduped;
}

/** Score one Pioneer from verified events inside an optional ISO window. */
export function reputationScore(events = [], { from = null, to = null, now = null } = {}) {
  let points = 0; let counted = 0;
  for (const event of dedupeVerifiedEvents(events, { now })) {
    const at = Date.parse(event.at);
    if (from && at < Date.parse(from)) continue;
    if (to && at >= Date.parse(to)) continue;
    points += REPUTATION_EVENT_POINTS[event.kind]; counted += 1;
  }
  return { points: Math.max(0, points), countedEvents: counted, issued: counted > 0 };
}

export function reputationLevel(points) {
  if (points >= 500) return 'guardian';
  if (points >= 200) return 'analyst';
  if (points >= 50) return 'contributor';
  if (points > 0) return 'newcomer';
  return 'unissued';
}

/** Weekly leaderboard: verified events in [weekStart, weekStart+7d) only. */
export function weeklyLeaderboard(events = [], weekStartIso, limit = 20, { now = null } = {}) {
  const start = Date.parse(weekStartIso);
  if (!Number.isFinite(start)) return [];
  const end = start + 7 * 24 * 3600 * 1000;
  const byUser = new Map();
  for (const event of dedupeVerifiedEvents(events, { now })) {
    const at = Date.parse(event.at);
    if (at < start || at >= end) continue;
    const row = byUser.get(event.piUid) ?? { piUid: event.piUid, points: 0, events: 0 };
    row.points += REPUTATION_EVENT_POINTS[event.kind]; row.events += 1;
    byUser.set(event.piUid, row);
  }
  return [...byUser.values()]
    .map((row) => ({ ...row, points: Math.max(0, row.points) }))
    .filter((row) => row.points > 0)
    .sort((a, b) => b.points - a.points || b.events - a.events || a.piUid.localeCompare(b.piUid))
    .slice(0, Math.max(0, limit))
    .map((row, index) => ({ rank: index + 1, ...row, level: reputationLevel(row.points) }));
}

/** Team score = sum of members' verified weekly points; no member, no score. */
export function teamLeaderboard(teams = [], events = [], weekStartIso, limit = 20, { now = null } = {}) {
  const board = new Map(weeklyLeaderboard(events, weekStartIso, Number.MAX_SAFE_INTEGER, { now })
    .map((row) => [row.piUid, row.points]));
  return teams
    .filter((team) => team && team.id && Array.isArray(team.memberPiUids) && team.memberPiUids.length)
    .map((team) => {
      // A duplicated member uid must never multiply that member's points.
      const memberPiUids = [...new Set(team.memberPiUids.filter((uid) => typeof uid === 'string' && uid))];
      return {
        id: team.id, name: String(team.name ?? team.id),
        members: memberPiUids.length,
        points: memberPiUids.reduce((sum, uid) => sum + (board.get(uid) ?? 0), 0),
      };
    })
    .filter((team) => team.points > 0)
    .sort((a, b) => b.points - a.points || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, limit))
    .map((team, index) => ({ rank: index + 1, ...team }));
}
