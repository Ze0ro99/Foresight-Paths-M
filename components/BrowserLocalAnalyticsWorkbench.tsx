'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Activity, Download, FileUp, LoaderCircle, Play, RefreshCw, ShieldCheck, Table2 } from 'lucide-react';
import {
  getServerLocaleSnapshot,
  getStoredLocaleSnapshot,
  isRtlLocale,
  subscribeToLocale,
} from '@/lib/i18n';

const DUCKDB_CDN_MODULE_URL = 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.32.0/+esm';
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_RESULT_ROWS = 200;
const MAX_QUERY_CHARACTERS = 3000;
const QUERY_TIMEOUT_MS = 15000;
const LOCAL_FILE_NAMES = {
  csv: 'foresight-local-upload.csv',
  json: 'foresight-local-upload.json',
  parquet: 'foresight-local-upload.parquet',
} as const;

type LocalFileFormat = keyof typeof LOCAL_FILE_NAMES;

type DuckDBBundle = {
  mainModule: string;
  mainWorker: string;
  pthreadWorker?: string | null;
};

type DuckDBRow = {
  toJSON(): Record<string, unknown>;
};

type DuckDBResult = {
  schema: { fields: Array<{ name: string }> };
  toArray(): DuckDBRow[];
};

type DuckDBConnection = {
  query(sql: string): Promise<DuckDBResult>;
  close(): Promise<void>;
};

type DuckDBEngine = {
  instantiate(mainModule: string, pthreadWorker?: string | null): Promise<void>;
  open(config: Record<string, unknown>): Promise<void>;
  connect(): Promise<DuckDBConnection>;
  registerFileBuffer(name: string, buffer: Uint8Array): Promise<void>;
  terminate(): Promise<void>;
};

type DuckDBModule = {
  getJsDelivrBundles(): Record<string, DuckDBBundle>;
  selectBundle(bundles: Record<string, DuckDBBundle>): Promise<DuckDBBundle>;
  ConsoleLogger: new () => unknown;
  AsyncDuckDB: new (logger: unknown, worker: Worker) => DuckDBEngine;
};

type EngineSession = {
  db: DuckDBEngine;
  connection: DuckDBConnection;
  worker: Worker;
};

type QueryOutput = {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  truncated: boolean;
};

const BLOCKED_SQL = /;|--|\/\*|\*\/|https?:\/\/|\b(attach|copy|detach|drop|alter|create|delete|insert|update|merge|export|import|install|load|pragma|set|read_csv|read_json|read_parquet|parquet_scan|httpfs|glob|range|generate_series|unnest|union|intersect|except|join|cross|lateral)\b/i;

function displayCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return '[complex value]';
    }
  }
  return String(value);
}

function csvCell(value: unknown): string {
  const text = displayCell(value);
  return '"' + text.replace(/"/g, '""') + '"';
}

function validateLocalSelect(sql: string): string {
  const trimmed = sql.trim();
  if (!trimmed || trimmed.length > MAX_QUERY_CHARACTERS) {
    throw new Error('QUERY_LENGTH');
  }
  if (!/^SELECT\b/i.test(trimmed) || BLOCKED_SQL.test(trimmed) || !/\bFROM\s+local_data\b/i.test(trimmed)) {
    throw new Error('QUERY_SCOPE');
  }
  return 'SELECT * FROM (' + trimmed + ') AS local_result LIMIT ' + (MAX_RESULT_ROWS + 1);
}

async function runWithTimeout<T>(promise: Promise<T>): Promise<T> {
  let timeoutId: number | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timeoutId = window.setTimeout(() => reject(new Error('LOCAL_QUERY_TIMEOUT')), QUERY_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  }
}

export default function BrowserLocalAnalyticsWorkbench() {
  const locale = useSyncExternalStore(subscribeToLocale, getStoredLocaleSnapshot, getServerLocaleSnapshot);
  const ar = isRtlLocale(locale);
  const engineRef = useRef<EngineSession | null>(null);
  const mountedRef = useRef(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [engineState, setEngineState] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [fileName, setFileName] = useState('');
  const [rowCount, setRowCount] = useState<number | null>(null);
  const [query, setQuery] = useState('SELECT * FROM local_data LIMIT 100');
  const [output, setOutput] = useState<QueryOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const copy = ar ? {
    title: 'تحليلات البيانات المحلية',
    subtitle: 'محرك SQL يعمل داخل هذا المتصفح لمعالجة ملفاتك العامة دون رفعها إلى الخادم.',
    free: 'مجاني · محلي فقط',
    engine: 'تهيئة محرك DuckDB المحلي',
    engineReady: 'محرك التحليل جاهز في الذاكرة',
    engineLoading: 'جارٍ تحميل محرك التحليل…',
    engineIdle: 'لم يتم تحميل المحرك بعد',
    chooseFile: 'اختر ملف CSV أو JSON أو Parquet',
    fileLimit: 'الحد الأقصى للملف الواحد 10 ميغابايت. تُعالج البيانات في ذاكرة هذا المتصفح فقط.',
    noEngine: 'ابدأ بتهيئة المحرك قبل اختيار ملف.',
    query: 'استعلام SQL للقراءة فقط',
    queryHelp: 'يسمح فقط باستعلام SELECT على الجدول المحلي local_data. لا يُسمح بالوصول إلى عناوين خارجية أو تنفيذ أوامر كتابة.',
    run: 'تنفيذ الاستعلام',
    running: 'جارٍ تنفيذ الاستعلام…',
    export: 'تصدير النتائج CSV',
    rows: 'صفوف الملف',
    columns: 'الأعمدة',
    result: 'النتائج',
    rowCap: 'عُرض أول 200 صف فقط لتقليل استهلاك الذاكرة.',
    reset: 'مسح الجلسة المحلية',
    privacyTitle: 'حدود الخصوصية',
    privacy: 'لا يتم إرسال الملف أو SQL أو النتائج إلى Foresight أو Supabase أو Cloudflare. تُحمّل ملفات تشغيل DuckDB الثابتة 1.32.0 من jsDelivr عند اختيار التهيئة، وتبقى البيانات داخل عامل Web Worker المحلي. إعادة تحميل الصفحة تمسح قاعدة البيانات المؤقتة.',
    noFile: 'اختر ملفاً للبدء بعد تهيئة المحرك.',
    queryInvalid: 'يسمح فقط باستعلام SELECT واحد يستخدم FROM local_data، دون جداول أو ملفات أو مصادر خارجية.',
    queryLength: 'يجب ألا يتجاوز الاستعلام 3000 حرف.',
    timeout: 'تجاوز الاستعلام حد 15 ثانية وتم إيقاف جلسة المحرك. أعد تهيئته بملف أصغر أو استعلام أبسط.',
    format: 'نوع الملف غير مدعوم. استخدم CSV أو JSON أو Parquet.',
    size: 'الملف أكبر من الحد المسموح به وهو 10 ميغابايت.',
    alreadyLoaded: 'حمّل ملفاً واحداً في كل جلسة. امسح الجلسة لبدء ملف آخر.',
    loadingFile: 'جارٍ استيراد الملف محلياً…',
    loaded: 'تم استيراد الملف إلى الذاكرة المحلية.',
    initFailed: 'تعذر تحميل محرك التحليل. تحقق من اتصال المتصفح بملفات DuckDB الثابتة ثم أعد المحاولة.',
    importFailed: 'تعذر قراءة الملف. تحقق من سلامة CSV أو JSON أو Parquet.',
    queryFailed: 'تعذر تنفيذ الاستعلام. راجع صياغة SQL والحقول المتاحة.',
    resetDone: 'تم مسح قاعدة البيانات المؤقتة من هذه الجلسة.',
    empty: 'لا توجد نتائج مطابقة.',
  } : {
    title: 'Browser-local data analytics',
    subtitle: 'A SQL engine running in this browser to analyze public files without uploading them to a server.',
    free: 'Free · local only',
    engine: 'Initialize local DuckDB',
    engineReady: 'Analysis engine ready in memory',
    engineLoading: 'Loading the analysis engine…',
    engineIdle: 'Engine not loaded yet',
    chooseFile: 'Choose a CSV, JSON, or Parquet file',
    fileLimit: 'Maximum file size is 10 MiB. Data is processed in this browser only.',
    noEngine: 'Initialize the engine before choosing a file.',
    query: 'Read-only SQL query',
    queryHelp: 'Only SELECT queries against the local_data table are allowed. External URLs and write statements are blocked.',
    run: 'Run query',
    running: 'Running query…',
    export: 'Export results as CSV',
    rows: 'File rows',
    columns: 'Columns',
    result: 'Results',
    rowCap: 'Only the first 200 rows are shown to limit memory use.',
    reset: 'Clear local session',
    privacyTitle: 'Privacy boundaries',
    privacy: 'The file, SQL and results are not sent to Foresight, Supabase or Cloudflare. Pinned DuckDB 1.32.0 runtime assets are loaded from jsDelivr only after initialization is selected; data stays in this browser’s Web Worker. Reloading the page clears the temporary database.',
    noFile: 'Choose a file after initializing the engine.',
    queryInvalid: 'Only one SELECT statement using FROM local_data is allowed. External tables, files and URLs are blocked.',
    queryLength: 'The query must be 3,000 characters or shorter.',
    timeout: 'The query exceeded 15 seconds and the engine session was stopped. Reinitialize with a smaller file or simpler query.',
    format: 'Unsupported file type. Use CSV, JSON or Parquet.',
    size: 'The file exceeds the 10 MiB size limit.',
    alreadyLoaded: 'One file is allowed per session. Clear the session before loading another file.',
    loadingFile: 'Importing the file locally…',
    loaded: 'The file was imported into local memory.',
    initFailed: 'The analysis engine could not be loaded. Check browser connectivity to the pinned DuckDB assets and retry.',
    importFailed: 'The file could not be read. Check the CSV, JSON or Parquet file.',
    queryFailed: 'The query could not be executed. Check the SQL and available columns.',
    resetDone: 'The temporary database has been cleared from this session.',
    empty: 'No matching rows.',
  };

  async function disposeEngine() {
    const active = engineRef.current;
    engineRef.current = null;
    if (!active) return;
    try { await active.connection.close(); } catch { /* best-effort local cleanup */ }
    try { await active.db.terminate(); } catch { /* best-effort local cleanup */ }
    try { active.worker.terminate(); } catch { /* best-effort local cleanup */ }
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const active = engineRef.current;
      engineRef.current = null;
      if (active) {
        void active.connection.close().catch(() => undefined);
        void active.db.terminate().catch(() => undefined);
        active.worker.terminate();
      }
    };
  }, []);

  async function initializeEngine() {
    if (engineState === 'loading' || engineRef.current) return;
    setEngineState('loading');
    setError('');
    setNotice('');
    let worker: Worker | null = null;
    let db: DuckDBEngine | null = null;
    let connection: DuckDBConnection | null = null;
    try {
      const duckdb = await import(/* webpackIgnore: true */ DUCKDB_CDN_MODULE_URL) as unknown as DuckDBModule;
      const bundle = await duckdb.selectBundle(duckdb.getJsDelivrBundles());
      if (!bundle.mainModule || !bundle.mainWorker) throw new Error('DUCKDB_BUNDLE_UNAVAILABLE');
      const workerSource = 'importScripts(' + JSON.stringify(bundle.mainWorker) + ');';
      const workerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
      worker = new Worker(workerUrl);
      URL.revokeObjectURL(workerUrl);
      db = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(), worker);
      await db.instantiate(bundle.mainModule, bundle.pthreadWorker ?? null);
      await db.open({
        path: ':memory:',
        maximumThreads: 1,
        extensionRepository: 'https://extensions.duckdb.org',
        query: { castBigIntToDouble: true, castDecimalToDouble: true },
      });
      connection = await db.connect();
      if (!mountedRef.current) {
        await connection.close();
        await db.terminate();
        worker.terminate();
        return;
      }
      engineRef.current = { db, connection, worker };
      setEngineState('ready');
      setNotice(copy.engineReady);
    } catch {
      try { await connection?.close(); } catch { /* best-effort local cleanup */ }
      try { await db?.terminate(); } catch { /* best-effort local cleanup */ }
      try { worker?.terminate(); } catch { /* best-effort local cleanup */ }
      if (mountedRef.current) {
        setEngineState('idle');
        setError(copy.initFailed);
      }
    }
  }

  async function loadLocalFile(file: File) {
    if (!engineRef.current) {
      setError(copy.noEngine);
      return;
    }
    if (fileName) {
      setError(copy.alreadyLoaded);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError(copy.size);
      return;
    }
    const extension = file.name.toLowerCase().split('.').pop() as LocalFileFormat | undefined;
    if (extension !== 'csv' && extension !== 'json' && extension !== 'parquet') {
      setError(copy.format);
      return;
    }
    setBusy(true);
    setError('');
    setNotice(copy.loadingFile);
    try {
      const active = engineRef.current;
      if (!active) throw new Error('LOCAL_ENGINE_NOT_READY');
      await active.db.registerFileBuffer(LOCAL_FILE_NAMES[extension], new Uint8Array(await file.arrayBuffer()));
      const importSql = extension === 'csv'
        ? "CREATE TABLE local_data AS SELECT * FROM read_csv_auto('foresight-local-upload.csv')"
        : extension === 'json'
          ? "CREATE TABLE local_data AS SELECT * FROM read_json_auto('foresight-local-upload.json')"
          : "CREATE TABLE local_data AS SELECT * FROM read_parquet('foresight-local-upload.parquet')";
      await runWithTimeout(active.connection.query(importSql));
      const countResult = await runWithTimeout(active.connection.query('SELECT COUNT(*) AS row_count FROM local_data'));
      const countRow = countResult.toArray()[0]?.toJSON() ?? {};
      const count = Number(countRow.row_count ?? 0);
      if (!Number.isSafeInteger(count) || count < 0) throw new Error('LOCAL_ROW_COUNT_INVALID');
      if (!mountedRef.current) return;
      setFileName(file.name);
      setRowCount(count);
      setQuery('SELECT * FROM local_data LIMIT 100');
      setOutput(null);
      setNotice(copy.loaded);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '';
      if (message === 'LOCAL_QUERY_TIMEOUT') {
        await disposeEngine();
        setEngineState('idle');
        setError(copy.timeout);
      } else {
        await disposeEngine();
        setEngineState('idle');
        setFileName('');
        setRowCount(null);
        setError(copy.importFailed);
      }
      setNotice('');
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function runQuery() {
    const active = engineRef.current;
    if (!active || !fileName) {
      setError(copy.noFile);
      return;
    }
    let boundedSql: string;
    try {
      boundedSql = validateLocalSelect(query);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '';
      setError(message === 'QUERY_LENGTH' ? copy.queryLength : copy.queryInvalid);
      return;
    }
    setBusy(true);
    setError('');
    setNotice(copy.running);
    try {
      const result = await runWithTimeout(active.connection.query(boundedSql));
      const allRows = result.toArray();
      const rows = allRows.slice(0, MAX_RESULT_ROWS).map((row) => row.toJSON());
      if (!mountedRef.current) return;
      setOutput({
        columns: result.schema.fields.map((field) => field.name),
        rows,
        truncated: allRows.length > MAX_RESULT_ROWS,
      });
      setNotice(rows.length === 0 ? copy.empty : '');
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '';
      if (message === 'LOCAL_QUERY_TIMEOUT') {
        await disposeEngine();
        setEngineState('idle');
        setFileName('');
        setRowCount(null);
        setOutput(null);
        setError(copy.timeout);
      } else {
        setError(copy.queryFailed);
      }
      setNotice('');
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function resetSession() {
    setBusy(true);
    await disposeEngine();
    setEngineState('idle');
    setFileName('');
    setRowCount(null);
    setOutput(null);
    setError('');
    setNotice(copy.resetDone);
    setQuery('SELECT * FROM local_data LIMIT 100');
    if (fileInputRef.current) fileInputRef.current.value = '';
    setBusy(false);
  }

  function downloadCsv() {
    if (!output || output.columns.length === 0) return;
    const lines = [
      output.columns.map(csvCell).join(','),
      ...output.rows.map((row) => output.columns.map((column) => csvCell(row[column])).join(',')),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'foresight-local-query-results.csv';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  const direction = ar ? 'rtl' : 'ltr';

  return (
    <section className="space-y-5" dir={direction} aria-labelledby="browser-local-analytics-title">
      <header className="rounded-2xl border border-cyan-300/15 bg-gradient-to-br from-cyan-300/[0.08] via-white/[0.02] to-violet-300/[0.06] p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-200/20 bg-cyan-200/[0.08] text-cyan-100">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 id="browser-local-analytics-title" className="text-xl font-bold text-white sm:text-2xl">
                  {copy.title}
                </h1>
                <span className="rounded-full border border-emerald-300/25 px-2.5 py-1 text-[10px] font-semibold text-emerald-200">
                  {copy.free}
                </span>
              </div>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">{copy.subtitle}</p>
            </div>
          </div>
          <div className="min-w-[190px] rounded-xl border border-white/10 bg-black/20 p-3 text-xs">
            <div className="flex items-center gap-2 text-cyan-100">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{copy.privacyTitle}</span>
            </div>
            <p className="mt-2 leading-5 text-slate-400">{copy.fileLimit}</p>
          </div>
        </div>
      </header>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0B1120] p-4 sm:p-5" aria-label={copy.title}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white">{ar ? '١. تهيئة المحرك' : '1. Initialize the engine'}</h2>
              <p className="mt-1 text-xs text-slate-400">
                {engineState === 'ready' ? copy.engineReady : engineState === 'loading' ? copy.engineLoading : copy.engineIdle}
              </p>
            </div>
            <span className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-semibold text-slate-300">
              DuckDB-Wasm 1.32.0
            </span>
          </div>
          <button
            type="button"
            onClick={() => void initializeEngine()}
            disabled={engineState !== 'idle' || busy}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-cyan-200/25 bg-cyan-200/[0.09] px-4 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-200/[0.15] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {engineState === 'loading' ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Activity className="h-4 w-4" aria-hidden="true" />}
            {engineState === 'loading' ? copy.engineLoading : copy.engine}
          </button>

          <div className="border-t border-white/10 pt-4">
            <h2 className="text-sm font-bold text-white">{ar ? '٢. تحميل ملف محلي' : '2. Load a local file'}</h2>
            <label className="mt-3 flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/20 bg-black/20 p-4 text-center transition hover:border-cyan-200/40 hover:bg-cyan-200/[0.025]">
              <FileUp className="h-6 w-6 text-cyan-200" aria-hidden="true" />
              <span className="mt-2 text-sm font-semibold text-slate-100">{copy.chooseFile}</span>
              <span className="mt-1 text-[10px] text-slate-500">.csv · .json · .parquet</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.json,.parquet,application/json,text/csv,application/vnd.apache.parquet"
                className="sr-only"
                disabled={engineState !== 'ready' || busy || Boolean(fileName)}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  if (file) void loadLocalFile(file);
                  event.currentTarget.value = '';
                }}
              />
            </label>
            {fileName && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300/15 bg-emerald-300/[0.04] p-3 text-xs">
                <span className="min-w-0 break-all text-emerald-100">{fileName}</span>
                <span className="text-emerald-200/70">{rowCount?.toLocaleString()} {copy.rows}</span>
              </div>
            )}
            <p className="mt-2 text-[11px] leading-5 text-slate-500">{copy.fileLimit}</p>
          </div>

          {fileName && (
            <div className="border-t border-white/10 pt-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-white">{copy.query}</h2>
                <span className="text-[10px] text-slate-500">SELECT only</span>
              </div>
              <textarea
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                rows={5}
                maxLength={MAX_QUERY_CHARACTERS}
                spellCheck={false}
                aria-label={copy.query}
                className="mt-3 w-full resize-y rounded-xl border border-white/10 bg-[#060A13] p-3 font-mono text-xs leading-6 text-cyan-50 outline-none focus:border-cyan-200/40"
              />
              <p className="mt-2 text-[11px] leading-5 text-slate-500">{copy.queryHelp}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void runQuery()}
                  disabled={busy || engineState !== 'ready'}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-cyan-200/25 bg-cyan-200/[0.09] px-3 text-xs font-bold text-cyan-100 hover:bg-cyan-200/[0.15] disabled:opacity-50"
                >
                  {busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                  {busy ? copy.running : copy.run}
                </button>
                <button
                  type="button"
                  onClick={() => void resetSession()}
                  disabled={busy}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-xs font-semibold text-slate-300 hover:bg-white/5 disabled:opacity-50"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  {copy.reset}
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="min-w-0 rounded-2xl border border-white/10 bg-[#0B1120] p-4 sm:p-5" aria-labelledby="browser-local-results-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="browser-local-results-title" className="text-sm font-bold text-white">{copy.result}</h2>
              <p className="mt-1 text-xs text-slate-400">{output ? output.rows.length.toLocaleString() + ' rows · ' + output.columns.length + ' columns' : copy.noFile}</p>
            </div>
            <button
              type="button"
              onClick={downloadCsv}
              disabled={!output || output.rows.length === 0}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-xs font-semibold text-slate-200 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {copy.export}
            </button>
          </div>

          {error && <p role="alert" className="mt-4 rounded-lg border border-rose-300/25 bg-rose-300/[0.06] p-3 text-xs leading-5 text-rose-100">{error}</p>}
          {notice && <p role="status" className="mt-4 rounded-lg border border-cyan-200/15 bg-cyan-200/[0.04] p-3 text-xs leading-5 text-cyan-100">{notice}</p>}

          {output && output.rows.length > 0 ? (
            <>
              {output.truncated && <p className="mt-3 text-[11px] text-amber-200">{copy.rowCap}</p>}
              <div className="mt-4 max-h-[560px] overflow-auto rounded-xl border border-white/10">
                <table className="min-w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-[#111A2B] text-cyan-100">
                    <tr>
                      {output.columns.map((column) => (
                        <th key={column} scope="col" className="whitespace-nowrap border-b border-white/10 px-3 py-2.5 font-semibold">{column}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {output.rows.map((row, index) => (
                      <tr key={index} className="odd:bg-white/[0.02] even:bg-transparent">
                        {output.columns.map((column) => (
                          <td key={column} className="max-w-[320px] border-b border-white/[0.06] px-3 py-2 align-top text-slate-300">
                            <span className="block max-h-24 overflow-auto whitespace-pre-wrap break-words">{displayCell(row[column])}</span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="mt-4 flex min-h-64 flex-col items-center justify-center rounded-xl border border-dashed border-white/10 bg-black/10 p-5 text-center">
              <Table2 className="h-8 w-8 text-slate-600" aria-hidden="true" />
              <p className="mt-3 max-w-sm text-xs leading-6 text-slate-500">{output ? copy.empty : copy.noFile}</p>
            </div>
          )}
        </section>
      </div>

      <footer className="rounded-xl border border-emerald-300/15 bg-emerald-300/[0.035] p-4">
        <div className="flex items-center gap-2 text-xs font-bold text-emerald-100">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          {copy.privacyTitle}
        </div>
        <p className="mt-2 text-xs leading-6 text-slate-400">{copy.privacy}</p>
      </footer>
    </section>
  );
}
