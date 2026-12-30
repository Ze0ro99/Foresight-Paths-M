export const MAX_LOCAL_DATA_FILE_BYTES = 16 * 1024 * 1024;
export const MAX_LOCAL_DATA_ROWS = 500_000;
export const MAX_LOCAL_DATA_PREVIEW_ROWS = 50;

const FILE_FORMATS = new Set(['csv', 'json', 'parquet']);

const PRIVATE_COLUMN_FRAGMENTS = [
  'pioneeruid',
  'piuid',
  'useruid',
  'userid',
  'username',
  'wallet',
  'payment',
  'receipt',
  'entitlement',
  'balance',
  'financial',
  'authorization',
  'accesstoken',
  'refreshtoken',
  'apikey',
  'secret',
  'privatekey',
  'signingkey',
  'password',
  'session',
  'credential',
  'email',
  'phone',
  'accountid',
  'accountaddress',
  'userprofile',
];

const PRIVATE_COLUMN_NAMES = new Set([
  'uid',
  'token',
  'account',
  'customer',
  'person',
  'contact',
]);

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
  if (!Number.isSafeInteger(size) || size < 0) {
    return { ok: false, code: 'invalid_size' };
  }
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

export function localDataPreviewColumns(columns, limit = 12) {
  if (!Array.isArray(columns)) return [];
  const safeLimit = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 20) : 12;
  return columns.slice(0, safeLimit);
}
