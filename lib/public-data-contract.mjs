const MAX_PUBLIC_RECORD_BYTES = 128 * 1024;
export const MAX_PUBLIC_BATCH_ROWS = 100;
export const MAX_PUBLIC_BATCH_BYTES = 1024 * 1024;

const PRIVATE_FIELD_NAMES = new Set([
  'uid',
  'piuid',
  'pioneeruid',
  'useruid',
  'userid',
  'wallet',
  'walletaddress',
  'walletid',
  'walletpublickey',
  'payment',
  'paymentid',
  'paymentintent',
  'paymentintentid',
  'paymentreceipt',
  'receipt',
  'entitlement',
  'entitlementid',
  'balance',
  'financialentry',
  'financialtransaction',
  'authorization',
  'accesstoken',
  'refreshtoken',
  'apikey',
  'secret',
  'secretkey',
  'privatekey',
  'signingkey',
  'password',
  'email',
  'emailaddress',
  'phone',
  'phonenumber',
  'session',
  'sessionid',
  'sessiontoken',
]);

const PRIVATE_FIELD_FRAGMENTS = [
  'pioneeruid',
  'piuid',
  'userid',
  'useruid',
  'wallet',
  'payment',
  'receipt',
  'entitlement',
  'financial',
  'authorization',
  'credential',
  'secret',
  'password',
  'email',
  'phone',
  'session',
  'balance',
  'apikey',
  'accesstoken',
  'refreshtoken',
];

function normalizeFieldName(value) {
  return String(value).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function assertEmbeddedUrls(value, path) {
  const candidates = value.match(/https?:\\/\\/[^\\s"'<>]+/gi) ?? [];
  for (const candidate of candidates) {
    const raw = candidate.replace(/[),.;]+$/, '');
    let url;
    try { url = new URL(raw); } catch { throw new Error('PUBLIC_DATA_INVALID_EMBEDDED_URL:' + path); }
    if (url.protocol !== 'https:' || url.username || url.password) {
      throw new Error('PUBLIC_DATA_UNSAFE_EMBEDDED_URL:' + path);
    }
    for (const key of url.searchParams.keys()) {
      if (/token|secret|key|auth|signature|session|credential/i.test(key)) {
        throw new Error('PUBLIC_DATA_URL_CONTAINS_CREDENTIAL:' + path);
      }
    }
  }
}

function assertSafeTree(value, path = '$', depth = 0) {
  if (depth > 8) throw new Error('PUBLIC_DATA_MAX_DEPTH_EXCEEDED');
  if (value === null || value === undefined) return;
  if (typeof value === 'string') {
    if (new TextEncoder().encode(value).byteLength > 128 * 1024) {
      throw new Error('PUBLIC_DATA_STRING_TOO_LARGE');
    }
    assertEmbeddedUrls(value, path);
    return;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return;
  if (Array.isArray(value)) {
    if (value.length > 10_000) throw new Error('PUBLIC_DATA_ARRAY_TOO_LARGE');
    value.forEach((item, index) => assertSafeTree(item, path + '[' + index + ']', depth + 1));
    return;
  }
  if (typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new Error('PUBLIC_DATA_UNSUPPORTED_VALUE');
  }
  for (const [key, child] of Object.entries(value)) {
    const normalized = normalizeFieldName(key);
    if (PRIVATE_FIELD_NAMES.has(normalized) || PRIVATE_FIELD_FRAGMENTS.some(fragment => normalized.includes(fragment))) {
      throw new Error('PUBLIC_DATA_PRIVATE_FIELD_REJECTED:' + path + '.' + key);
    }
    assertSafeTree(child, path + '.' + key, depth + 1);
  }
}
function canonicalize(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonicalize(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function jsonObject(value, code) {
  let parsed = value;
  if (typeof value === 'string') {
    try { parsed = JSON.parse(value); } catch { throw new Error(code + '_INVALID_JSON'); }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(code + '_EXPECTED_OBJECT');
  }
  assertSafeTree(parsed);
  return parsed;
}

function requiredText(value, field, max = 4096) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error('PUBLIC_DATA_INVALID_FIELD:' + field);
  }
  return value.trim();
}

function nullableText(value, max = 4096) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || value.length > max) throw new Error('PUBLIC_DATA_INVALID_OPTIONAL_TEXT');
  return value;
}

function requiredTimestamp(value, field) {
  const text = requiredText(value, field, 64);
  if (!Number.isFinite(Date.parse(text))) throw new Error('PUBLIC_DATA_INVALID_TIMESTAMP:' + field);
  return new Date(text).toISOString();
}

function nullableTimestamp(value, field) {
  if (value === null || value === undefined || value === '') return null;
  return requiredTimestamp(value, field);
}

function safeHttpsUrl(value, field) {
  const text = requiredText(value, field, 4096);
  let url;
  try { url = new URL(text); } catch { throw new Error('PUBLIC_DATA_INVALID_URL:' + field); }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('PUBLIC_DATA_UNSAFE_URL:' + field);
  }
  for (const key of url.searchParams.keys()) {
    if (/token|secret|key|auth|signature|session|credential/i.test(key)) {
      throw new Error('PUBLIC_DATA_URL_CONTAINS_CREDENTIAL:' + field);
    }
  }
  return url.toString();
}

function freshnessState(observedAt, nowMs, maxAgeMs) {
  const observedMs = Date.parse(observedAt);
  if (!Number.isFinite(observedMs) || observedMs > nowMs + 5 * 60_000) return 'unknown';
  return nowMs - observedMs <= maxAgeMs ? 'fresh' : 'stale';
}

async function sha256(value) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('PUBLIC_DATA_WEB_CRYPTO_UNAVAILABLE');
  const bytes = new TextEncoder().encode(canonicalize(value));
  const digest = await subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function assertRecordSize(value) {
  const bytes = new TextEncoder().encode(canonicalize(value)).byteLength;
  if (bytes > MAX_PUBLIC_RECORD_BYTES) throw new Error('PUBLIC_DATA_RECORD_TOO_LARGE');
  return bytes;
}

export function validatePublicBatch(rows, {
  maxRows = MAX_PUBLIC_BATCH_ROWS,
  maxBytes = MAX_PUBLIC_BATCH_BYTES,
} = {}) {
  if (!Array.isArray(rows)) throw new Error('PUBLIC_DATA_BATCH_EXPECTED_ARRAY');
  if (!Number.isInteger(maxRows) || maxRows < 1 || maxRows > MAX_PUBLIC_BATCH_ROWS) {
    throw new Error('PUBLIC_DATA_BATCH_LIMIT_INVALID');
  }
  if (!Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_PUBLIC_BATCH_BYTES) {
    throw new Error('PUBLIC_DATA_BATCH_BYTE_LIMIT_INVALID');
  }
  if (rows.length > maxRows) throw new Error('PUBLIC_DATA_BATCH_ROW_LIMIT_EXCEEDED');
  let totalBytes = 0;
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || Object.getPrototypeOf(row) !== Object.prototype) {
      throw new Error('PUBLIC_DATA_BATCH_ROW_INVALID');
    }
    assertSafeTree(row);
    totalBytes += assertRecordSize(row);
  }
  if (totalBytes > maxBytes) throw new Error('PUBLIC_DATA_BATCH_BYTE_LIMIT_EXCEEDED');
  return { rowCount: rows.length, byteCount: totalBytes };
}

export async function mapPublicSourceRegistryRow(row, { nowMs = Date.now() } = {}) {
  assertSafeTree(row);
  const metadata = jsonObject(row.metadata ?? {}, 'PUBLIC_SOURCE_METADATA');
  const mapped = {
    source_key: requiredText(row.source_key, 'source_key', 120),
    source_id: requiredText(row.id, 'id', 80),
    display_name: requiredText(row.display_name, 'display_name', 240),
    source_type: requiredText(row.source_type, 'source_type', 80),
    endpoint_host: requiredText(row.endpoint_host, 'endpoint_host', 253),
    attribution_url: safeHttpsUrl(row.attribution_url, 'attribution_url'),
    enabled: row.enabled === true ? 1 : row.enabled === false ? 0 : (() => { throw new Error('PUBLIC_DATA_INVALID_FIELD:enabled'); })(),
    coverage_note: requiredText(row.coverage_note, 'coverage_note', 2000),
    last_checked_at: nullableTimestamp(row.last_checked_at, 'last_checked_at'),
    last_success_at: nullableTimestamp(row.last_success_at, 'last_success_at'),
    last_error_at: nullableTimestamp(row.last_error_at, 'last_error_at'),
    last_error_code: nullableText(row.last_error_code, 120),
    metadata_json: canonicalize(metadata),
    created_at: requiredTimestamp(row.created_at, 'created_at'),
    updated_at: requiredTimestamp(row.updated_at, 'updated_at'),
  };
  mapped.freshness_state = mapped.last_success_at
    ? freshnessState(mapped.last_success_at, nowMs, 7 * 24 * 60 * 60_000)
    : 'unknown';
  mapped.provenance_sha256 = await sha256({ ...mapped });
  assertRecordSize(mapped);
  return mapped;
}

export async function mapPublicNewsItem(row, sourceKey, { nowMs = Date.now() } = {}) {
  assertSafeTree(row);
  const metadata = jsonObject(row.metadata ?? {}, 'PUBLIC_NEWS_METADATA');
  const mapped = {
    id: requiredText(row.id, 'id', 100),
    source_id: requiredText(row.source_id, 'source_id', 80),
    source_key: requiredText(sourceKey, 'source_key', 120),
    external_id: requiredText(row.external_id, 'external_id', 512),
    category: requiredText(row.category, 'category', 120),
    title: requiredText(row.title, 'title', 1000),
    summary: nullableText(row.summary, 12_000),
    canonical_url: safeHttpsUrl(row.canonical_url, 'canonical_url'),
    source_domain: requiredText(row.source_domain, 'source_domain', 253),
    language_code: nullableText(row.language_code, 24),
    source_country: nullableText(row.source_country, 8),
    published_at: nullableTimestamp(row.published_at, 'published_at'),
    observed_at: requiredTimestamp(row.observed_at, 'observed_at'),
    fetched_at: requiredTimestamp(row.fetched_at, 'fetched_at'),
    content_hash: nullableText(row.content_hash, 256),
    evidence_class: requiredText(row.evidence_class, 'evidence_class', 120),
    metadata_json: canonicalize(metadata),
  };
  mapped.freshness_state = freshnessState(mapped.observed_at, nowMs, 7 * 24 * 60 * 60_000);
  mapped.provenance_sha256 = await sha256({ ...mapped });
  assertRecordSize(mapped);
  return mapped;
}

export async function mapPublicHazardEvent(row, sourceKey, { nowMs = Date.now() } = {}) {
  assertSafeTree(row);
  const properties = jsonObject(row.properties ?? {}, 'PUBLIC_HAZARD_PROPERTIES');
  const magnitude = row.magnitude === null || row.magnitude === undefined ? null : Number(row.magnitude);
  const latitude = row.latitude === null || row.latitude === undefined ? null : Number(row.latitude);
  const longitude = row.longitude === null || row.longitude === undefined ? null : Number(row.longitude);
  if (magnitude !== null && !Number.isFinite(magnitude)) throw new Error('PUBLIC_DATA_INVALID_FIELD:magnitude');
  if (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) throw new Error('PUBLIC_DATA_INVALID_FIELD:latitude');
  if (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) throw new Error('PUBLIC_DATA_INVALID_FIELD:longitude');
  const mapped = {
    id: requiredText(row.id, 'id', 100),
    source_id: requiredText(row.source_id, 'source_id', 80),
    source_key: requiredText(sourceKey, 'source_key', 120),
    external_id: requiredText(row.external_id, 'external_id', 512),
    hazard_type: requiredText(row.hazard_type, 'hazard_type', 120),
    title: requiredText(row.title, 'title', 1000),
    description: nullableText(row.description, 16_000),
    severity_label: nullableText(row.severity_label, 120),
    magnitude,
    latitude,
    longitude,
    location_label: nullableText(row.location_label, 1000),
    occurred_at: nullableTimestamp(row.occurred_at, 'occurred_at'),
    observed_at: requiredTimestamp(row.observed_at, 'observed_at'),
    source_url: safeHttpsUrl(row.source_url, 'source_url'),
    status: requiredText(row.status, 'status', 80),
    properties_json: canonicalize(properties),
  };
  mapped.freshness_state = freshnessState(mapped.observed_at, nowMs, 30 * 24 * 60 * 60_000);
  mapped.provenance_sha256 = await sha256({ ...mapped });
  assertRecordSize(mapped);
  return mapped;
}

export async function mapPublicCisaKevItem(row, sourceKey, { nowMs = Date.now() } = {}) {
  assertSafeTree(row);
  if (!Array.isArray(row.cwes)) throw new Error('PUBLIC_DATA_INVALID_FIELD:cwes');
  assertSafeTree(row.cwes);
  const cveId = requiredText(row.cve_id, 'cve_id', 32);
  if (!/^CVE-[0-9]{4}-[0-9]{4,}$/.test(cveId)) {
    throw new Error('PUBLIC_DATA_INVALID_FIELD:cve_id');
  }
  const mapped = {
    cve_id: cveId,
    source_key: requiredText(sourceKey, 'source_key', 120),
    vendor_project: requiredText(row.vendor_project, 'vendor_project', 512),
    product: requiredText(row.product, 'product', 512),
    vulnerability_name: requiredText(row.vulnerability_name, 'vulnerability_name', 1000),
    date_added: requiredText(String(row.date_added ?? ''), 'date_added', 32),
    short_description: requiredText(row.short_description, 'short_description', 12_000),
    required_action: requiredText(row.required_action, 'required_action', 6000),
    due_date: requiredText(String(row.due_date ?? ''), 'due_date', 32),
    known_ransomware_campaign_use: nullableText(row.known_ransomware_campaign_use, 120),
    forensic_triage: nullableText(row.forensic_triage, 12_000),
    cwes_json: JSON.stringify(row.cwes),
    catalog_version: requiredText(row.catalog_version, 'catalog_version', 120),
    catalog_date_released: requiredTimestamp(row.catalog_date_released, 'catalog_date_released'),
    source_url: safeHttpsUrl(row.source_url, 'source_url'),
    observed_at: requiredTimestamp(row.observed_at, 'observed_at'),
    updated_at: requiredTimestamp(row.updated_at, 'updated_at'),
  };
  mapped.freshness_state = freshnessState(mapped.observed_at, nowMs, 30 * 24 * 60 * 60_000);
  mapped.provenance_sha256 = await sha256({ ...mapped });
  assertRecordSize(mapped);
  return mapped;
}
, depth = 0) {
  if (depth > 8) throw new Error('PUBLIC_DATA_MAX_DEPTH_EXCEEDED');
  if (value === null || value === undefined) return;
  if (typeof value === 'string') {
    if (new TextEncoder().encode(value).byteLength > 128 * 1024) {
      throw new Error('PUBLIC_DATA_STRING_TOO_LARGE');
    }
    assertEmbeddedUrls(value, path);
    return;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return;
  if (Array.isArray(value)) {
    if (value.length > 10_000) throw new Error('PUBLIC_DATA_ARRAY_TOO_LARGE');
    value.forEach((item, index) => assertSafeTree(item, path + '[' + index + ']', depth + 1));
    return;
  }
  if (typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new Error('PUBLIC_DATA_UNSUPPORTED_VALUE');
  }
  for (const [key, child] of Object.entries(value)) {
    const normalized = normalizeFieldName(key);
    if (PRIVATE_FIELD_NAMES.has(normalized) || PRIVATE_FIELD_FRAGMENTS.some(fragment => normalized.includes(fragment))) {
      throw new Error('PUBLIC_DATA_PRIVATE_FIELD_REJECTED:' + path + '.' + key);
    }
    assertSafeTree(child, path + '.' + key, depth + 1);
  }
}

function canonicalize(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonicalize(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function jsonObject(value, code) {
  let parsed = value;
  if (typeof value === 'string') {
    try { parsed = JSON.parse(value); } catch { throw new Error(code + '_INVALID_JSON'); }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(code + '_EXPECTED_OBJECT');
  }
  assertSafeTree(parsed);
  return parsed;
}

function requiredText(value, field, max = 4096) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error('PUBLIC_DATA_INVALID_FIELD:' + field);
  }
  return value.trim();
}

function nullableText(value, max = 4096) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || value.length > max) throw new Error('PUBLIC_DATA_INVALID_OPTIONAL_TEXT');
  return value;
}

function requiredTimestamp(value, field) {
  const text = requiredText(value, field, 64);
  if (!Number.isFinite(Date.parse(text))) throw new Error('PUBLIC_DATA_INVALID_TIMESTAMP:' + field);
  return new Date(text).toISOString();
}

function nullableTimestamp(value, field) {
  if (value === null || value === undefined || value === '') return null;
  return requiredTimestamp(value, field);
}

function safeHttpsUrl(value, field) {
  const text = requiredText(value, field, 4096);
  let url;
  try { url = new URL(text); } catch { throw new Error('PUBLIC_DATA_INVALID_URL:' + field); }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('PUBLIC_DATA_UNSAFE_URL:' + field);
  }
  for (const key of url.searchParams.keys()) {
    if (/token|secret|key|auth|signature|session|credential/i.test(key)) {
      throw new Error('PUBLIC_DATA_URL_CONTAINS_CREDENTIAL:' + field);
    }
  }
  return url.toString();
}

function freshnessState(observedAt, nowMs, maxAgeMs) {
  const observedMs = Date.parse(observedAt);
  if (!Number.isFinite(observedMs) || observedMs > nowMs + 5 * 60_000) return 'unknown';
  return nowMs - observedMs <= maxAgeMs ? 'fresh' : 'stale';
}

async function sha256(value) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('PUBLIC_DATA_WEB_CRYPTO_UNAVAILABLE');
  const bytes = new TextEncoder().encode(canonicalize(value));
  const digest = await subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function assertRecordSize(value) {
  const bytes = new TextEncoder().encode(canonicalize(value)).byteLength;
  if (bytes > MAX_PUBLIC_RECORD_BYTES) throw new Error('PUBLIC_DATA_RECORD_TOO_LARGE');
  return bytes;
}

export function validatePublicBatch(rows, {
  maxRows = MAX_PUBLIC_BATCH_ROWS,
  maxBytes = MAX_PUBLIC_BATCH_BYTES,
} = {}) {
  if (!Array.isArray(rows)) throw new Error('PUBLIC_DATA_BATCH_EXPECTED_ARRAY');
  if (!Number.isInteger(maxRows) || maxRows < 1 || maxRows > MAX_PUBLIC_BATCH_ROWS) {
    throw new Error('PUBLIC_DATA_BATCH_LIMIT_INVALID');
  }
  if (!Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_PUBLIC_BATCH_BYTES) {
    throw new Error('PUBLIC_DATA_BATCH_BYTE_LIMIT_INVALID');
  }
  if (rows.length > maxRows) throw new Error('PUBLIC_DATA_BATCH_ROW_LIMIT_EXCEEDED');
  let totalBytes = 0;
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || Object.getPrototypeOf(row) !== Object.prototype) {
      throw new Error('PUBLIC_DATA_BATCH_ROW_INVALID');
    }
    assertSafeTree(row);
    totalBytes += assertRecordSize(row);
  }
  if (totalBytes > maxBytes) throw new Error('PUBLIC_DATA_BATCH_BYTE_LIMIT_EXCEEDED');
  return { rowCount: rows.length, byteCount: totalBytes };
}

export async function mapPublicSourceRegistryRow(row, { nowMs = Date.now() } = {}) {
  assertSafeTree(row);
  const metadata = jsonObject(row.metadata ?? {}, 'PUBLIC_SOURCE_METADATA');
  const mapped = {
    source_key: requiredText(row.source_key, 'source_key', 120),
    source_id: requiredText(row.id, 'id', 80),
    display_name: requiredText(row.display_name, 'display_name', 240),
    source_type: requiredText(row.source_type, 'source_type', 80),
    endpoint_host: requiredText(row.endpoint_host, 'endpoint_host', 253),
    attribution_url: safeHttpsUrl(row.attribution_url, 'attribution_url'),
    enabled: row.enabled === true ? 1 : row.enabled === false ? 0 : (() => { throw new Error('PUBLIC_DATA_INVALID_FIELD:enabled'); })(),
    coverage_note: requiredText(row.coverage_note, 'coverage_note', 2000),
    last_checked_at: nullableTimestamp(row.last_checked_at, 'last_checked_at'),
    last_success_at: nullableTimestamp(row.last_success_at, 'last_success_at'),
    last_error_at: nullableTimestamp(row.last_error_at, 'last_error_at'),
    last_error_code: nullableText(row.last_error_code, 120),
    metadata_json: canonicalize(metadata),
    created_at: requiredTimestamp(row.created_at, 'created_at'),
    updated_at: requiredTimestamp(row.updated_at, 'updated_at'),
  };
  mapped.freshness_state = mapped.last_success_at
    ? freshnessState(mapped.last_success_at, nowMs, 7 * 24 * 60 * 60_000)
    : 'unknown';
  mapped.provenance_sha256 = await sha256({ ...mapped });
  assertRecordSize(mapped);
  return mapped;
}

export async function mapPublicNewsItem(row, sourceKey, { nowMs = Date.now() } = {}) {
  assertSafeTree(row);
  const metadata = jsonObject(row.metadata ?? {}, 'PUBLIC_NEWS_METADATA');
  const mapped = {
    id: requiredText(row.id, 'id', 100),
    source_id: requiredText(row.source_id, 'source_id', 80),
    source_key: requiredText(sourceKey, 'source_key', 120),
    external_id: requiredText(row.external_id, 'external_id', 512),
    category: requiredText(row.category, 'category', 120),
    title: requiredText(row.title, 'title', 1000),
    summary: nullableText(row.summary, 12_000),
    canonical_url: safeHttpsUrl(row.canonical_url, 'canonical_url'),
    source_domain: requiredText(row.source_domain, 'source_domain', 253),
    language_code: nullableText(row.language_code, 24),
    source_country: nullableText(row.source_country, 8),
    published_at: nullableTimestamp(row.published_at, 'published_at'),
    observed_at: requiredTimestamp(row.observed_at, 'observed_at'),
    fetched_at: requiredTimestamp(row.fetched_at, 'fetched_at'),
    content_hash: nullableText(row.content_hash, 256),
    evidence_class: requiredText(row.evidence_class, 'evidence_class', 120),
    metadata_json: canonicalize(metadata),
  };
  mapped.freshness_state = freshnessState(mapped.observed_at, nowMs, 7 * 24 * 60 * 60_000);
  mapped.provenance_sha256 = await sha256({ ...mapped });
  assertRecordSize(mapped);
  return mapped;
}

export async function mapPublicHazardEvent(row, sourceKey, { nowMs = Date.now() } = {}) {
  assertSafeTree(row);
  const properties = jsonObject(row.properties ?? {}, 'PUBLIC_HAZARD_PROPERTIES');
  const magnitude = row.magnitude === null || row.magnitude === undefined ? null : Number(row.magnitude);
  const latitude = row.latitude === null || row.latitude === undefined ? null : Number(row.latitude);
  const longitude = row.longitude === null || row.longitude === undefined ? null : Number(row.longitude);
  if (magnitude !== null && !Number.isFinite(magnitude)) throw new Error('PUBLIC_DATA_INVALID_FIELD:magnitude');
  if (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) throw new Error('PUBLIC_DATA_INVALID_FIELD:latitude');
  if (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) throw new Error('PUBLIC_DATA_INVALID_FIELD:longitude');
  const mapped = {
    id: requiredText(row.id, 'id', 100),
    source_id: requiredText(row.source_id, 'source_id', 80),
    source_key: requiredText(sourceKey, 'source_key', 120),
    external_id: requiredText(row.external_id, 'external_id', 512),
    hazard_type: requiredText(row.hazard_type, 'hazard_type', 120),
    title: requiredText(row.title, 'title', 1000),
    description: nullableText(row.description, 16_000),
    severity_label: nullableText(row.severity_label, 120),
    magnitude,
    latitude,
    longitude,
    location_label: nullableText(row.location_label, 1000),
    occurred_at: nullableTimestamp(row.occurred_at, 'occurred_at'),
    observed_at: requiredTimestamp(row.observed_at, 'observed_at'),
    source_url: safeHttpsUrl(row.source_url, 'source_url'),
    status: requiredText(row.status, 'status', 80),
    properties_json: canonicalize(properties),
  };
  mapped.freshness_state = freshnessState(mapped.observed_at, nowMs, 30 * 24 * 60 * 60_000);
  mapped.provenance_sha256 = await sha256({ ...mapped });
  assertRecordSize(mapped);
  return mapped;
}

export async function mapPublicCisaKevItem(row, sourceKey, { nowMs = Date.now() } = {}) {
  assertSafeTree(row);
  if (!Array.isArray(row.cwes)) throw new Error('PUBLIC_DATA_INVALID_FIELD:cwes');
  assertSafeTree(row.cwes);
  const cveId = requiredText(row.cve_id, 'cve_id', 32);
  if (!/^CVE-[0-9]{4}-[0-9]{4,}$/.test(cveId)) {
    throw new Error('PUBLIC_DATA_INVALID_FIELD:cve_id');
  }
  const mapped = {
    cve_id: cveId,
    source_key: requiredText(sourceKey, 'source_key', 120),
    vendor_project: requiredText(row.vendor_project, 'vendor_project', 512),
    product: requiredText(row.product, 'product', 512),
    vulnerability_name: requiredText(row.vulnerability_name, 'vulnerability_name', 1000),
    date_added: requiredText(String(row.date_added ?? ''), 'date_added', 32),
    short_description: requiredText(row.short_description, 'short_description', 12_000),
    required_action: requiredText(row.required_action, 'required_action', 6000),
    due_date: requiredText(String(row.due_date ?? ''), 'due_date', 32),
    known_ransomware_campaign_use: nullableText(row.known_ransomware_campaign_use, 120),
    forensic_triage: nullableText(row.forensic_triage, 12_000),
    cwes_json: JSON.stringify(row.cwes),
    catalog_version: requiredText(row.catalog_version, 'catalog_version', 120),
    catalog_date_released: requiredTimestamp(row.catalog_date_released, 'catalog_date_released'),
    source_url: safeHttpsUrl(row.source_url, 'source_url'),
    observed_at: requiredTimestamp(row.observed_at, 'observed_at'),
    updated_at: requiredTimestamp(row.updated_at, 'updated_at'),
  };
  mapped.freshness_state = freshnessState(mapped.observed_at, nowMs, 30 * 24 * 60 * 60_000);
  mapped.provenance_sha256 = await sha256({ ...mapped });
  assertRecordSize(mapped);
  return mapped;
}
