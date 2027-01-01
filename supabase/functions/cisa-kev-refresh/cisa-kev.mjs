const CVE_PATTERN = /^CVE-[0-9]{4}-[0-9]{4,19}$/;
const CWE_PATTERN = /^CWE-[0-9]+$/;
const MAX_TEXT_LENGTH = 1200;

function cleanText(value, maxLength = MAX_TEXT_LENGTH) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength)
    : '';
}

function isDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

/**
 * Priority order so the dangerous entries are never buried under newer
 * routine ones (the buried-event failure: sorting by dateAdded alone and
 * then slicing hid overdue / known-ransomware entries):
 *   1. overdue (dueDate before today) first, earliest due first;
 *   2. known ransomware campaign use first;
 *   3. soonest dueDate;
 *   4. newest dateAdded; then cveID for determinism.
 * Every KEV entry is already known-exploited; this ranks urgency within it.
 */
export function compareCisaKevPriority(a, b, nowMs = Date.now()) {
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const overdueA = a.dueDate < today ? 0 : 1;
  const overdueB = b.dueDate < today ? 0 : 1;
  if (overdueA !== overdueB) return overdueA - overdueB;
  const ransomwareA = a.knownRansomwareCampaignUse === 'Known' ? 0 : 1;
  const ransomwareB = b.knownRansomwareCampaignUse === 'Known' ? 0 : 1;
  if (ransomwareA !== ransomwareB) return ransomwareA - ransomwareB;
  return a.dueDate.localeCompare(b.dueDate) ||
    b.dateAdded.localeCompare(a.dateAdded) ||
    a.cveID.localeCompare(b.cveID);
}

export function sortCisaKevByPriority(items, nowMs = Date.now()) {
  return [...items].sort((a, b) => compareCisaKevPriority(a, b, nowMs));
}

// Bump when the subset selection/display logic changes: the storage guard
// compares it against source_registry metadata so a logic change forces
// exactly one cache rewrite instead of being suppressed as "unchanged".
export const CISA_KEV_SELECTION_VERSION = 3;

// Entries CISA added within this window are the actionable news: a CVE
// listed yesterday as known-exploited must never be buried under the
// ~1,800 already-overdue historical entries (verified live 2027-01-01:
// 73 December additions, including one added the previous day, were
// absent from the displayed 50 because selection and cache-read order
// both favoured the oldest due dates).
export const CISA_KEV_RECENT_WINDOW_DAYS = 30;

function compareCisaKevNewest(a, b) {
  return b.dateAdded.localeCompare(a.dateAdded) ||
    (a.knownRansomwareCampaignUse === 'Known' ? 0 : 1) -
      (b.knownRansomwareCampaignUse === 'Known' ? 0 : 1) ||
    a.dueDate.localeCompare(b.dueDate) ||
    a.cveID.localeCompare(b.cveID);
}

/**
 * Diversified subset selection for the capped cache/display windows:
 * half the slots go to the newest additions, half to the priority order
 * (overdue / known-ransomware / earliest due), deduped by cveID. Sorting
 * by either key alone buries the other class — newest-only hid overdue
 * ransomware entries, priority-only hid every recent addition.
 */
export function selectCisaKevSubset(items, limit = 50, nowMs = Date.now()) {
  const safeLimit = Number.isInteger(limit) ? Math.max(1, Math.min(100, limit)) : 50;
  const selected = [];
  const seen = new Set();
  const take = (ordered, quota) => {
    let taken = 0;
    for (const item of ordered) {
      if (selected.length >= safeLimit || taken >= quota) break;
      if (seen.has(item.cveID)) continue;
      seen.add(item.cveID);
      selected.push(item);
      taken += 1;
    }
  };
  const newest = [...items].sort(compareCisaKevNewest);
  const prioritized = sortCisaKevByPriority(items, nowMs);
  take(newest, Math.ceil(safeLimit / 2));
  take(prioritized, safeLimit);
  take(newest, safeLimit);
  return selected;
}

/**
 * Display order: recent additions first (newest first), then the rest by
 * priority. The selection above guarantees both classes are present in
 * the window; this ordering keeps the fresh known-exploited entries at
 * the top instead of below years of overdue history.
 */
export function sortCisaKevForDisplay(items, nowMs = Date.now()) {
  const cutoff = new Date(nowMs - CISA_KEV_RECENT_WINDOW_DAYS * 24 * 60 * 60 * 1000)
    .toISOString().slice(0, 10);
  const recent = items.filter((item) => item.dateAdded >= cutoff).sort(compareCisaKevNewest);
  const rest = sortCisaKevByPriority(
    items.filter((item) => item.dateAdded < cutoff),
    nowMs,
  );
  return [...recent, ...rest];
}

export function normalizeCisaKevCatalog(raw, limit = 50, nowMs = Date.now()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const catalog = raw;
  const catalogVersion = cleanText(catalog.catalogVersion, 40);
  const dateReleased = typeof catalog.dateReleased === 'string' ? catalog.dateReleased : '';
  const releasedMillis = Date.parse(dateReleased);
  const count = catalog.count;
  const rows = catalog.vulnerabilities;
  if (
    !catalogVersion ||
    !Number.isFinite(releasedMillis) ||
    releasedMillis > nowMs + 5 * 60 * 1000 ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    !Array.isArray(rows) ||
    count !== rows.length
  ) {
    return null;
  }

  const normalizedByCve = new Map();
  const tomorrow = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  for (const item of rows) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const cveID = cleanText(item.cveID, 32).toUpperCase();
    const vendorProject = cleanText(item.vendorProject, 160);
    const product = cleanText(item.product, 200);
    const vulnerabilityName = cleanText(item.vulnerabilityName, 300);
    const shortDescription = cleanText(item.shortDescription, 1200);
    const requiredAction = cleanText(item.requiredAction, 1200);
    const dateAdded = item.dateAdded;
    const dueDate = item.dueDate;
    if (
      !CVE_PATTERN.test(cveID) ||
      !vendorProject ||
      !product ||
      !vulnerabilityName ||
      !shortDescription ||
      !requiredAction ||
      !isDateOnly(dateAdded) ||
      !isDateOnly(dueDate) ||
      // A future-dated addition would pin itself atop the recent window
      // indefinitely; one day of timezone slack is enough.
      dateAdded > tomorrow
    ) {
      continue;
    }

    const ransomware = item.knownRansomwareCampaignUse === 'Known'
      ? 'Known'
      : item.knownRansomwareCampaignUse === 'Unknown'
        ? 'Unknown'
        : null;
    const cwes = Array.isArray(item.cwes)
      ? item.cwes.filter((value) => typeof value === 'string' && CWE_PATTERN.test(value)).slice(0, 20)
      : [];

    const entry = {
      cveID,
      vendorProject,
      product,
      vulnerabilityName,
      dateAdded,
      shortDescription,
      requiredAction,
      dueDate,
      knownRansomwareCampaignUse: ransomware,
      forensicTriage: item.forensicTriage === 'Yes' || item.forensicTriage === 'No' ? item.forensicTriage : null,
      cwes,
      nvdUrl: 'https://nvd.nist.gov/vuln/detail/' + cveID,
    };
    // Duplicate CVE rows: keep the newest addition record instead of
    // counting both in validatedCount and letting selection dedupe
    // keep whichever copy sorted first.
    const previous = normalizedByCve.get(cveID);
    if (!previous || entry.dateAdded >= previous.dateAdded) {
      normalizedByCve.set(cveID, entry);
    }
  }
  const normalized = [...normalizedByCve.values()];

  // Diversified selection BEFORE slicing so the capped subset keeps both
  // the newest additions and the most urgent entries; display order puts
  // recent additions first.
  const safeLimit = Number.isInteger(limit) ? Math.max(1, Math.min(100, limit)) : 50;
  return {
    catalogVersion,
    dateReleased: new Date(releasedMillis).toISOString(),
    count,
    validatedCount: normalized.length,
    vulnerabilities: sortCisaKevForDisplay(
      selectCisaKevSubset(normalized, safeLimit, nowMs),
      nowMs,
    ),
  };
}

/**
 * A catalog file frozen upstream (old dateReleased) must not be labelled
 * fresh just because the fetch succeeded: CISA republishes on business
 * days, so a release older than ten days is stale evidence.
 */
export const CISA_KEV_CATALOG_MAX_AGE_DAYS = 10;
export function isCisaKevCatalogStale(dateReleased, nowMs = Date.now()) {
  const releasedMs = typeof dateReleased === 'string' ? Date.parse(dateReleased) : NaN;
  if (!Number.isFinite(releasedMs)) return true;
  return nowMs - releasedMs > CISA_KEV_CATALOG_MAX_AGE_DAYS * 24 * 60 * 60 * 1000
    || releasedMs > nowMs + 5 * 60 * 1000;
}
