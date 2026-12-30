export const MAX_LOCAL_DATA_FILE_BYTES = 16 * 1024 * 1024;
export const MAX_LOCAL_DATA_ROWS = 500_000;
export const MAX_LOCAL_DATA_PREVIEW_ROWS = 50;

const FILE_FORMATS = new Set(['csv', 'json', 'parquet']);

const PRIVATE_COLUMN_FRAGMENTS = [
  'pioneeruid', 'piuid', 'useruid', 'userid', 'username', 'wallet',
  'payment', 'receipt', 'entitlement', 'balance', 'financial',
  'authorization', 'accesstoken', 'refreshtoken', 'apikey', 'secret',
  'privatekey', 'signingkey', 'password', 'session', 'credential',
  'email', 'phone', 'accountid', 'accountaddress', 'userprofile',
];

const PRIVATE_COLUMN_NAMES = new Set([
  'uid', 'token', 'account', 'customer', 'person', 'contact',
]);

const PRIVATE_VALUE_PATTERNS = [
  { type: 'email', pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i },
  { type: 'pi_wallet_address', pattern: /\bG[A-Z2-7]{55}\b/ },
  { type: 'jwt', pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { type: 'api_token', pattern: /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{16,})\b/ },
];

const FORBIDDEN_QUERY_TOKENS = /\b(?:attach|detach|copy|create|alter|drop|delete|insert|update|merge|replace|truncate|pragma|install|load|export|import|call|execute|set|reset|read_[a-z0-9_]+|parquet_scan|csv_scan|json_scan|sqlite_scan|postgres_scan|httpfs|http_get|http_post|read_url|glob|query_table|read_blob|read_text|read_csv|read_json|read_parquet|write_csv|write_parquet|write_json)\b/i;

export function getLocalDataFormat(filename) {
  if (typeof filename !== 'string') return null;
  const match = /\.([a-z0-9]+)$/i.exec(filename.trim());
  if (!match) return null;
  const extension = match[1].toLowerCase();
  return FILE_FORMATS.has(extension) ? extension : null;
}

export function validateLocalDataFile(file) {
  if (!file || typeof file !== 'object' || typeof file.name !== 'string') {
    return { ok: false, code: 'invalid_file' };
  }
  const size = Number(file.size);
  if (!Number.isSafeInteger(size) || size < 0) return { ok: false, code: 'invalid_size' };
  if (size === 0) return { ok: false, code: 'empty_file' };
  if (size > MAX_LOCAL_DATA_FILE_BYTES) {
    return { ok: false, code: 'file_too_large', maxBytes: MAX_LOCAL_DATA_FILE_BYTES };
  }
  const format = getLocalDataFormat(file.name);
  if (!format) return { ok: false, code: 'unsupported_format' };
  return { ok: true, format, size };
}

export function normalizeLocalDataColumnName(value) {
  return String(value ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function findPrivateLocalDataColumns(columns) {
  if (!Array.isArray(columns)) return [];
  return columns
    .map((column) => String(column ?? ''))
    .filter((column) => {
      const normalized = normalizeLocalDataColumnName(column);
      return PRIVATE_COLUMN_NAMES.has(normalized) ||
        PRIVATE_COLUMN_FRAGMENTS.some((fragment) => normalized.includes(fragment));
    });
}

export function findPrivateLocalDataValues(rows) {
  if (!Array.isArray(rows)) return [];
  const found = new Set();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    for (const value of Object.values(row)) {
      if (typeof value !== 'string' || value.length > 20_000) continue;
      for (const item of PRIVATE_VALUE_PATTERNS) {
        if (item.pattern.test(value)) found.add(item.type);
      }
    }
    if (found.size === PRIVATE_VALUE_PATTERNS.length) break;
  }
  return [...found];
}

export function buildLocalDataSelectSql(format) {
  switch (format) {
    case 'csv':
      return "SELECT * FROM read_csv_auto('foresight_local_data.csv', header = true, sample_size = 1000)";
    case 'json':
      return "SELECT * FROM read_json_auto('foresight_local_data.json')";
    case 'parquet':
      return "SELECT * FROM read_parquet('foresight_local_data.parquet')";
    default:
      throw new TypeError('Unsupported local data format.');
  }
}

export function validateLocalDataQuery(value) {
  if (typeof value !== 'string') return { ok: false, code: 'query_required' };
  const sql = value.trim();
  if (!sql || sql.length > 4_000) return { ok: false, code: 'query_length' };
  if (/[;]|--|\/\*|\*\//.test(sql)) return { ok: false, code: 'query_syntax_blocked' };
  if (!/^select\b/i.test(sql)) return { ok: false, code: 'select_only' };
  if (!/\bfrom\s+local_data\b/i.test(sql)) return { ok: false, code: 'local_data_only' };
  const fromClauses = sql.match(/\bfrom\b/gi) ?? [];
  if (fromClauses.length !== 1 || /\bfrom\s+local_data\s*,/i.test(sql)) {
    return { ok: false, code: 'query_shape_blocked' };
  }
  if (/\b(?:join|union|intersect|except|with)\b/i.test(sql)) {
    return { ok: false, code: 'query_shape_blocked' };
  }
  if (FORBIDDEN_QUERY_TOKENS.test(sql)) return { ok: false, code: 'query_operation_blocked' };
  return { ok: true, sql };
}

export function localDataPreviewColumns(columns, limit = 12) {
  if (!Array.isArray(columns)) return [];
  const safeLimit = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 20) : 12;
  return columns.slice(0, safeLimit);
}
