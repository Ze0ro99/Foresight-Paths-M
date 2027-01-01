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
    releasedMillis > Date.now() + 5 * 60 * 1000 ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    !Array.isArray(rows) ||
    count !== rows.length
  ) {
    return null;
  }

  const normalized = [];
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
      !isDateOnly(dueDate)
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

    normalized.push({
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
    });
  }

  // Priority-sort BEFORE slicing so the capped subset keeps the most
  // urgent entries, not merely the newest.
  const prioritized = sortCisaKevByPriority(normalized, nowMs);
  const safeLimit = Number.isInteger(limit) ? Math.max(1, Math.min(100, limit)) : 50;
  return {
    catalogVersion,
    dateReleased: new Date(releasedMillis).toISOString(),
    count,
    validatedCount: normalized.length,
    vulnerabilities: prioritized.slice(0, safeLimit),
  };
}
