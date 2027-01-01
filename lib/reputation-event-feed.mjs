/**
 * Verified-event feed for reputation: the only production source wired today
 * is published agent-marketplace listings. A listing reaches `published`
 * status only through the service-role publish RPC after Pi-authenticated
 * ownership checks, so each published listing is one verified
 * `listing_published` event, deduplicated by listing id (idempotency key).
 * Identity shown is the public creator_label the creator chose for the
 * listing — never the raw Pi UID, which is not public-readable.
 */
export function listingRowsToVerifiedEvents(rows = []) {
  const seen = new Set();
  const events = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || row.listing_status !== 'published') continue;
    const id = String(row.id ?? '').trim();
    const label = String(row.creator_label ?? '').trim().slice(0, 60);
    const at = String(row.created_at ?? '');
    if (!id || !label || seen.has(id) || !Number.isFinite(Date.parse(at))) continue;
    seen.add(id);
    events.push({
      kind: 'listing_published',
      piUid: `creator:${label.toLowerCase()}`,
      displayLabel: label,
      at,
      verified: true,
      idempotencyKey: `listing:${id}`,
    });
  }
  return events;
}

/** Counted-event window cap and the bounded fetch that feeds it. */
export const REPUTATION_WINDOW_CAP = 500;
export const REPUTATION_FETCH_LIMIT = 1000;

/**
 * Pick the counted window from newest-first rows by creator round-robin:
 * one creator publishing in a burst cannot fill the whole window and bury
 * every other creator. Within a creator, newest rows win. Returns the
 * selected rows plus whether anything fetched was left out.
 */
export function selectDiversifiedListingRows(rows = [], cap = REPUTATION_WINDOW_CAP) {
  const list = Array.isArray(rows) ? rows : [];
  const safeCap = Number.isInteger(cap) && cap > 0 ? cap : REPUTATION_WINDOW_CAP;
  const byCreator = new Map();
  for (const row of list) {
    const label = String(row?.creator_label ?? '').trim().toLowerCase() || 'creator';
    if (!byCreator.has(label)) byCreator.set(label, []);
    byCreator.get(label).push(row);
  }
  const queues = [...byCreator.values()];
  const selected = [];
  for (let round = 0; selected.length < safeCap; round += 1) {
    let progressed = false;
    for (const queue of queues) {
      if (round < queue.length) {
        selected.push(queue[round]);
        progressed = true;
        if (selected.length >= safeCap) break;
      }
    }
    if (!progressed) break;
  }
  return { rows: selected, partial: selected.length < list.length, cap: safeCap };
}

export function currentWeekStartIso(now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return start.toISOString();
}
