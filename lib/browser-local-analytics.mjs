export const BROWSER_LOCAL_ANALYTICS_LIMITS = Object.freeze({
  maxFileBytes: 10 * 1024 * 1024,
  maxResultRows: 200,
  maxQueryCharacters: 3000,
  queryTimeoutMs: 15000,
});

const LOCAL_FILE_NAMES = Object.freeze({
  csv: "foresight-local-upload.csv",
  json: "foresight-local-upload.json",
  parquet: "foresight-local-upload.parquet",
});

const BLOCKED_SQL = /;|--|\/\*|\*\/|https?:\/\/|\b(?:attach|copy|detach|drop|alter|create|delete|insert|update|merge|export|import|install|load|pragma|set|read_[a-z0-9_]*|parquet_scan|csv_scan|json_scan|httpfs|glob|range|generate_series|unnest|union|intersect|except|join|cross|lateral|sqlite_scan|postgres_scan|mysql_scan|duckdb_settings|duckdb_databases|pragma_table_info)\b/i;

export function resolveBrowserLocalFile(fileName, fileSize) {
  if (typeof fileName !== "string" || !fileName.trim() || !Number.isFinite(fileSize) || fileSize < 0) {
    throw new Error("LOCAL_FILE_INVALID");
  }
  if (fileSize > BROWSER_LOCAL_ANALYTICS_LIMITS.maxFileBytes) {
    throw new Error("LOCAL_FILE_TOO_LARGE");
  }

  const extension = fileName.toLowerCase().split(".").pop();
  if (extension !== "csv" && extension !== "json" && extension !== "parquet") {
    throw new Error("LOCAL_FILE_FORMAT_UNSUPPORTED");
  }

  return Object.freeze({
    format: extension,
    internalName: LOCAL_FILE_NAMES[extension],
    importSql: extension === "csv"
      ? "CREATE TABLE local_data AS SELECT * FROM read_csv_auto('foresight-local-upload.csv')"
      : extension === "json"
        ? "CREATE TABLE local_data AS SELECT * FROM read_json_auto('foresight-local-upload.json')"
        : "CREATE TABLE local_data AS SELECT * FROM read_parquet('foresight-local-upload.parquet')",
  });
}

export function buildBrowserLocalSelectQuery(sql) {
  if (typeof sql !== "string" || !sql.trim() || sql.length > BROWSER_LOCAL_ANALYTICS_LIMITS.maxQueryCharacters) {
    throw new Error("LOCAL_QUERY_LENGTH");
  }

  const trimmed = sql.trim();
  if (!/^SELECT\b/i.test(trimmed) || BLOCKED_SQL.test(trimmed) || !/\bFROM\s+local_data\b/i.test(trimmed)) {
    throw new Error("LOCAL_QUERY_SCOPE");
  }

  return "SELECT * FROM (" + trimmed + ") AS local_result LIMIT " + (BROWSER_LOCAL_ANALYTICS_LIMITS.maxResultRows + 1);
}
