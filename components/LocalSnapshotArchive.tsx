'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, Clock3, Download, LoaderCircle, ShieldCheck, Trash2 } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import {
  deletePublicSnapshot,
  clearPublicSnapshots,
  listPublicSnapshots,
  savePublicSnapshot,
  getPublicSnapshot,
  comparePublicSnapshotRows,
  buildPublicSnapshotComparisonMarkdown,
  MAX_PUBLIC_SNAPSHOT_COMPARE_ROWS,
  MAX_PUBLIC_SNAPSHOT_TOTAL_BYTES,
  MAX_PUBLIC_SNAPSHOTS,
} from '@/lib/public-snapshot-archive.mjs';
import {
  findPrivateLocalDataColumns,
  findPrivateLocalDataValues,
  getLocalDataFormat,
  MAX_LOCAL_DATA_ROWS,
} from '@/lib/local-data-lab.mjs';

const DUCKDB_MODULE_URL = 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.32.0/+esm';
const ENGINE_TIMEOUT_MS = 45_000;
const QUERY_TIMEOUT_MS = 15_000;
const MAX_SAMPLE_ROWS = 50;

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
type DuckDBEngine = { db: DuckDBInstance; connection: DuckDBConnection; worker: Worker; browserFileReader: number };
type PublicSnapshotRecord = {
  id: string;
  label: string;
  fileName: string;
  format: 'csv' | 'json' | 'parquet';
  sizeBytes: number;
  capturedAt: string;
  sourceAsOf: string | null;
  sha256: string;
  rowCount: number | null;
  columns: string[];
  blob?: Blob;
};
type PublicSnapshotSummary = Omit<PublicSnapshotRecord, 'blob'>;
type SnapshotInspection = { rowCount: number; columns: string[]; rows?: Array<Record<string, unknown>> };
type ComparisonView = {
  older: PublicSnapshotRecord;
  newer: PublicSnapshotRecord;
  comparison: ReturnType<typeof comparePublicSnapshotRows>;
};

function tableRows(table: DuckDBTable): Array<Record<string, unknown>> {
  return table.toArray().map(row => typeof row.toJSON === 'function' ? row.toJSON() : row);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: number | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) window.clearTimeout(timer);
  });
}

function buildSnapshotSql(format: string, internalName: string): string {
  if (!/^foresight_snapshot_[a-f0-9]+\.(csv|json|parquet)$/i.test(internalName)) {
    throw new Error('snapshot_internal_name_invalid');
  }
  switch (format) {
    case 'csv':
      return "SELECT * FROM read_csv_auto('" + internalName + "', header = true, sample_size = 1000)";
    case 'json':
      return "SELECT * FROM read_json_auto('" + internalName + "')";
    case 'parquet':
      return "SELECT * FROM read_parquet('" + internalName + "')";
    default:
      throw new Error('unsupported_format');
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return String(bytes) + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

async function sha256Hex(blob: Blob): Promise<string> {
  if (!window.crypto?.subtle) throw new Error('snapshot_crypto_unavailable');
  const digest = await window.crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function fileFromSnapshot(record: PublicSnapshotRecord & { blob: Blob }): File {
  return new File([record.blob], record.fileName, {
    type: record.blob.type || 'application/octet-stream',
    lastModified: Date.parse(record.capturedAt) || Date.now(),
  });
}

function formatDate(value: string | null | undefined, locale: string): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale);
}

function errorMessage(error: unknown, ar: boolean): string {
  const code = error instanceof Error ? error.message : '';
  const messages: Record<string, { ar: string; en: string }> = {
    snapshot_indexeddb_unavailable: { ar: 'هذا المتصفح لا يوفّر IndexedDB لحفظ اللقطات محليًا.', en: 'IndexedDB is unavailable in this browser.' },
    snapshot_crypto_unavailable: { ar: 'لا يمكن حساب بصمة SHA-256 في هذا المتصفح.', en: 'SHA-256 is unavailable in this browser.' },
    snapshot_archive_count_limit: { ar: 'وصل الأرشيف إلى حد 3 لقطات. احذف لقطة قديمة أولًا.', en: 'The archive is full (3 snapshots). Delete an older snapshot first.' },
    snapshot_archive_storage_limit: { ar: 'وصل الأرشيف إلى حد 24 MiB. احذف لقطة قديمة أولًا.', en: 'The archive reached its 24 MiB storage limit. Delete an older snapshot first.' },
    snapshot_file_too_large: { ar: 'الحد الأقصى لكل لقطة 8 MiB.', en: 'Each snapshot is limited to 8 MiB.' },
    unsupported_format: { ar: 'الصيغ المدعومة فقط CSV وJSON وParquet.', en: 'Only CSV, JSON and Parquet files are supported.' },
    snapshot_missing: { ar: 'لم تعد إحدى اللقطات موجودة في الأرشيف.', en: 'One of the selected snapshots is no longer in the archive.' },
    snapshot_label_invalid: { ar: 'أدخل اسمًا للّقطة لا يتجاوز 80 حرفًا.', en: 'Enter a snapshot label up to 80 characters.' },
    snapshot_as_of_invalid: { ar: 'تاريخ المصدر المدخل غير صالح.', en: 'The declared source date is invalid.' },
    snapshot_compare_row_limit: { ar: 'تتجاوز إحدى اللقطتين حد المقارنة المحلي البالغ 25,000 صف.', en: 'One snapshot exceeds the local comparison limit of 25,000 rows.' },
    private_columns: { ar: 'تم رفض اللقطة بسبب أعمدة قد تحتوي على هوية أو محفظة أو دفعات أو أسرار.', en: 'The snapshot was blocked because some columns appear to contain identity, wallet, payment or secret data.' },
    private_values: { ar: 'تم رفض اللقطة لأن عينة البيانات تحتوي على بريد أو عنوان محفظة أو رمز وصول واضح.', en: 'The snapshot was blocked because the sample contains an email, wallet address or recognizable access token.' },
    snapshot_checksum_mismatch: { ar: 'فشلت مطابقة SHA-256. قد يكون ملف اللقطة قد تغير؛ لم تتم المقارنة.', en: 'SHA-256 verification failed. The snapshot file may have changed; comparison was stopped.' },
    engine_timeout: { ar: 'تجاوز محرك التحليل مهلة التهيئة.', en: 'The DuckDB engine initialization timed out.' },
    query_timeout: { ar: 'تجاوزت عملية تحليل اللقطة مهلة 15 ثانية.', en: 'Snapshot analysis exceeded the 15-second time limit.' },
    too_many_rows: { ar: 'تتجاوز اللقطة حد الاستيراد البالغ 500,000 صف.', en: 'The snapshot exceeds the 500,000-row import limit.' },
    engine_failed: { ar: 'تعذر تحليل الملف المحلي.', en: 'The local file could not be analyzed.' },
  };
  return messages[code]?.[ar ? 'ar' : 'en'] ?? (ar ? 'تعذر إكمال العملية. تحقق من الملف والمساحة المتاحة.' : 'The operation failed. Check the file and available browser storage.');
}

export default function LocalSnapshotArchive({ locale }: { locale: AppLocale }) {
  const ar = locale === 'ar';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const operationCounter = useRef(0);
  const [file, setFile] = useState<File | null>(null);
  const [label, setLabel] = useState('');
  const [sourceAsOf, setSourceAsOf] = useState('');
  const [consent, setConsent] = useState(false);
  const [snapshots, setSnapshots] = useState<PublicSnapshotSummary[]>([]);
  const [olderId, setOlderId] = useState('');
  const [newerId, setNewerId] = useState('');
  const [saving, setSaving] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [comparisonView, setComparisonView] = useState<ComparisonView | null>(null);

  const copy = ar ? {
    title: 'أرشيف اللقطات الزمنية المحلي',
    subtitle: 'احفظ نسخًا عامة مختارة على هذا الجهاز، ثم قارن محتواها لاحقًا دون إرسال الملفات إلى الخادم.',
    privacyTitle: 'حدود الخصوصية والتخزين',
    privacy: 'تُحفظ الملفات في IndexedDB على هذا المتصفح فقط. لا تُرسل اللقطات أو المقارنة إلى Foresight أو خدمة قاعدة بياناتها (Supabase) أو شبكة توصيلها (Cloudflare). يقتصر الأرشيف على 3 لقطات، 8 MiB لكل ملف و24 MiB إجمالًا. قد يمسح المتصفح هذا التخزين؛ احتفظ بنسخك الأصلية.',
    publicOnly: 'أؤكد أن الملف المحدد بيانات عامة فقط، ولا يحتوي على بيانات شخصية أو معرف Pioneer أو محفظة أو مدفوعات أو أسرار.',
    choose: 'اختر CSV أو JSON أو Parquet',
    label: 'اسم اللقطة',
    labelPlaceholder: 'مثل: نشرة الأخبار — نهاية اليوم',
    asOf: 'تاريخ المصدر المعلن (اختياري)',
    asOfHelp: 'هذا التاريخ يصرّح به المستخدم ولا يتم التحقق منه مستقلًا. وقت الالتقاط الفعلي وبصمة الملف يُسجّلان تلقائيًا.',
    save: 'فحص وحفظ على هذا الجهاز',
    saving: 'جارٍ فحص الملف وحفظه…',
    archive: 'اللقطات المحفوظة على هذا الجهاز',
    empty: 'لم تحفظ أي لقطة بعد.',
    captured: 'وقت الالتقاط المحلي',
    file: 'الملف',
    size: 'الحجم',
    rows: 'الصفوف',
    sha: 'SHA-256',
    declared: 'المصدر حسب التاريخ المعلن',
    delete: 'حذف',
    clearAll: 'مسح الأرشيف كاملًا',
    older: 'اللقطة الأقدم',
    newer: 'اللقطة الأحدث',
    compare: 'مقارنة اللقطتين',
    comparing: 'جارٍ التحقق والمقارنة…',
    compareLimits: 'تُقارن حتى 25,000 صف لكل لقطة. المطابقة حسب محتوى الصف الكامل، وليس حسب معرف أعمال مضمون.',
    report: 'تنزيل تقرير المقارنة Markdown',
    added: 'صفوف مضافة',
    removed: 'صفوف محذوفة',
    unchanged: 'صفوف متطابقة',
    addedColumns: 'أعمدة جديدة',
    removedColumns: 'أعمدة محذوفة',
    noSelection: 'احفظ لقطتين على الأقل لبدء المقارنة.',
    clearResult: 'مسح نتيجة المقارنة',
    privacyNote: 'فحص أسماء الأعمدة وعينة من 50 صفًا يكتشف بعض البيانات الحساسة الواضحة فقط؛ وهو ليس ضمانًا شاملًا لإزالة البيانات الحساسة.',
  } : {
    title: 'Browser-local snapshot time travel',
    subtitle: 'Save public snapshots on this device and compare their contents later without sending files to a server.',
    privacyTitle: 'Privacy and storage boundaries',
    privacy: 'Files are stored in this browser only using IndexedDB. Snapshots and comparisons are never sent to Foresight, its database service (Supabase) or its delivery network (Cloudflare). The archive holds up to 3 snapshots, 8 MiB per file and 24 MiB total. Browsers may clear local storage; keep your original files.',
    publicOnly: 'I confirm this selected file contains public data only, with no personal information, Pioneer identifiers, wallets, payments or secrets.',
    choose: 'Choose CSV, JSON or Parquet',
    label: 'Snapshot label',
    labelPlaceholder: 'e.g. News feed — end of day',
    asOf: 'Declared source as-of (optional)',
    asOfHelp: 'This date is user-declared and not independently verified. The actual local capture time and file checksum are recorded automatically.',
    save: 'Inspect and save on this device',
    saving: 'Inspecting and saving locally…',
    archive: 'Snapshots saved on this device',
    empty: 'No snapshots have been saved yet.',
    captured: 'Local capture time',
    file: 'File',
    size: 'Size',
    rows: 'Rows',
    sha: 'SHA-256',
    declared: 'Declared source date',
    delete: 'Delete',
    clearAll: 'Clear entire archive',
    older: 'Older snapshot',
    newer: 'Newer snapshot',
    compare: 'Compare snapshots',
    comparing: 'Verifying and comparing…',
    compareLimits: 'Up to 25,000 rows per snapshot. Rows are matched by complete row content, not a guaranteed business key.',
    report: 'Download Markdown comparison report',
    added: 'Rows added',
    removed: 'Rows removed',
    unchanged: 'Rows unchanged',
    addedColumns: 'Columns added',
    removedColumns: 'Columns removed',
    noSelection: 'Save at least two snapshots to compare them.',
    clearResult: 'Clear comparison result',
    privacyNote: 'Header checks and a 50-row sample detect only some obvious sensitive data; they are not comprehensive data-loss prevention.',
  };

  const refreshSnapshots = useCallback(async () => {
    try {
      const entries = await listPublicSnapshots() as PublicSnapshotSummary[];
      if (!mountedRef.current) return;
      setSnapshots(entries);
      setOlderId(current => entries.some(item => item.id === current) ? current : (entries[entries.length - 1]?.id ?? ''));
      setNewerId(current => entries.some(item => item.id === current) ? current : (entries[0]?.id ?? ''));
      setError('');
    } catch (caught) {
      if (mountedRef.current) setError(errorMessage(caught, ar));
    }
  }, [ar]);

  useEffect(() => {
    let cancelled = false;
    mountedRef.current = true;
    void listPublicSnapshots().then((entries: PublicSnapshotSummary[]) => {
      if (cancelled || !mountedRef.current) return;
      setSnapshots(entries);
      setOlderId(current => entries.some(item => item.id === current) ? current : (entries[entries.length - 1]?.id ?? ''));
      setNewerId(current => entries.some(item => item.id === current) ? current : (entries[0]?.id ?? ''));
      setError('');
    }).catch(caught => {
      if (!cancelled && mountedRef.current) setError(errorMessage(caught, ar));
    });
    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, [ar]);

  async function withDuckDB<T>(task: (engine: DuckDBEngine) => Promise<T>): Promise<T> {
    let worker: Worker | null = null;
    let database: DuckDBInstance | null = null;
    let connection: DuckDBConnection | null = null;
    let workerUrl: string | null = null;
    try {
      const moduleNamespace = await withTimeout(
        import(/* webpackIgnore: true */ DUCKDB_MODULE_URL) as Promise<DuckDBModule>,
        ENGINE_TIMEOUT_MS,
        'engine_timeout',
      );
      const bundle = await withTimeout(moduleNamespace.selectBundle(moduleNamespace.getJsDelivrBundles()), ENGINE_TIMEOUT_MS, 'engine_timeout');
      const workerSource = 'importScripts(' + JSON.stringify(bundle.mainWorker) + ');';
      workerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
      worker = new Worker(workerUrl);
      database = new moduleNamespace.AsyncDuckDB(new moduleNamespace.ConsoleLogger(), worker);
      await withTimeout(database.instantiate(bundle.mainModule, bundle.pthreadWorker), ENGINE_TIMEOUT_MS, 'engine_timeout');
      URL.revokeObjectURL(workerUrl);
      workerUrl = null;
      await withTimeout(database.open({
        path: ':memory:',
        maximumThreads: 1,
        query: { castBigIntToDouble: true, castDecimalToDouble: true, queryPollingInterval: 100 },
      }), ENGINE_TIMEOUT_MS, 'engine_timeout');
      connection = await withTimeout(database.connect(), ENGINE_TIMEOUT_MS, 'engine_timeout');
      const engine = { db: database, connection, worker, browserFileReader: moduleNamespace.DuckDBDataProtocol.BROWSER_FILEREADER };
      return await task(engine);
    } finally {
      if (workerUrl) URL.revokeObjectURL(workerUrl);
      try { await connection?.close(); } catch { /* best-effort cleanup */ }
      try { await database?.terminate(); } catch { /* best-effort cleanup */ }
      try { worker?.terminate(); } catch { /* best-effort cleanup */ }
    }
  }

  async function inspectSnapshotFile(
    engine: DuckDBEngine,
    selectedFile: File,
    includeRows: boolean,
  ): Promise<SnapshotInspection> {
    const format = getLocalDataFormat(selectedFile.name);
    if (!format) throw new Error('unsupported_format');
    const randomBytes = window.crypto.getRandomValues(new Uint8Array(8));
    const nonce = Array.from(randomBytes, byte => byte.toString(16).padStart(2, '0')).join('') + (++operationCounter.current).toString(16);
    const internalName = 'foresight_snapshot_' + nonce + '.' + format;
    await withTimeout(
      engine.db.registerFileHandle(internalName, selectedFile, engine.browserFileReader, true),
      QUERY_TIMEOUT_MS,
      'query_timeout',
    );
    const readSql = buildSnapshotSql(format, internalName);

    const describe = await withTimeout(engine.connection.query('DESCRIBE ' + readSql), QUERY_TIMEOUT_MS, 'query_timeout');
    const columns = tableRows(describe)
      .map(row => String(row.column_name ?? row.columnName ?? ''))
      .filter(Boolean);
    if (findPrivateLocalDataColumns(columns).length > 0) throw new Error('private_columns');

    const countResult = await withTimeout(
      engine.connection.query('SELECT COUNT(*) AS row_count FROM (' + readSql + ') AS snapshot_count'),
      QUERY_TIMEOUT_MS,
      'query_timeout',
    );
    const countRow = tableRows(countResult)[0] ?? {};
    const rowCount = Number(countRow.row_count ?? Object.values(countRow)[0] ?? 0);
    if (!Number.isSafeInteger(rowCount) || rowCount < 0) throw new Error('engine_failed');
    if (rowCount > MAX_LOCAL_DATA_ROWS) throw new Error('too_many_rows');

    const sampleResult = await withTimeout(
      engine.connection.query('SELECT * FROM (' + readSql + ') AS snapshot_sample LIMIT ' + MAX_SAMPLE_ROWS),
      QUERY_TIMEOUT_MS,
      'query_timeout',
    );
    if (findPrivateLocalDataValues(tableRows(sampleResult)).length > 0) throw new Error('private_values');

    if (!includeRows) return { rowCount, columns };

    if (rowCount > MAX_PUBLIC_SNAPSHOT_COMPARE_ROWS) throw new Error('snapshot_compare_row_limit');
    const dataResult = await withTimeout(
      engine.connection.query('SELECT * FROM (' + readSql + ') AS snapshot_rows LIMIT ' + (MAX_PUBLIC_SNAPSHOT_COMPARE_ROWS + 1)),
      QUERY_TIMEOUT_MS,
      'query_timeout',
    );
    const rows = tableRows(dataResult);
    if (rows.length > MAX_PUBLIC_SNAPSHOT_COMPARE_ROWS) throw new Error('snapshot_compare_row_limit');
    return { rowCount, columns, rows };
  }

  async function saveSnapshot() {
    setError('');
    setNotice('');
    setComparisonView(null);
    if (!file) {
      setError(ar ? 'اختر ملفًا أولًا.' : 'Choose a file first.');
      return;
    }
    if (!consent) {
      setError(ar ? 'أكد أن الملف يحتوي على بيانات عامة فقط.' : 'Confirm that the file contains public data only.');
      return;
    }
    setSaving(true);
    try {
      const inspected = await withDuckDB(engine => inspectSnapshotFile(engine, file, false));
      const saved = await savePublicSnapshot(file, {
        label,
        sourceAsOf,
        rowCount: inspected.rowCount,
        columns: inspected.columns,
      });
      await refreshSnapshots();
      setNotice((ar ? 'حُفظت اللقطة محليًا. SHA-256: ' : 'Snapshot saved locally. SHA-256: ') + saved.sha256);
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setConsent(false);
    } catch (caught) {
      setError(errorMessage(caught, ar));
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }

  async function removeSnapshot(id: string) {
    setError('');
    setNotice('');
    try {
      await deletePublicSnapshot(id);
      setComparisonView(null);
      await refreshSnapshots();
      setNotice(ar ? 'حُذفت اللقطة من هذا الجهاز.' : 'Snapshot deleted from this device.');
    } catch (caught) {
      setError(errorMessage(caught, ar));
    }
  }

  async function clearArchive() {
    setError('');
    setNotice('');
    try {
      await clearPublicSnapshots();
      setComparisonView(null);
      await refreshSnapshots();
      setNotice(ar ? 'تم مسح كل اللقطات المحلية من هذا الجهاز.' : 'All local snapshots were cleared from this device.');
    } catch (caught) {
      setError(errorMessage(caught, ar));
    }
  }

  async function compareSnapshots() {
    setError('');
    setNotice('');
    setComparisonView(null);
    if (!olderId || !newerId || olderId === newerId) {
      setError(ar ? 'اختر لقطتين مختلفتين.' : 'Choose two different snapshots.');
      return;
    }
    setComparing(true);
    try {
      const olderRecord = await getPublicSnapshot(olderId);
      const newerRecord = await getPublicSnapshot(newerId);
      if (!olderRecord?.blob || !newerRecord?.blob) throw new Error('snapshot_missing');
      const [olderHash, newerHash] = await Promise.all([sha256Hex(olderRecord.blob), sha256Hex(newerRecord.blob)]);
      if (olderHash !== olderRecord.sha256 || newerHash !== newerRecord.sha256) throw new Error('snapshot_checksum_mismatch');

      const comparison = await withDuckDB(async engine => {
        const olderFile = fileFromSnapshot(olderRecord);
        const newerFile = fileFromSnapshot(newerRecord);
        const older = await inspectSnapshotFile(engine, olderFile, true);
        const newer = await inspectSnapshotFile(engine, newerFile, true);
        return comparePublicSnapshotRows({
          olderRows: older.rows ?? [],
          newerRows: newer.rows ?? [],
          olderColumns: older.columns,
          newerColumns: newer.columns,
        });
      });
      setComparisonView({ older: olderRecord, newer: newerRecord, comparison });
      setNotice(ar ? 'اكتملت المقارنة محليًا. لم يتم إرسال ملفات أو صفوف إلى الخادم.' : 'Local comparison complete. No files or rows were sent to a server.');
    } catch (caught) {
      setError(errorMessage(caught, ar));
    } finally {
      if (mountedRef.current) setComparing(false);
    }
  }

  function downloadReport() {
    if (!comparisonView) return;
    const markdown = buildPublicSnapshotComparisonMarkdown(comparisonView);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'foresight-public-snapshot-comparison.md';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="space-y-5 rounded-2xl border border-violet-300/20 bg-[#090F1D] p-5 text-slate-100 sm:p-6" dir={ar ? 'rtl' : 'ltr'}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-300/20 bg-violet-300/[0.07] text-violet-100">
            <Archive className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-white">{copy.title}</h2>
            <p className="mt-1 max-w-3xl text-xs leading-6 text-slate-400">{copy.subtitle}</p>
          </div>
        </div>
        <span className="rounded-full border border-violet-300/25 px-2.5 py-1 text-[10px] font-semibold text-violet-100">
          {snapshots.length}/{MAX_PUBLIC_SNAPSHOTS} · {formatBytes(snapshots.reduce((sum, item) => sum + item.sizeBytes, 0))}/{formatBytes(MAX_PUBLIC_SNAPSHOT_TOTAL_BYTES)}
        </span>
      </header>

      <div className="rounded-xl border border-emerald-300/15 bg-emerald-300/[0.035] p-4">
        <div className="flex items-center gap-2 text-xs font-bold text-emerald-100">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          {copy.privacyTitle}
        </div>
        <p className="mt-2 text-xs leading-6 text-slate-400">{copy.privacy}</p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor="snapshot-file" className="block text-xs font-semibold text-slate-200">{copy.choose}</label>
          <input
            ref={fileInputRef}
            id="snapshot-file"
            type="file"
            accept=".csv,.json,.parquet"
            disabled={saving || comparing || snapshots.length >= MAX_PUBLIC_SNAPSHOTS}
            onChange={event => {
              const selected = event.currentTarget.files?.[0] ?? null;
              setFile(selected);
              if (selected && !label.trim()) setLabel(selected.name.replace(/\.[^.]+$/, ''));
              setError('');
              setNotice('');
            }}
            className="block w-full rounded-lg border border-white/10 bg-slate-950 p-2.5 text-xs file:me-3 file:rounded-md file:border-0 file:bg-violet-700 file:px-3 file:py-2 file:text-white"
          />
          {file ? <p className="text-[11px] text-slate-400">{file.name} · {formatBytes(file.size)}</p> : null}
        </div>
        <div className="space-y-2">
          <label htmlFor="snapshot-label" className="block text-xs font-semibold text-slate-200">{copy.label}</label>
          <input
            id="snapshot-label"
            value={label}
            maxLength={80}
            onChange={event => setLabel(event.target.value)}
            placeholder={copy.labelPlaceholder}
            disabled={saving || comparing}
            className="w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2.5 text-xs text-white outline-none focus:border-violet-300/50"
          />
          <label htmlFor="snapshot-as-of" className="block text-xs font-semibold text-slate-200">{copy.asOf}</label>
          <input
            id="snapshot-as-of"
            type="datetime-local"
            value={sourceAsOf}
            onChange={event => setSourceAsOf(event.target.value)}
            disabled={saving || comparing}
            className="w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2.5 text-xs text-white outline-none focus:border-violet-300/50"
          />
          <p className="text-[10px] leading-5 text-slate-500">{copy.asOfHelp}</p>
        </div>
      </div>

      <label className="flex items-start gap-3 rounded-xl border border-amber-300/20 bg-amber-300/[0.04] p-3 text-xs leading-5 text-amber-50">
        <input
          type="checkbox"
          checked={consent}
          onChange={event => setConsent(event.target.checked)}
          disabled={saving || comparing}
          className="mt-1 size-4 accent-violet-400"
        />
        <span>{copy.publicOnly}</span>
      </label>
      <p className="text-[10px] leading-5 text-slate-500">{copy.privacyNote}</p>

      <button
        type="button"
        onClick={() => void saveSnapshot()}
        disabled={!file || !consent || !label.trim() || saving || comparing || snapshots.length >= MAX_PUBLIC_SNAPSHOTS}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-violet-200/25 bg-violet-300/[0.09] px-4 text-xs font-bold text-violet-100 hover:bg-violet-300/[0.15] disabled:cursor-not-allowed disabled:opacity-40"
      >
        {saving ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Clock3 className="h-4 w-4" aria-hidden="true" />}
        {saving ? copy.saving : copy.save}
      </button>

      {error ? <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-300/[0.04] p-3 text-xs text-rose-100">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-cyan-300/15 bg-cyan-300/[0.04] p-3 text-xs text-cyan-100 break-all">{notice}</p> : null}

      <div className="space-y-3 border-t border-white/10 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">{copy.archive}</h3>
          <button
            type="button"
            onClick={() => void clearArchive()}
            disabled={saving || comparing || snapshots.length === 0}
            className="min-h-8 rounded-lg border border-rose-300/15 px-3 text-[10px] font-semibold text-rose-100 hover:bg-rose-300/[0.05] disabled:opacity-40"
          >
            {copy.clearAll}
          </button>
        </div>
        {snapshots.length === 0 ? <p className="text-xs text-slate-500">{copy.empty}</p> : (
          <div className="space-y-2">
            {snapshots.map(snapshot => (
              <article key={snapshot.id} className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words text-xs font-semibold text-violet-100">{snapshot.label}</p>
                    <p className="mt-1 break-all text-[10px] text-slate-400">{copy.file}: {snapshot.fileName} · {formatBytes(snapshot.sizeBytes)} · {copy.rows}: {snapshot.rowCount?.toLocaleString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale) ?? '—'}</p>
                    <p className="mt-1 text-[10px] text-slate-500">{copy.captured}: {formatDate(snapshot.capturedAt, locale)}</p>
                    <p className="mt-1 text-[10px] text-slate-500">{copy.declared}: {formatDate(snapshot.sourceAsOf, locale)}</p>
                    <p className="mt-1 break-all font-mono text-[9px] text-slate-600">{copy.sha}: {snapshot.sha256}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeSnapshot(snapshot.id)}
                    disabled={saving || comparing}
                    aria-label={copy.delete + ' ' + snapshot.label}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-rose-300/15 px-3 text-[10px] font-semibold text-rose-100 hover:bg-rose-300/[0.06] disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {copy.delete}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {snapshots.length >= 2 ? (
        <div className="space-y-3 border-t border-white/10 pt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="snapshot-older" className="block text-xs font-semibold text-slate-300">{copy.older}</label>
              <select id="snapshot-older" value={olderId} onChange={event => setOlderId(event.target.value)} disabled={saving || comparing} className="w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2.5 text-xs text-white">
                {snapshots.map(item => <option key={item.id} value={item.id}>{item.label} · {formatDate(item.capturedAt, locale)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="snapshot-newer" className="block text-xs font-semibold text-slate-300">{copy.newer}</label>
              <select id="snapshot-newer" value={newerId} onChange={event => setNewerId(event.target.value)} disabled={saving || comparing} className="w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2.5 text-xs text-white">
                {snapshots.map(item => <option key={item.id} value={item.id}>{item.label} · {formatDate(item.capturedAt, locale)}</option>)}
              </select>
            </div>
          </div>
          <p className="text-[10px] leading-5 text-slate-500">{copy.compareLimits}</p>
          <button
            type="button"
            onClick={() => void compareSnapshots()}
            disabled={saving || comparing || !olderId || !newerId || olderId === newerId}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-cyan-200/25 bg-cyan-200/[0.07] px-4 text-xs font-bold text-cyan-100 hover:bg-cyan-200/[0.12] disabled:opacity-40"
          >
            {comparing ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Clock3 className="h-4 w-4" aria-hidden="true" />}
            {comparing ? copy.comparing : copy.compare}
          </button>
        </div>
      ) : <p className="border-t border-white/10 pt-4 text-xs text-slate-500">{copy.noSelection}</p>}

      {comparisonView ? (
        <div className="space-y-4 rounded-xl border border-cyan-200/15 bg-cyan-200/[0.03] p-4">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-white/10 p-3">
              <p className="text-[10px] text-slate-400">{copy.unchanged}</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-100">{comparisonView.comparison.unchangedRows.toLocaleString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale)}</p>
            </div>
            <div className="rounded-lg border border-emerald-200/15 p-3">
              <p className="text-[10px] text-emerald-200">{copy.added}</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-emerald-100">{comparisonView.comparison.addedRows.toLocaleString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale)}</p>
            </div>
            <div className="rounded-lg border border-rose-200/15 p-3">
              <p className="text-[10px] text-rose-200">{copy.removed}</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-rose-100">{comparisonView.comparison.removedRows.toLocaleString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale)}</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-[10px] font-semibold text-slate-300">{copy.addedColumns}</p>
              <p className="text-xs text-emerald-100">{comparisonView.comparison.addedColumns.join(', ') || '—'}</p>
            </div>
            <div>
              <p className="mb-1 text-[10px] font-semibold text-slate-300">{copy.removedColumns}</p>
              <p className="text-xs text-rose-100">{comparisonView.comparison.removedColumns.join(', ') || '—'}</p>
            </div>
          </div>
          <button type="button" onClick={downloadReport} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-xs font-semibold text-slate-200 hover:bg-white/[0.04]">
            <Download className="h-4 w-4" aria-hidden="true" />
            {copy.report}
          </button>
          <button type="button" onClick={() => setComparisonView(null)} className="ms-2 min-h-10 rounded-lg px-3 text-xs text-slate-500 hover:text-slate-200">{copy.clearResult}</button>
        </div>
      ) : null}
    </section>
  );
}
