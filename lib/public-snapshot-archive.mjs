import { validateLocalDataFile } from "./local-data-lab.mjs";

export const PUBLIC_SNAPSHOT_ARCHIVE_DB = "foresight-public-snapshot-archive";
export const PUBLIC_SNAPSHOT_ARCHIVE_VERSION = 1;
export const PUBLIC_SNAPSHOT_STORE = "snapshots";
export const MAX_PUBLIC_SNAPSHOTS = 3;
export const MAX_PUBLIC_SNAPSHOT_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_PUBLIC_SNAPSHOT_TOTAL_BYTES = 24 * 1024 * 1024;
export const MAX_PUBLIC_SNAPSHOT_COMPARE_ROWS = 25_000;
export const MAX_PUBLIC_SNAPSHOT_LABEL_LENGTH = 80;
export const MAX_PUBLIC_SNAPSHOT_SAMPLE_ROWS = 10;

const ALLOWED_FORMATS = new Set(["csv", "json", "parquet"]);

function normalizeAsOf(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return null;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed).toISOString();
}

export function validatePublicSnapshotInput(file, metadata = {}) {
  const validation = validateLocalDataFile(file);
  if (!validation.ok) return validation;
  if (validation.size > MAX_PUBLIC_SNAPSHOT_FILE_BYTES) {
    return { ok: false, code: "snapshot_file_too_large", maxBytes: MAX_PUBLIC_SNAPSHOT_FILE_BYTES };
  }
  if (!ALLOWED_FORMATS.has(validation.format)) {
    return { ok: false, code: "unsupported_format" };
  }

  const label = typeof metadata.label === "string" ? metadata.label.trim() : "";
  if (!label || label.length > MAX_PUBLIC_SNAPSHOT_LABEL_LENGTH) {
    return { ok: false, code: "snapshot_label_invalid" };
  }

  const sourceAsOf = normalizeAsOf(metadata.sourceAsOf);
  if (metadata.sourceAsOf && !sourceAsOf) {
    return { ok: false, code: "snapshot_as_of_invalid" };
  }

  return {
    ok: true,
    format: validation.format,
    size: validation.size,
    label,
    sourceAsOf,
  };
}

export function getSnapshotArchiveBudget(records) {
  const safeRecords = Array.isArray(records) ? records : [];
  const totalBytes = safeRecords.reduce((total, record) => {
    const size = Number(record?.sizeBytes);
    return total + (Number.isSafeInteger(size) && size > 0 ? size : 0);
  }, 0);
  return {
    count: safeRecords.length,
    totalBytes,
    remainingCount: Math.max(0, MAX_PUBLIC_SNAPSHOTS - safeRecords.length),
    remainingBytes: Math.max(0, MAX_PUBLIC_SNAPSHOT_TOTAL_BYTES - totalBytes),
  };
}

export function validateSnapshotArchiveCapacity(records, nextSizeBytes) {
  const budget = getSnapshotArchiveBudget(records);
  if (!Number.isSafeInteger(nextSizeBytes) || nextSizeBytes < 1) {
    return { ok: false, code: "snapshot_size_invalid", budget };
  }
  if (budget.count >= MAX_PUBLIC_SNAPSHOTS) {
    return { ok: false, code: "snapshot_archive_count_limit", budget };
  }
  if (budget.totalBytes + nextSizeBytes > MAX_PUBLIC_SNAPSHOT_TOTAL_BYTES) {
    return { ok: false, code: "snapshot_archive_storage_limit", budget };
  }
  if (nextSizeBytes > MAX_PUBLIC_SNAPSHOT_FILE_BYTES) {
    return { ok: false, code: "snapshot_file_too_large", budget };
  }
  return { ok: true, budget };
}

export function stableSerializeSnapshotRow(row) {
  function normalize(value) {
    if (typeof value === "bigint") return { __type: "bigint", value: value.toString() };
    if (value instanceof Date) return { __type: "date", value: value.toISOString() };
    if (value instanceof Uint8Array) return { __type: "bytes", value: Array.from(value) };
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === "object") {
      const result = {};
      for (const key of Object.keys(value).sort()) result[key] = normalize(value[key]);
      return result;
    }
    if (typeof value === "number" && !Number.isFinite(value)) return String(value);
    return value;
  }
  return JSON.stringify(normalize(row));
}

/**
 * @typedef {Record<string, unknown>} PublicSnapshotRow
 * @typedef {{
 *   olderRows: PublicSnapshotRow[],
 *   newerRows: PublicSnapshotRow[],
 *   olderColumns?: string[],
 *   newerColumns?: string[],
 * }} ComparePublicSnapshotRowsInput
 * @typedef {{
 *   olderRowCount: number,
 *   newerRowCount: number,
 *   unchangedRows: number,
 *   addedRows: number,
 *   removedRows: number,
 *   addedColumns: string[],
 *   removedColumns: string[],
 *   addedSample: PublicSnapshotRow[],
 *   removedSample: PublicSnapshotRow[],
 * }} PublicSnapshotComparison
 */

/**
 * @param {ComparePublicSnapshotRowsInput} input
 * @returns {PublicSnapshotComparison}
 */
export function comparePublicSnapshotRows({ olderRows, newerRows, olderColumns = [], newerColumns = [] }) {
  if (!Array.isArray(olderRows) || !Array.isArray(newerRows)) {
    throw new TypeError("Snapshot rows must be arrays.");
  }
  if (olderRows.length > MAX_PUBLIC_SNAPSHOT_COMPARE_ROWS || newerRows.length > MAX_PUBLIC_SNAPSHOT_COMPARE_ROWS) {
    throw new RangeError("SNAPSHOT_COMPARE_ROW_LIMIT");
  }

  const remaining = new Map();
  const firstRows = new Map();
  for (const row of olderRows) {
    const serialized = stableSerializeSnapshotRow(row);
    remaining.set(serialized, (remaining.get(serialized) ?? 0) + 1);
    if (!firstRows.has(serialized)) firstRows.set(serialized, row);
  }

  let unchangedRows = 0;
  let addedRows = 0;
  const addedSample = [];
  for (const row of newerRows) {
    const serialized = stableSerializeSnapshotRow(row);
    const count = remaining.get(serialized) ?? 0;
    if (count > 0) {
      unchangedRows += 1;
      if (count === 1) remaining.delete(serialized);
      else remaining.set(serialized, count - 1);
    } else {
      addedRows += 1;
      if (addedSample.length < MAX_PUBLIC_SNAPSHOT_SAMPLE_ROWS) addedSample.push(row);
    }
  }

  let removedRows = 0;
  const removedSample = [];
  for (const [serialized, count] of remaining) {
    removedRows += count;
    if (removedSample.length < MAX_PUBLIC_SNAPSHOT_SAMPLE_ROWS) {
      const take = Math.min(count, MAX_PUBLIC_SNAPSHOT_SAMPLE_ROWS - removedSample.length);
      for (let i = 0; i < take; i += 1) removedSample.push(firstRows.get(serialized));
    }
  }

  const olderSet = new Set(olderColumns.map(String));
  const newerSet = new Set(newerColumns.map(String));
  const addedColumns = [...newerSet].filter(name => !olderSet.has(name)).sort();
  const removedColumns = [...olderSet].filter(name => !newerSet.has(name)).sort();

  return {
    olderRowCount: olderRows.length,
    newerRowCount: newerRows.length,
    unchangedRows,
    addedRows,
    removedRows,
    addedColumns,
    removedColumns,
    addedSample,
    removedSample,
  };
}

export function buildPublicSnapshotComparisonMarkdown({ older, newer, comparison }) {
  const safe = value => String(value ?? "").replace(/[\r\n]+/g, " ").slice(0, 240);
  return [
    "# Foresight Paths — Local public-data snapshot comparison",
    "",
    "> Generated in the browser from two Pioneer-selected public-data files. It is not reconstructed from historical Mainnet D1 rows.",
    "> SHA-256 identifies each saved file. Optional source as-of dates are user-declared and are not independently verified.",
    "",
    "## Older snapshot",
    "- Label: " + safe(older?.label),
    "- File: " + safe(older?.fileName),
    "- Captured locally: " + safe(older?.capturedAt),
    "- Declared source as-of: " + (safe(older?.sourceAsOf) || "Not supplied"),
    "- SHA-256: " + safe(older?.sha256),
    "",
    "## Newer snapshot",
    "- Label: " + safe(newer?.label),
    "- File: " + safe(newer?.fileName),
    "- Captured locally: " + safe(newer?.capturedAt),
    "- Declared source as-of: " + (safe(newer?.sourceAsOf) || "Not supplied"),
    "- SHA-256: " + safe(newer?.sha256),
    "",
    "## Record comparison",
    "- Older rows: " + comparison.olderRowCount,
    "- Newer rows: " + comparison.newerRowCount,
    "- Unchanged rows: " + comparison.unchangedRows,
    "- Added rows: " + comparison.addedRows,
    "- Removed rows: " + comparison.removedRows,
    "- Added columns: " + (comparison.addedColumns.join(", ") || "None"),
    "- Removed columns: " + (comparison.removedColumns.join(", ") || "None"),
    "",
    "## Comparison limits",
    "- Maximum rows per snapshot comparison: " + MAX_PUBLIC_SNAPSHOT_COMPARE_ROWS,
    "- Rows are matched by normalized full-row content, not by a guaranteed business key.",
    "- Duplicate rows are counted as a multiset. A changed row appears as one removal and one addition.",
    "- Sample row contents are omitted from this portable report.",
    "",
  ].join("\n");
}

function metadataOnly(record) {
  return {
    id: record.id,
    label: record.label,
    fileName: record.fileName,
    format: record.format,
    sizeBytes: record.sizeBytes,
    capturedAt: record.capturedAt,
    sourceAsOf: record.sourceAsOf ?? null,
    sha256: record.sha256,
    rowCount: Number.isSafeInteger(record.rowCount) ? record.rowCount : null,
    columns: Array.isArray(record.columns) ? record.columns.slice(0, 50) : [],
  };
}

function openArchive(indexedDBImpl = globalThis.indexedDB) {
  if (!indexedDBImpl || typeof indexedDBImpl.open !== "function") {
    return Promise.reject(new Error("SNAPSHOT_INDEXEDDB_UNAVAILABLE"));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDBImpl.open(PUBLIC_SNAPSHOT_ARCHIVE_DB, PUBLIC_SNAPSHOT_ARCHIVE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(PUBLIC_SNAPSHOT_STORE)) {
        database.createObjectStore(PUBLIC_SNAPSHOT_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("SNAPSHOT_ARCHIVE_OPEN_FAILED"));
    request.onblocked = () => reject(new Error("SNAPSHOT_ARCHIVE_BLOCKED"));
  });
}

function waitForTransaction(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("SNAPSHOT_ARCHIVE_TRANSACTION_FAILED"));
    transaction.onabort = () => reject(transaction.error ?? new Error("SNAPSHOT_ARCHIVE_TRANSACTION_ABORTED"));
  });
}

export async function listPublicSnapshots(indexedDBImpl = globalThis.indexedDB) {
  const database = await openArchive(indexedDBImpl);
  try {
    const transaction = database.transaction(PUBLIC_SNAPSHOT_STORE, "readonly");
    const done = waitForTransaction(transaction);
    const request = transaction.objectStore(PUBLIC_SNAPSHOT_STORE).getAll();
    const records = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result ?? []);
      request.onerror = () => reject(request.error ?? new Error("SNAPSHOT_ARCHIVE_READ_FAILED"));
    });
    await done;
    return records.map(metadataOnly).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  } finally {
    database.close();
  }
}

export async function getPublicSnapshot(id, indexedDBImpl = globalThis.indexedDB) {
  const database = await openArchive(indexedDBImpl);
  try {
    const transaction = database.transaction(PUBLIC_SNAPSHOT_STORE, "readonly");
    const done = waitForTransaction(transaction);
    const request = transaction.objectStore(PUBLIC_SNAPSHOT_STORE).get(id);
    const record = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error ?? new Error("SNAPSHOT_ARCHIVE_READ_FAILED"));
    });
    await done;
    return record;
  } finally {
    database.close();
  }
}

export async function savePublicSnapshot(file, metadata, {
  indexedDBImpl = globalThis.indexedDB,
  cryptoImpl = globalThis.crypto,
  now = () => new Date(),
} = {}) {
  const validation = validatePublicSnapshotInput(file, metadata);
  if (!validation.ok) throw new Error(validation.code);
  if (!cryptoImpl?.subtle?.digest || !cryptoImpl?.getRandomValues) {
    throw new Error("SNAPSHOT_CRYPTO_UNAVAILABLE");
  }

  const buffer = await file.arrayBuffer();
  const digest = await cryptoImpl.subtle.digest("SHA-256", buffer);
  const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const idBytes = cryptoImpl.getRandomValues(new Uint8Array(16));
  const id = Array.from(idBytes, byte => byte.toString(16).padStart(2, "0")).join("");
  const capturedAt = now().toISOString();
  const record = {
    id,
    label: validation.label,
    fileName: file.name,
    format: validation.format,
    sizeBytes: validation.size,
    capturedAt,
    sourceAsOf: validation.sourceAsOf,
    sha256,
    rowCount: Number.isSafeInteger(metadata.rowCount) && metadata.rowCount >= 0 ? metadata.rowCount : null,
    columns: Array.isArray(metadata.columns)
      ? [...new Set(metadata.columns.map(value => String(value).slice(0, 120)))].slice(0, 50)
      : [],
    blob: file.slice(0, file.size, file.type || "application/octet-stream"),
  };

  const database = await openArchive(indexedDBImpl);
  try {
    const transaction = database.transaction(PUBLIC_SNAPSHOT_STORE, "readwrite");
    const store = transaction.objectStore(PUBLIC_SNAPSHOT_STORE);
    const existingRequest = store.getAll();
    let capacityError = null;
    existingRequest.onsuccess = () => {
      const capacity = validateSnapshotArchiveCapacity(existingRequest.result ?? [], record.sizeBytes);
      if (!capacity.ok) {
        capacityError = new Error(capacity.code);
        transaction.abort();
        return;
      }
      store.add(record);
    };
    existingRequest.onerror = () => {
      capacityError = existingRequest.error ?? new Error("SNAPSHOT_ARCHIVE_READ_FAILED");
      transaction.abort();
    };
    try {
      await waitForTransaction(transaction);
    } catch (error) {
      throw capacityError ?? error;
    }
    return metadataOnly(record);
  } finally {
    database.close();
  }
}

export async function deletePublicSnapshot(id, indexedDBImpl = globalThis.indexedDB) {
  const database = await openArchive(indexedDBImpl);
  try {
    const transaction = database.transaction(PUBLIC_SNAPSHOT_STORE, "readwrite");
    const done = waitForTransaction(transaction);
    transaction.objectStore(PUBLIC_SNAPSHOT_STORE).delete(id);
    await done;
  } finally {
    database.close();
  }
}

export async function clearPublicSnapshots(indexedDBImpl = globalThis.indexedDB) {
  const database = await openArchive(indexedDBImpl);
  try {
    const transaction = database.transaction(PUBLIC_SNAPSHOT_STORE, "readwrite");
    const done = waitForTransaction(transaction);
    transaction.objectStore(PUBLIC_SNAPSHOT_STORE).clear();
    await done;
  } finally {
    database.close();
  }
}
