'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MAX_LOCAL_DATA_PREVIEW_ROWS,
  MAX_LOCAL_DATA_ROWS,
  buildLocalDataSelectSql,
  findPrivateLocalDataColumns,
  findPrivateLocalDataValues,
  localDataPreviewColumns,
  validateLocalDataFile,
  validateLocalDataQuery,
} from '@/lib/local-data-lab.mjs';
import type { AppLocale } from '@/lib/types';

type DuckDBBundle = { mainModule: string; mainWorker: string; pthreadWorker?: string };
type DuckDBRow = Record<string, unknown> & { toJSON?: () => Record<string, unknown> };
type DuckDBTable = { schema?: { fields?: Array<{ name: string }> }; toArray: () => DuckDBRow[] };
type DuckDBConnection = { query: (sql: string) => Promise<DuckDBTable>; close: () => Promise<void> };
type DuckDBInstance = {
  instantiate: (mainModule: string, pthreadWorker?: string) => Promise<void>;
  open: (options: Record<string, unknown>) => Promise<void>;
  connect: () => Promise<DuckDBConnection>;
  registerFileHandle: (name: string, file: File, protocol: number, directIO: boolean) => Promise<void>;
  terminate: () => Promise<void>;
};
type DuckDBModule = {
  getJsDelivrBundles: () => Record<string, DuckDBBundle>;
  selectBundle: (bundles: Record<string, DuckDBBundle>) => Promise<DuckDBBundle>;
  ConsoleLogger: new () => unknown;
  AsyncDuckDB: new (logger: unknown, worker: Worker) => DuckDBInstance;
  DuckDBDataProtocol: { BROWSER_FILEREADER: number };
};
type LocalEngine = { db: DuckDBInstance; connection: DuckDBConnection; worker: Worker; browserFileReader: number };
type LabStatus = 'idle' | 'loading' | 'ready' | 'querying' | 'error';

const DUCKDB_MODULE_URL = 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.32.0/+esm';
const ENGINE_TIMEOUT_MS = 45_000;
const QUERY_TIMEOUT_MS = 15_000;
const QUERY_TEXT_LIMIT = 4_000;
const QUERY_RESULT_LIMIT = 50;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: number | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) window.clearTimeout(timer);
  });
}

async function disposeEngine(engine: LocalEngine | null, forceStop = false): Promise<void> {
  if (!engine) return;
  if (forceStop) {
    try { engine.worker.terminate(); } catch { /* worker may already be stopped */ }
    return;
  }
  try { await engine.connection.close(); } catch { /* worker may already be stopped */ }
  try { await engine.db.terminate(); } catch { /* worker may already be stopped */ }
  try { engine.worker.terminate(); } catch { /* worker may already be stopped */ }
}

function tableRows(table: DuckDBTable): Array<Record<string, unknown>> {
  return table.toArray().map((row) => {
    if (typeof row.toJSON === 'function') return row.toJSON();
    return row;
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return String(bytes) + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function getMessages(locale: AppLocale) {
  if (locale === 'ar') {
    return {
      title: 'مختبر البيانات المحلي',
      subtitle: 'حلّل ملفات البيانات العامة داخل متصفحك فقط، دون رفعها إلى خادم.',
      privacyTitle: 'الخصوصية وحدود التشغيل',
      privacy: 'يتم تحميل محرك DuckDB-Wasm وملفات Worker/Wasm المثبّتة عند بدء التحليل. هذه الملفات البرمجية تأتي من jsDelivr، أما ملف بياناتك فيبقى داخل ذاكرة المتصفح ولا يُرسل إلى Foresight أو خدمة قاعدة بياناتها (Supabase) أو شبكة توصيلها (Cloudflare).',
      publicOnly: 'أؤكد أن الملف يحتوي على بيانات عامة فقط، ولا يتضمن معلومات شخصية أو معرفات Pioneer أو محافظ أو مدفوعات أو أسرارًا.',
      choose: 'اختر ملف CSV أو JSON أو Parquet',
      load: 'تحميل وتحليل محلي',
      clear: 'مسح الجلسة المحلية',
      selected: 'الملف المحدد',
      maxFile: 'الحد الأقصى لحجم الملف 16 MiB.',
      columns: 'الأعمدة العامة',
      rows: 'عدد الصفوف',
      preview: 'معاينة محلية (حتى 50 صفًا)',
      queryTitle: 'استعلام SQL للقراءة فقط',
      queryHint: 'استخدم SELECT من local_data فقط. تُمنع أوامر التعديل والاتصال بمصادر خارجية.',
      runQuery: 'تشغيل الاستعلام',
      results: 'النتائج',
      loading: 'جارٍ تحميل DuckDB-Wasm وتحليل الملف محليًا…',
      querying: 'جارٍ تنفيذ الاستعلام داخل المتصفح…',
      noFile: 'اختر ملفًا مدعومًا أولًا.',
      waitingConsent: 'وافق على أن الملف عام قبل بدء التحليل.',
      idle: 'لم يتم تحميل أي ملف. لا يبدأ تحميل محرك التحليل قبل اختيار الملف والموافقة.',
      ready: 'الملف جاهز للتحليل المحلي.',
      cleared: 'تم إغلاق قاعدة البيانات المؤقتة ومسح الجلسة من الذاكرة.',
      empty: 'لا توجد نتائج للعرض.',
      errors: {
        invalid_file: 'الملف غير صالح.',
        invalid_size: 'تعذر قراءة حجم الملف.',
        empty_file: 'الملف فارغ.',
        file_too_large: 'حجم الملف يتجاوز حد 16 MiB.',
        unsupported_format: 'الصيغ المدعومة فقط: CSV وJSON وParquet.',
        private_columns: 'تم إيقاف الملف لأن أسماء بعض الأعمدة تبدو مرتبطة بهوية أو محفظة أو دفع أو بيانات سرية.',
        private_values: 'تم إيقاف الملف لأن عينة البيانات احتوت على بريد إلكتروني أو عنوان محفظة أو رمز وصول واضح.',
        too_many_rows: 'عدد الصفوف أكبر من الحد المحلي البالغ 500,000 صف.',
        engine_timeout: 'تجاوز تحميل محرك التحليل المهلة المحددة. تم إغلاق العامل.',
        query_timeout: 'تجاوز الاستعلام 15 ثانية. تم إغلاق جلسة التحليل.',
        query_required: 'اكتب استعلامًا أولًا.',
        query_length: 'الاستعلام فارغ أو يتجاوز 4,000 حرف.',
        query_syntax_blocked: 'الاستعلامات المتعددة والتعليقات غير مسموحة.',
        select_only: 'يسمح باستعلام SELECT فقط.',
        local_data_only: 'يجب أن يقرأ الاستعلام من local_data فقط.',
        query_shape_blocked: 'JOIN وUNION وWITH غير متاحة في هذه النسخة.',
        query_operation_blocked: 'هذا الاستعلام يتضمن أمر تعديل أو قراءة ملفات أو اتصالًا خارجيًا.',
        query_failed: 'تعذر تنفيذ الاستعلام. تحقق من أسماء الأعمدة وصياغة SQL.',
        engine_failed: 'تعذر تشغيل DuckDB-Wasm في هذا المتصفح.',
      },
    };
  }
  return {
    title: 'Local Data Lab',
    subtitle: 'Analyze public datasets inside your browser without uploading them to a server.',
    privacyTitle: 'Privacy and runtime limits',
    privacy: 'DuckDB-Wasm and its pinned Worker/Wasm assets load only when you start analysis. Those code assets come from jsDelivr; your dataset stays in browser memory and is never sent to Foresight, its database service (Supabase) or its delivery network (Cloudflare).',
    publicOnly: 'I confirm this file contains public data only and no personal information, Pioneer identifiers, wallets, payments or secrets.',
    choose: 'Choose a CSV, JSON or Parquet file',
    load: 'Load and analyze locally',
    clear: 'Clear local session',
    selected: 'Selected file',
    maxFile: 'Maximum file size: 16 MiB.',
    columns: 'Public columns',
    rows: 'Rows',
    preview: 'Local preview (up to 50 rows)',
    queryTitle: 'Read-only SQL query',
    queryHint: 'Use SELECT from local_data only. Mutations and external data sources are blocked.',
    runQuery: 'Run query',
    results: 'Results',
    loading: 'Loading DuckDB-Wasm and analyzing the file locally…',
    querying: 'Running the query in your browser…',
    noFile: 'Choose a supported file first.',
    waitingConsent: 'Confirm that the file is public before analysis.',
    idle: 'No file loaded. The analysis engine stays unloaded until you choose a file and consent.',
    ready: 'File is ready for local analysis.',
    cleared: 'The temporary database was closed and the local session was cleared from memory.',
    empty: 'No rows to display.',
    errors: {
      invalid_file: 'The file is invalid.',
      invalid_size: 'The file size could not be read.',
      empty_file: 'The file is empty.',
      file_too_large: 'The file exceeds the 16 MiB limit.',
      unsupported_format: 'Only CSV, JSON and Parquet files are supported.',
      private_columns: 'The file was blocked because some column names appear to contain identity, wallet, payment or secret data.',
      private_values: 'The file was blocked because the sample contains an email, wallet address or recognizable access token.',
      too_many_rows: 'The dataset exceeds the local limit of 500,000 rows.',
      engine_timeout: 'Engine startup exceeded its time limit. The Worker was terminated.',
      query_timeout: 'The query exceeded 15 seconds. The analysis session was closed.',
      query_required: 'Enter a query first.',
      query_length: 'The query is empty or exceeds 4,000 characters.',
      query_syntax_blocked: 'Multiple statements and SQL comments are not allowed.',
      select_only: 'Only SELECT queries are allowed.',
      local_data_only: 'The query must read from local_data only.',
      query_shape_blocked: 'JOIN, UNION and WITH are disabled in this version.',
      query_operation_blocked: 'The query contains a mutation, file-reading or external-connection operation.',
      query_failed: 'The query failed. Check SQL syntax and column names.',
      engine_failed: 'DuckDB-Wasm could not start in this browser.',
    },
  };
}

export default function LocalDataLab({ locale }: { locale: AppLocale }) {
  const rtl = locale === 'ar';
  const copy = getMessages(locale);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<LocalEngine | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<LabStatus>('idle');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [message, setMessage] = useState(copy.idle);
  const [columns, setColumns] = useState<string[]>([]);
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [rowCount, setRowCount] = useState<number | null>(null);
  const [query, setQuery] = useState('SELECT * FROM local_data LIMIT 50');
  const [queryRows, setQueryRows] = useState<Array<Record<string, unknown>> | null>(null);
  const [queryColumns, setQueryColumns] = useState<string[]>([]);

  const clearSession = useCallback(async (successMessage?: string, forceStop = false) => {
    const current = engineRef.current;
    engineRef.current = null;
    await disposeEngine(current, forceStop);
    setColumns([]);
    setRows([]);
    setRowCount(null);
    setQueryRows(null);
    setQueryColumns([]);
    setStatus('idle');
    setErrorCode(null);
    setMessage(successMessage ?? copy.cleared);
  }, [copy.cleared]);

  useEffect(() => () => {
    const current = engineRef.current;
    engineRef.current = null;
    void disposeEngine(current, true);
  }, []);

  const initializeEngine = useCallback(async (): Promise<LocalEngine> => {
    if (engineRef.current) return engineRef.current;

    const moduleNamespace = await withTimeout(
      import(/* webpackIgnore: true */ DUCKDB_MODULE_URL) as Promise<DuckDBModule>,
      ENGINE_TIMEOUT_MS,
      'engine_timeout',
    );
    const bundles = moduleNamespace.getJsDelivrBundles();
    const bundle = await withTimeout(moduleNamespace.selectBundle(bundles), ENGINE_TIMEOUT_MS, 'engine_timeout');
    const workerSource = 'importScripts(' + JSON.stringify(bundle.mainWorker) + ');';
    const workerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
    const worker = new Worker(workerUrl);
    const db = new moduleNamespace.AsyncDuckDB(new moduleNamespace.ConsoleLogger(), worker);
    try {
      await withTimeout(db.instantiate(bundle.mainModule, bundle.pthreadWorker), ENGINE_TIMEOUT_MS, 'engine_timeout');
      URL.revokeObjectURL(workerUrl);
      await withTimeout(db.open({
        path: ':memory:',
        maximumThreads: 1,
        query: { castBigIntToDouble: true, castDecimalToDouble: true, queryPollingInterval: 100 },
      }), ENGINE_TIMEOUT_MS, 'engine_timeout');
      const connection = await withTimeout(db.connect(), ENGINE_TIMEOUT_MS, 'engine_timeout');
      const engine = { db, connection, worker, browserFileReader: moduleNamespace.DuckDBDataProtocol.BROWSER_FILEREADER };
      engineRef.current = engine;
      return engine;
    } catch (error) {
      URL.revokeObjectURL(workerUrl);
      await db.terminate().catch(() => undefined);
      worker.terminate();
      throw error;
    }
  }, []);

  const loadFile = async () => {
    setErrorCode(null);
    setQueryRows(null);
    if (!file) {
      setErrorCode('no_file');
      return;
    }
    if (!consent) {
      setErrorCode('waitingConsent');
      return;
    }

    const validation = validateLocalDataFile(file);
    if (!validation.ok) {
      setErrorCode(validation.code ?? 'invalid_file');
      return;
    }

    await clearSession('');
    setStatus('loading');
    setMessage(copy.loading);

    try {
      const engine = await initializeEngine();
      const registeredName = validation.format === 'csv'
        ? 'foresight_local_data.csv'
        : validation.format === 'json'
          ? 'foresight_local_data.json'
          : 'foresight_local_data.parquet';

      await withTimeout(
        engine.db.registerFileHandle(registeredName, file, engine.browserFileReader, true),
        QUERY_TIMEOUT_MS,
        'query_timeout',
      );

      const sourceSql = buildLocalDataSelectSql(validation.format);
      const description = await withTimeout(
        engine.connection.query('DESCRIBE ' + sourceSql),
        QUERY_TIMEOUT_MS,
        'query_timeout',
      );
      const descriptionRows = tableRows(description);
      const detectedColumns = descriptionRows
        .map((row) => String(row.column_name ?? row.columnName ?? ''))
        .filter(Boolean);

      if (findPrivateLocalDataColumns(detectedColumns).length > 0) throw new Error('private_columns');

      const countResult = await withTimeout(
        engine.connection.query('SELECT COUNT(*) AS row_count FROM (' + sourceSql + ') AS public_source'),
        QUERY_TIMEOUT_MS,
        'query_timeout',
      );
      const countRow = tableRows(countResult)[0] ?? {};
      const detectedCount = Number(countRow.row_count ?? Object.values(countRow)[0] ?? 0);
      if (!Number.isSafeInteger(detectedCount) || detectedCount < 0) throw new Error('engine_failed');
      if (detectedCount > MAX_LOCAL_DATA_ROWS) throw new Error('too_many_rows');

      const sampleResult = await withTimeout(
        engine.connection.query('SELECT * FROM (' + sourceSql + ') AS public_sample LIMIT ' + MAX_LOCAL_DATA_PREVIEW_ROWS),
        QUERY_TIMEOUT_MS,
        'query_timeout',
      );
      const previewRows = tableRows(sampleResult);
      if (findPrivateLocalDataValues(previewRows).length > 0) throw new Error('private_values');

      await withTimeout(
        engine.connection.query('CREATE TEMP VIEW local_data AS ' + sourceSql),
        QUERY_TIMEOUT_MS,
        'query_timeout',
      );

      setColumns(detectedColumns);
      setRows(previewRows);
      setRowCount(detectedCount);
      setQuery('SELECT * FROM local_data LIMIT 50');
      setQueryRows(null);
      setMessage(copy.ready);
      setStatus('ready');
    } catch (error) {
      const code = error instanceof Error ? error.message : 'engine_failed';
      const forceStop = code === 'query_timeout' || code === 'engine_timeout';
      await clearSession('', forceStop);
      setErrorCode(code in copy.errors ? code : 'engine_failed');
      setStatus('error');
    }
  };

  const runQuery = async () => {
    setErrorCode(null);
    setStatus('querying');
    setMessage(copy.querying);
    const validation = validateLocalDataQuery(query);
    if (!validation.ok) {
      setErrorCode(validation.code ?? 'query_failed');
      setStatus('ready');
      setMessage(copy.ready);
      return;
    }
    const engine = engineRef.current;
    if (!engine) {
      setErrorCode('engine_failed');
      setStatus('error');
      return;
    }
    try {
      const table = await withTimeout(
        engine.connection.query('SELECT * FROM (' + validation.sql + ') AS local_result LIMIT ' + QUERY_RESULT_LIMIT),
        QUERY_TIMEOUT_MS,
        'query_timeout',
      );
      const resultRows = tableRows(table);
      const resultColumns = table.schema?.fields?.map((field) => field.name) ?? Object.keys(resultRows[0] ?? {});
      if (findPrivateLocalDataColumns(resultColumns).length > 0) {
        setQueryRows(null);
        setErrorCode('private_columns');
      } else if (findPrivateLocalDataValues(resultRows).length > 0) {
        setQueryRows(null);
        setErrorCode('private_values');
      } else {
        setQueryColumns(localDataPreviewColumns(resultColumns, 20));
        setQueryRows(resultRows);
      }
      setStatus('ready');
      setMessage(copy.ready);
    } catch (error) {
      const code = error instanceof Error ? error.message : 'query_failed';
      if (code === 'query_timeout') {
        await clearSession('', true);
        setErrorCode('query_timeout');
        setStatus('error');
      } else {
        setStatus('ready');
        setErrorCode('query_failed');
        setMessage(copy.ready);
      }
    }
  };

  const displayRows = queryRows ?? rows;
  const displayColumns = queryRows ? queryColumns : columns;

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 md:px-8" dir={rtl ? 'rtl' : 'ltr'}>
      <section className="rounded-2xl border border-cyan-500/20 bg-slate-950/80 p-6 text-slate-100 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">Foresight Paths · Browser only</p>
            <h1 className="text-2xl font-bold md:text-3xl">{copy.title}</h1>
            <p className="mt-2 text-sm leading-7 text-slate-300">{copy.subtitle}</p>
          </div>
          <span className="rounded-full border border-cyan-400/30 px-3 py-1 text-xs text-cyan-200">DuckDB-Wasm 1.32.0</span>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-700 bg-slate-900/80 p-5 text-slate-100">
        <h2 className="text-lg font-semibold">{copy.privacyTitle}</h2>
        <p className="text-sm leading-7 text-slate-300">{copy.privacy}</p>
        <label className="flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-950/20 p-4 text-sm leading-6">
          <input type="checkbox" className="mt-1 size-4 accent-cyan-400" checked={consent} disabled={status === 'loading' || status === 'querying'} onChange={(event) => {
              const nextConsent = event.target.checked;
              setConsent(nextConsent);
              if (!nextConsent) void clearSession(copy.idle);
            }} />
          <span>{copy.publicOnly}</span>
        </label>

        <div className="grid gap-3 md:grid-cols-[1fr_auto]">
          <div className="space-y-2">
            <label htmlFor="local-data-file" className="block text-sm font-medium">{copy.choose}</label>
            <input
              ref={fileInputRef}
              id="local-data-file"
              type="file"
              accept=".csv,.json,.parquet"
              disabled={status === 'loading' || status === 'querying'}
              onChange={(event) => {
                const nextFile = event.target.files?.[0] ?? null;
                void clearSession(copy.idle);
                setFile(nextFile);
                setErrorCode(null);
                setStatus('idle');
                setMessage(copy.idle);
              }}
              className="block w-full rounded-xl border border-slate-600 bg-slate-950 p-3 text-sm file:me-3 file:rounded-lg file:border-0 file:bg-cyan-700 file:px-3 file:py-2 file:text-white"
            />
            <p className="text-xs text-slate-400">{copy.maxFile}</p>
            {file ? <p className="text-xs text-slate-300">{copy.selected}: {file.name} · {formatBytes(file.size)}</p> : null}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <button
              type="button"
              onClick={() => void loadFile()}
              disabled={!file || !consent || status === 'loading' || status === 'querying'}
              className="rounded-xl bg-cyan-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-cyan-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copy.load}
            </button>
            <button
              type="button"
              onClick={() => {
                setFile(null);
                setConsent(false);
                if (fileInputRef.current) fileInputRef.current.value = '';
                void clearSession();
              }}
              disabled={status === 'loading' || status === 'querying'}
              className="rounded-xl border border-slate-600 px-4 py-3 text-sm text-slate-200 transition hover:bg-slate-800 disabled:opacity-40"
            >
              {copy.clear}
            </button>
          </div>
        </div>

        <div aria-live="polite" className="rounded-xl border border-slate-700 bg-slate-950/70 p-3 text-sm text-slate-300">
          {status === 'loading' || status === 'querying' ? <span className="me-2 inline-block size-2 animate-pulse rounded-full bg-cyan-400" /> : null}
          {message}
          {errorCode ? (
            <p className="mt-2 text-rose-300">
              {copy.errors[errorCode as keyof typeof copy.errors] ?? (errorCode === 'waitingConsent' ? copy.waitingConsent : errorCode === 'no_file' ? copy.noFile : copy.errors.engine_failed)}
            </p>
          ) : null}
        </div>
      </section>

      {status === 'ready' ? (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-700 bg-slate-900 p-4">
              <p className="text-xs text-slate-400">{copy.rows}</p>
              <p className="mt-1 text-2xl font-bold text-cyan-200">{(rowCount ?? 0).toLocaleString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale)}</p>
            </div>
            <div className="rounded-xl border border-slate-700 bg-slate-900 p-4 sm:col-span-2">
              <p className="text-xs text-slate-400">{copy.columns}</p>
              <p className="mt-1 break-words text-sm text-slate-200">{columns.join(' · ')}</p>
            </div>
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-700 bg-slate-900/80 p-5 text-slate-100">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">{copy.queryTitle}</h2>
              <span className="text-xs text-slate-400">15s · 50 rows</span>
            </div>
            <p className="text-sm text-slate-400">{copy.queryHint}</p>
            <textarea
              value={query}
              onChange={(event) => setQuery(event.target.value.slice(0, QUERY_TEXT_LIMIT))}
              rows={4}
              spellCheck={false}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-sm text-emerald-100 outline-none focus:border-cyan-500"
            />
            <button type="button" onClick={() => void runQuery()} className="rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-40">
              {copy.runQuery}
            </button>
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-700 bg-slate-900/80 p-5 text-slate-100">
            <h2 className="text-lg font-semibold">{copy.results}</h2>
            {displayRows.length === 0 ? <p className="text-sm text-slate-400">{copy.empty}</p> : (
              <div className="overflow-x-auto rounded-xl border border-slate-700">
                <table className="min-w-full border-collapse text-start text-xs">
                  <thead className="bg-slate-800 text-cyan-100">
                    <tr>{displayColumns.map((column) => <th key={column} className="whitespace-nowrap px-3 py-2 text-start font-semibold">{column}</th>)}</tr>
                  </thead>
                  <tbody>
                    {displayRows.map((row, index) => (
                      <tr key={index} className="border-t border-slate-800 odd:bg-slate-950/60">
                        {displayColumns.map((column) => (
                          <td key={column} className="max-w-xs truncate px-3 py-2 text-slate-200" title={String(row[column] ?? '')}>
                            {row[column] === null || row[column] === undefined ? '—' : String(row[column])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-slate-500">{copy.preview}</p>
          </section>
        </>
      ) : null}
    </main>
  );
}
