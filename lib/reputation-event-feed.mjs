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

export function currentWeekStartIso(now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return start.toISOString();
}
