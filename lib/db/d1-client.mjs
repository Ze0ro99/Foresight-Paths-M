import { createHash } from 'node:crypto';

const MAX_BATCH_STATEMENTS = 50;
const MAX_ROWS_PER_WRITE = 100;
const SAFE_INTEGER_MAX = Number.MAX_SAFE_INTEGER;

const SOURCE_HOSTS = Object.freeze({
  'gdelt-doc': ['api.gdeltproject.org'],
  'bbc-news-rss': ['feeds.bbci.co.uk', 'www.bbc.co.uk'],
  'who-disease-outbreak-news': ['www.who.int'],
  'nasa-cneos-fireballs': ['cneos.jpl.nasa.gov'],
  'cisa-kev': ['www.cisa.gov'],
  'gdacs': ['www.gdacs.org'],
  'pi-horizon-mainnet': ['api.mainnet.minepi.com', 'api.minepi.com'],
});

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function cleanText(value, maxLength, { required = true, minLength = 1 } = {}) {
  if (typeof value !== 'string') return required ? null : '';
  const normalized = value.trim();
  if ((required && normalized.length < minLength) || normalized.length > maxLength) return null;
  return normalized;
}

function safeTimestamp(value) {
  if (typeof value !== 'string' || value.length > 40 || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}

function safeCanonicalUrl(value) {
  const raw = cleanText(value, 2048);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function safeHttpsUrl(value, sourceKey) {
  const raw = cleanText(value, 2048);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const allowedHosts = SOURCE_HOSTS[sourceKey];
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      url.hash ||
      !allowedHosts ||
      !allowedHosts.some((host) => url.hostname === host || url.hostname.endsWith('.' + host))
    ) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function safeIdentifier(value, maxLength = 200) {
  const normalized = cleanText(value, maxLength);
  return normalized && /^[A-Za-z0-9][A-Za-z0-9:._/-]*$/.test(normalized) ? normalized : null;
}

function safeStroops(value) {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value >= 0 && value <= SAFE_INTEGER_MAX ? value : null;
  }
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 && number <= SAFE_INTEGER_MAX ? number : null;
}

export function normalizeNewsItem(input, now = new Date().toISOString()) {
  if (!isRecord(input)) return null;
  const sourceKey = cleanText(input.sourceKey ?? input.source_key, 100);
  const externalId = safeIdentifier(input.externalId ?? input.external_id);
  const url = safeCanonicalUrl(input.url ?? input.canonicalUrl ?? input.canonical_url);
  const title = cleanText(input.title, 512);
  const category = cleanText(input.category, 80);
  const publishedAt = safeTimestamp(input.publishedAt ?? input.published_at);
  const observedAt = safeTimestamp(input.observedAt ?? input.observed_at ?? now);
  const sourceUrl = safeHttpsUrl(input.sourceUrl ?? input.source_url, sourceKey);
  if (!sourceKey || !externalId || !url || !title || !category || !publishedAt || !observedAt || !sourceUrl) return null;
  const summary = cleanText(input.summary, 4000, { required: false });
  const languageCode = cleanText(input.languageCode ?? input.language_code, 12, { required: false });
  const sourceCountry = cleanText(input.sourceCountry ?? input.source_country, 3, { required: false });
  return {
    itemId: 'news:' + externalId,
    externalId,
    url,
    sourceKey,
    sourceUrl,
    category,
    title,
    summary: summary || null,
    languageCode: languageCode || null,
    sourceCountry: sourceCountry || null,
    publishedAt,
    observedAt,
  };
}

export function normalizeKevItem(input, now = new Date().toISOString()) {
  if (!isRecord(input)) return null;
  const cveId = cleanText(input.cveId ?? input.cve_id, 24);
  const sourceKey = 'cisa-kev';
  const sourceUrl = safeHttpsUrl(input.sourceUrl ?? input.source_url ?? 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog', sourceKey);
  const vendorProject = cleanText(input.vendorProject ?? input.vendor_project, 256);
  const product = cleanText(input.product, 256);
  const vulnerabilityName = cleanText(input.vulnerabilityName ?? input.vulnerability_name, 512);
  const dateAdded = safeTimestamp(input.dateAdded ?? input.date_added);
  const description = cleanText(input.shortDescription ?? input.short_description, 4000);
  const requiredAction = cleanText(input.requiredAction ?? input.required_action, 2000);
  const dueDate = input.dueDate == null && input.due_date == null ? null : safeTimestamp(input.dueDate ?? input.due_date);
  const observedAt = safeTimestamp(input.observedAt ?? input.observed_at ?? now);
  const knownRansomware = input.knownRansomwareCampaignUse ?? input.known_ransomware_campaign_use;
  const ransomwareFlag = knownRansomware === true || knownRansomware === 'Known' || knownRansomware === 1 ? 1
    : knownRansomware === false || knownRansomware === 'Unknown' || knownRansomware === 0 ? 0 : null;
  if (!cveId || !/^CVE-[0-9]{4}-[0-9]{4,}$/.test(cveId) || !sourceUrl || !vendorProject || !product ||
      !vulnerabilityName || !dateAdded || !description || !requiredAction || dueDate === null && (input.dueDate != null || input.due_date != null) ||
      !observedAt || ransomwareFlag === null) return null;
  const cwes = Array.isArray(input.cwes)
    ? input.cwes.filter((v) => typeof v === 'string' && /^CWE-[0-9]+$/.test(v)).slice(0, 50).join(',')
    : cleanText(input.cwes, 1000, { required: false }) || null;
  return {
    cveId, vendorProject, product, vulnerabilityName, dateAdded,
    shortDescription: description, requiredAction, dueDate,
    knownRansomwareCampaignUse: ransomwareFlag, cwes,
    catalogVersion: cleanText(input.catalogVersion ?? input.catalog_version, 80, { required: false }) || null,
    catalogDateReleased: input.catalogDateReleased ?? input.catalog_date_released
      ? safeTimestamp(input.catalogDateReleased ?? input.catalog_date_released) : null,
    sourceUrl, observedAt,
  };
}

export function normalizeHazardEvent(input, verification, now = new Date().toISOString()) {
  if (!isRecord(input)) return null;
  const sourceKey = cleanText(input.sourceKey ?? input.source_key, 100);
  const externalId = safeIdentifier(input.externalId ?? input.external_id);
  const sourceUrl = safeHttpsUrl(input.sourceUrl ?? input.source_url, sourceKey);
  const eventType = cleanText(input.eventType ?? input.event_type, 80);
  const title = cleanText(input.title, 512);
  const severity = cleanText(input.severity, 16);
  const status = cleanText(input.status, 16);
  const observedAt = safeTimestamp(input.observedAt ?? input.observed_at ?? now);
  const allowedSeverities = new Set(['unknown', 'low', 'moderate', 'high', 'critical']);
  const allowedStatuses = new Set(['active', 'ongoing', 'closed', 'cancelled', 'unknown']);
  const latitude = input.latitude == null ? null : Number(input.latitude);
  const longitude = input.longitude == null ? null : Number(input.longitude);
  const verificationReference = cleanText(verification?.reference ?? verification?.verificationReference, 512);
  const evidenceSha256 = cleanText(verification?.evidenceSha256 ?? verification?.evidence_sha256, 64);
  const verifiedAt = safeTimestamp(verification?.verifiedAt ?? verification?.verified_at);
  const verifiedSourceUrl = safeHttpsUrl(verification?.sourceUrl, sourceKey);
  if (!sourceKey || !externalId || !sourceUrl || !eventType || !title || !observedAt ||
      !allowedSeverities.has(severity) || !allowedStatuses.has(status) ||
      verification?.provider !== sourceKey || verification?.confirmed !== true ||
      verification?.externalId !== externalId || verifiedSourceUrl !== sourceUrl ||
      !verificationReference || !/^[0-9a-f]{64}$/.test(evidenceSha256 || '') || !verifiedAt ||
      (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) ||
      (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) ||
      ((latitude === null) !== (longitude === null))) return null;
  return {
    eventId: 'hazard:' + sourceKey + ':' + externalId,
    externalId, sourceKey, sourceUrl, eventType, title, severity, status,
    countryCode: cleanText(input.countryCode ?? input.country_code, 3, { required: false }) || null,
    latitude, longitude,
    startedAt: input.startedAt ?? input.started_at ? safeTimestamp(input.startedAt ?? input.started_at) : null,
    endedAt: input.endedAt ?? input.ended_at ? safeTimestamp(input.endedAt ?? input.ended_at) : null,
    observedAt, verified: 1,
    verificationProvider: sourceKey, verificationReference, evidenceSha256, verifiedAt,
  };
}

export function normalizeVerifiedChainRecord(input, verification) {
  if (!isRecord(input) || !isRecord(verification)) return null;
  const txid = cleanText(input.txid, 160);
  const operationId = safeIdentifier(input.operationId ?? input.operation_id, 160);
  const ledgerSeq = Number(input.ledgerSeq ?? input.ledger_seq);
  const createdAt = safeTimestamp(input.createdAt ?? input.created_at);
  const sourceAccount = cleanText(input.sourceAccount ?? input.source_account, 128);
  const destinationAccount = cleanText(input.destinationAccount ?? input.destination_account, 128);
  const amountStroops = safeStroops(input.amountStroops ?? input.amount_stroops);
  const feeStroops = safeStroops(input.feeStroops ?? input.fee_stroops);
  const verificationReference = cleanText(verification.reference ?? verification.verificationReference, 512);
  const evidenceSha256 = cleanText(verification.evidenceSha256 ?? verification.evidence_sha256, 64);
  const verifiedAt = safeTimestamp(verification.verifiedAt ?? verification.verified_at);
  if (
    !txid || !/^[0-9A-Fa-f]{32,160}$/.test(txid) || !operationId ||
    !Number.isSafeInteger(ledgerSeq) || ledgerSeq <= 0 || !createdAt ||
    !sourceAccount || !destinationAccount || amountStroops === null || feeStroops === null ||
    verification.provider !== 'pi_horizon_mainnet' ||
    verification.network !== 'Pi Network' ||
    verification.confirmed !== true ||
    verification.transactionSuccessful !== true ||
    verification.txid !== txid ||
    Number(verification.ledgerSeq) !== ledgerSeq ||
    !verificationReference || !/^[0-9a-f]{64}$/.test(evidenceSha256 || '') || !verifiedAt
  ) return null;
  return {
    txid, operationId, ledgerSeq, sourceAccount, destinationAccount,
    amountStroops, feeStroops, verified: 1, createdAt,
    verificationReference, evidenceSha256, verifiedAt,
  };
}

function sourceStatement(sourceKey, sourceUrl, now) {
  return {
    sql: 'INSERT INTO source_registry (source_key, source_url, enabled, refresh_interval_seconds, updated_at) VALUES (?, ?, 1, 900, ?) ON CONFLICT(source_key) DO UPDATE SET source_url=excluded.source_url, enabled=1, updated_at=excluded.updated_at',
    values: [sourceKey, sourceUrl, now],
  };
}

function makeStatement(db, item) {
  return db.prepare(item.sql).bind(...item.values);
}

async function writeBatches(db, statements, batchSize = MAX_BATCH_STATEMENTS) {
  const boundedBatchSize = Number.isInteger(batchSize) ? Math.max(1, Math.min(batchSize, MAX_BATCH_STATEMENTS)) : MAX_BATCH_STATEMENTS;
  const results = [];
  for (let offset = 0; offset < statements.length; offset += boundedBatchSize) {
    const slice = statements.slice(offset, offset + boundedBatchSize);
    results.push(await db.batch(slice.map((item) => makeStatement(db, item))));
  }
  return results;
}

export function createD1Client(db, { verifyHazardEvent, verifyChainRecord } = {}) {
  if (!db || typeof db.prepare !== 'function' || typeof db.batch !== 'function') {
    throw new TypeError('A Cloudflare D1 binding with prepare() and batch() is required.');
  }

  return Object.freeze({
    async listVerifiedHazards(limit = 50) {
      const boundedLimit = Number.isInteger(limit) ? Math.max(1, Math.min(limit, 100)) : 50;
      const result = await db.prepare(
        'SELECT h.event_id, h.external_id, h.source_key, h.event_type, h.title, h.severity, h.status, h.country_code, h.latitude, h.longitude, h.source_url, h.started_at, h.ended_at, h.observed_at, v.provider, v.verification_reference, v.evidence_sha256, v.verified_at FROM hazard_events h INNER JOIN hazard_event_verifications v ON v.event_id=h.event_id WHERE h.verified=1 ORDER BY h.observed_at DESC LIMIT ?',
      ).bind(boundedLimit).all();
      return Array.isArray(result?.results) ? result.results : [];
    },

    async listVerifiedChainRecords(limit = 50) {
      const boundedLimit = Number.isInteger(limit) ? Math.max(1, Math.min(limit, 100)) : 50;
      const result = await db.prepare(
        'SELECT t.txid, t.operation_id, t.ledger_seq, t.source_account, t.destination_account, t.amount_stroops, t.fee_stroops, t.created_at, v.provider, v.network, v.verification_reference, v.evidence_sha256, v.verified_at FROM pi_verified_chain_records t INNER JOIN pi_chain_record_verifications v ON v.txid=t.txid WHERE t.verified=1 ORDER BY t.ledger_seq DESC LIMIT ?',
      ).bind(boundedLimit).all();
      return Array.isArray(result?.results) ? result.results : [];
    },

    async listNews(limit = 50) {
      const boundedLimit = Number.isInteger(limit) ? Math.max(1, Math.min(limit, 100)) : 50;
      const result = await db.prepare(
        'SELECT item_id, external_id, url, source_key, category, title, summary, language_code, source_country, published_at, observed_at FROM news_items ORDER BY observed_at DESC LIMIT ?',
      ).bind(boundedLimit).all();
      return Array.isArray(result?.results) ? result.results : [];
    },

    async upsertNewsItems(inputs, now = new Date().toISOString()) {
      if (!Array.isArray(inputs)) throw new TypeError('News items must be an array.');
      const rows = inputs.slice(0, MAX_ROWS_PER_WRITE).map((item) => normalizeNewsItem(item, now)).filter(Boolean);
      const statements = [];
      for (const row of rows) {
        statements.push(sourceStatement(row.sourceKey, row.sourceUrl, now));
        statements.push({
          sql: 'INSERT INTO news_items (item_id, external_id, url, source_key, category, title, summary, language_code, source_country, published_at, observed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
          values: [row.itemId, row.externalId, row.url, row.sourceKey, row.category, row.title, row.summary, row.languageCode, row.sourceCountry, row.publishedAt, row.observedAt],
        });
      }
      await writeBatches(db, statements);
      return { accepted: rows.length, rejected: Math.min(inputs.length, MAX_ROWS_PER_WRITE) - rows.length, truncated: inputs.length > MAX_ROWS_PER_WRITE };
    },

    async upsertKevItems(inputs, now = new Date().toISOString()) {
      if (!Array.isArray(inputs)) throw new TypeError('CISA KEV items must be an array.');
      const rows = inputs.slice(0, MAX_ROWS_PER_WRITE).map((item) => normalizeKevItem(item, now)).filter(Boolean);
      const statements = [];
      if (rows.length) statements.push(sourceStatement('cisa-kev', 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog', now));
      for (const row of rows) {
        statements.push({
          sql: 'INSERT INTO cisa_kev_items (cve_id, vendor_project, product, vulnerability_name, date_added, short_description, required_action, due_date, known_ransomware_campaign_use, cwes, catalog_version, catalog_date_released, source_url, observed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(cve_id) DO UPDATE SET vendor_project=excluded.vendor_project, product=excluded.product, vulnerability_name=excluded.vulnerability_name, date_added=excluded.date_added, short_description=excluded.short_description, required_action=excluded.required_action, due_date=excluded.due_date, known_ransomware_campaign_use=excluded.known_ransomware_campaign_use, cwes=excluded.cwes, catalog_version=excluded.catalog_version, catalog_date_released=excluded.catalog_date_released, source_url=excluded.source_url, observed_at=excluded.observed_at',
          values: [row.cveId, row.vendorProject, row.product, row.vulnerabilityName, row.dateAdded, row.shortDescription, row.requiredAction, row.dueDate, row.knownRansomwareCampaignUse, row.cwes, row.catalogVersion, row.catalogDateReleased, row.sourceUrl, row.observedAt],
        });
      }
      await writeBatches(db, statements);
      return { accepted: rows.length, rejected: Math.min(inputs.length, MAX_ROWS_PER_WRITE) - rows.length, truncated: inputs.length > MAX_ROWS_PER_WRITE };
    },

    async upsertHazardEvents(inputs, now = new Date().toISOString()) {
      if (!Array.isArray(inputs)) throw new TypeError('Hazard events must be an array.');
      if (typeof verifyHazardEvent !== 'function') throw new Error('A trusted server-side hazard verifier is required.');
      const candidates = inputs.slice(0, MAX_ROWS_PER_WRITE);
      const rows = [];
      for (const item of candidates) {
        const evidence = await verifyHazardEvent(item);
        const row = normalizeHazardEvent(item, evidence, now);
        if (row) rows.push(row);
      }
      const statements = [];
      for (const row of rows) {
        statements.push(sourceStatement(row.sourceKey, row.sourceUrl, now));
        statements.push({
          sql: 'INSERT INTO hazard_events (event_id, external_id, source_key, event_type, title, severity, status, country_code, latitude, longitude, source_url, started_at, ended_at, observed_at, verified) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT DO NOTHING',
          values: [row.eventId, row.externalId, row.sourceKey, row.eventType, row.title, row.severity, row.status, row.countryCode, row.latitude, row.longitude, row.sourceUrl, row.startedAt, row.endedAt, row.observedAt],
        });
        statements.push({
          sql: 'INSERT INTO hazard_event_verifications (event_id, provider, verification_reference, evidence_sha256, verified_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
          values: [row.eventId, row.verificationProvider, row.verificationReference, row.evidenceSha256, row.verifiedAt],
        });
      }
      await writeBatches(db, statements, 48);
      return { accepted: rows.length, rejected: Math.min(inputs.length, MAX_ROWS_PER_WRITE) - rows.length, truncated: inputs.length > MAX_ROWS_PER_WRITE };
    },

    async upsertVerifiedChainRecords(inputs) {
      if (!Array.isArray(inputs)) throw new TypeError('Verified chain records must be an array.');
      if (typeof verifyChainRecord !== 'function') throw new Error('A trusted Mainnet Horizon transaction verifier is required.');
      const candidates = inputs.slice(0, MAX_ROWS_PER_WRITE);
      const rows = [];
      for (const item of candidates) {
        const evidence = await verifyChainRecord(item);
        const row = normalizeVerifiedChainRecord(item, evidence);
        if (row) rows.push(row);
      }
      const statements = [];
      for (const row of rows) {
        statements.push({
          sql: 'INSERT INTO pi_verified_chain_records (txid, operation_id, ledger_seq, source_account, destination_account, amount_stroops, fee_stroops, verified, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?) ON CONFLICT DO NOTHING',
          values: [row.txid, row.operationId, row.ledgerSeq, row.sourceAccount, row.destinationAccount, row.amountStroops, row.feeStroops, row.createdAt],
        });
        statements.push({
          sql: 'INSERT INTO pi_chain_record_verifications (txid, provider, network, verification_reference, ledger_seq, evidence_sha256, verified_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
          values: [row.txid, 'pi_horizon_mainnet', 'Pi Network', row.verificationReference, row.ledgerSeq, row.evidenceSha256, row.verifiedAt],
        });
      }
      await writeBatches(db, statements, 50);
      return { accepted: rows.length, rejected: Math.min(inputs.length, MAX_ROWS_PER_WRITE) - rows.length, truncated: inputs.length > MAX_ROWS_PER_WRITE };
    },

    async saveObsidianNote(piUid, input) {
      const uid = cleanText(piUid, 160);
      if (!uid || !isRecord(input)) return { saved: false, reason: 'invalid_identity_or_note' };
      const noteId = safeIdentifier(input.noteId ?? input.note_id, 160);
      const vaultPath = cleanText(input.vaultPath ?? input.vault_path, 512);
      if (vaultPath && (vaultPath.startsWith('/') || vaultPath.includes(String.fromCharCode(92)) || vaultPath.split('/').some((part) => part === '.' || part === '..'))) {
        return { saved: false, reason: 'invalid_vault_path' };
      }
      const title = cleanText(input.title, 512);
      const bodyText = typeof input.bodyText === 'string' ? input.bodyText : input.body_text;
      const version = Number(input.version);
      if (!noteId || !vaultPath || !title || typeof bodyText !== 'string' ||
          bodyText.length > 250000 || !Number.isSafeInteger(version) || version < 1) {
        return { saved: false, reason: 'invalid_note' };
      }
      const contentSha256 = createHash('sha256').update(bodyText, 'utf8').digest('hex');
      if (input.contentSha256 !== contentSha256 && input.content_sha256 !== contentSha256) {
        return { saved: false, reason: 'content_hash_mismatch' };
      }
      const now = safeTimestamp(input.updatedAt ?? input.updated_at) || new Date().toISOString();
      const result = await db.prepare(
        'INSERT INTO user_obsidian_notes (note_id, pi_uid, vault_path, title, body_text, content_sha256, version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(pi_uid, vault_path) DO UPDATE SET note_id=excluded.note_id, title=excluded.title, body_text=excluded.body_text, content_sha256=excluded.content_sha256, version=excluded.version, updated_at=excluded.updated_at',
      ).bind(noteId, uid, vaultPath, title, bodyText, contentSha256, version, now).run();
      return { saved: result?.success !== false, noteId, contentSha256 };
    },

    async searchObsidianNotes(piUid, query, limit = 20) {
      const uid = cleanText(piUid, 160);
      const text = cleanText(query, 256);
      const boundedLimit = Number.isInteger(limit) ? Math.max(1, Math.min(limit, 50)) : 20;
      if (!uid || !text || /[{}"*:()^]/.test(text)) return [];
      const result = await db.prepare(
        "SELECT note_id, title, snippet(obsidian_vault_fts, 3, '<mark>', '</mark>', '…', 16) AS snippet FROM obsidian_vault_fts WHERE obsidian_vault_fts MATCH ? AND pi_uid = ? ORDER BY rank LIMIT ?",
      ).bind(text, uid, boundedLimit).all();
      return Array.isArray(result?.results) ? result.results : [];
    },
  });
}
