/**
 * Local intent drafts (phase 28c) — the honest fallback while the
 * intent-request lifecycle store is not deployed (Supabase migrations
 * 20270101130000 + 20270101160000 and the agent-workbench Edge deploy are
 * still pending, so the server records nothing and returns
 * INTENT_STORE_UNAVAILABLE).
 *
 * A local draft is ONLY a note on this device/browser: it is not recorded
 * on any server, the listing owner never sees it, and it creates no
 * payment, reservation, entitlement, ownership transfer or obligation for
 * either side. Settlement stays disabled and `payable` is always false.
 * PFO/PFOs are internal in-app points only — not Pi, not an alternative
 * currency, with no exchange rate.
 *
 * Drafts are built from a strict field whitelist: no Pi uid, username,
 * access token, wallet address or any other secret/identifier is ever
 * stored or exported. Size is bounded (count, title length, total JSON
 * bytes) so a draft list can never grow into a storage or export hazard.
 */

export const LOCAL_INTENT_DRAFT_STORAGE_KEY = 'foresight:local-intent-drafts:v1';

export const LOCAL_INTENT_DRAFT_POLICY = Object.freeze({
  kinds: Object.freeze(['rent', 'buy']),
  maxDrafts: 20,
  maxTitleLength: 120,
  maxListingIdLength: 128,
  maxSerializedBytes: 16384,
  state: 'local_draft_not_recorded',
  recorded: false,
  ownerVisible: false,
  binding: false,
  payable: false,
  settlement: 'disabled',
  entitlementGranted: false,
  pointsNature: 'internal_app_points_only',
});

const DRAFT_NOTICE = Object.freeze({
  en: 'Local draft only — not recorded on any server, not visible to the listing owner, and not binding. No payment, reservation or ownership transfer. PFO/PFOs are internal points only.',
  ar: 'مسودة محلية فقط — غير مسجّلة على أي خادم، ولا يراها مالك العرض، وغير ملزمة. لا دفع ولا حجز ولا نقل ملكية. PFO/PFOs نقاط داخلية فقط.',
});

function cleanListingId(value) {
  const text = String(value ?? '').trim();
  if (!text || text.length > LOCAL_INTENT_DRAFT_POLICY.maxListingIdLength) return null;
  // Listing ids are opaque catalogue ids; reject anything that could smuggle
  // whitespace/control content into storage or an exported file.
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(text)) return null;
  return text;
}

function cleanTitle(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.slice(0, LOCAL_INTENT_DRAFT_POLICY.maxTitleLength);
}

function cleanPfos(value) {
  const text = String(value ?? '').trim();
  return /^[1-9][0-9]{0,18}$/.test(text) ? text : null;
}

function cleanCreatedAt(value) {
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

/**
 * Build one local draft from catalogue fields only. Returns null when the
 * input cannot make an honest draft (unknown kind, unusable listing id or
 * title, no quoted PFO price). Extra input fields — uid, token, username,
 * wallet, mission, anything — are dropped by construction.
 */
export function createLocalIntentDraft(input = {}) {
  const kind = LOCAL_INTENT_DRAFT_POLICY.kinds.includes(input?.kind) ? input.kind : null;
  const listingId = cleanListingId(input?.listingId);
  const listingTitle = cleanTitle(input?.listingTitle);
  const quotedPricePfos = cleanPfos(input?.quotedPricePfos);
  if (!kind || !listingId || !listingTitle || !quotedPricePfos) return null;
  const createdAt = cleanCreatedAt(input?.createdAt) ?? new Date().toISOString();
  return Object.freeze({
    kind,
    listingId,
    listingTitle,
    quotedPricePfos,
    createdAt,
    state: LOCAL_INTENT_DRAFT_POLICY.state,
    recorded: false,
    ownerVisible: false,
    binding: false,
    payable: false,
    settlement: LOCAL_INTENT_DRAFT_POLICY.settlement,
    entitlementGranted: false,
  });
}

/** Re-validate an untrusted parsed draft (storage/export round-trip). */
export function normalizeLocalIntentDraft(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (value.state !== LOCAL_INTENT_DRAFT_POLICY.state) return null;
  if (value.recorded !== false || value.binding !== false || value.payable !== false) return null;
  return createLocalIntentDraft(value);
}

/**
 * Add a draft, replacing any existing draft for the same listing + kind so
 * repeated taps never stack duplicates. Newest first, capped in count.
 * Returns { drafts, added } — `added` is false for an unusable draft.
 */
export function upsertLocalIntentDraft(drafts, draft) {
  const clean = normalizeLocalIntentDraft(draft);
  const current = Array.isArray(drafts) ? drafts.map(normalizeLocalIntentDraft).filter(Boolean) : [];
  if (!clean) return { drafts: current, added: false };
  const rest = current.filter((item) => !(item.listingId === clean.listingId && item.kind === clean.kind));
  return {
    drafts: [clean, ...rest].slice(0, LOCAL_INTENT_DRAFT_POLICY.maxDrafts),
    added: true,
  };
}

export function removeLocalIntentDraft(drafts, { listingId, kind } = {}) {
  const current = Array.isArray(drafts) ? drafts.map(normalizeLocalIntentDraft).filter(Boolean) : [];
  return current.filter((item) => !(item.listingId === listingId && item.kind === kind));
}

export function hasLocalIntentDraft(drafts, { listingId, kind } = {}) {
  if (!Array.isArray(drafts)) return false;
  return drafts.some((item) => item?.listingId === listingId && item?.kind === kind
    && item?.state === LOCAL_INTENT_DRAFT_POLICY.state);
}

/** Serialize for localStorage; refuses oversize payloads instead of truncating silently. */
export function serializeLocalIntentDrafts(drafts) {
  const clean = (Array.isArray(drafts) ? drafts : [])
    .map(normalizeLocalIntentDraft).filter(Boolean)
    .slice(0, LOCAL_INTENT_DRAFT_POLICY.maxDrafts);
  const text = JSON.stringify(clean);
  return new TextEncoder().encode(text).length <= LOCAL_INTENT_DRAFT_POLICY.maxSerializedBytes
    ? text
    : '[]';
}

/** Parse untrusted storage content; anything malformed becomes an empty list. */
export function parseLocalIntentDrafts(text) {
  if (typeof text !== 'string' || !text) return [];
  if (new TextEncoder().encode(text).length > LOCAL_INTENT_DRAFT_POLICY.maxSerializedBytes) return [];
  let parsed;
  try { parsed = JSON.parse(text); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set();
  const drafts = [];
  for (const item of parsed) {
    const clean = normalizeLocalIntentDraft(item);
    if (!clean) continue;
    const key = clean.listingId + ':' + clean.kind;
    if (seen.has(key)) continue;
    seen.add(key);
    drafts.push(clean);
    if (drafts.length >= LOCAL_INTENT_DRAFT_POLICY.maxDrafts) break;
  }
  return drafts;
}

/**
 * Export document the user can save/share themselves. The not-recorded,
 * not-binding notice travels inside the file so the export can never be
 * mistaken for a registered request or a contract.
 */
export function buildLocalIntentDraftExport(drafts, exportedAt) {
  const clean = (Array.isArray(drafts) ? drafts : [])
    .map(normalizeLocalIntentDraft).filter(Boolean)
    .slice(0, LOCAL_INTENT_DRAFT_POLICY.maxDrafts);
  return {
    format: 'foresight-local-intent-drafts/v1',
    notice: { ...DRAFT_NOTICE },
    recorded: false,
    ownerVisible: false,
    binding: false,
    payable: false,
    settlement: LOCAL_INTENT_DRAFT_POLICY.settlement,
    pointsNature: LOCAL_INTENT_DRAFT_POLICY.pointsNature,
    exportedAt: cleanCreatedAt(exportedAt) ?? new Date().toISOString(),
    drafts: clean,
  };
}

export function localIntentDraftNotice(locale) {
  return locale === 'ar' ? DRAFT_NOTICE.ar : DRAFT_NOTICE.en;
}
