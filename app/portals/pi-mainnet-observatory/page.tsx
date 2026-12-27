'use client';

import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Activity, ArrowUpRight, Blocks, RefreshCw, ShieldCheck } from 'lucide-react';
import GatewayNavigation from '@/components/GatewayNavigation';
import PiTransactionFlowGraph from '@/components/observatory/PiTransactionFlowGraph';
import { buildPiMainnetNetworkInsights } from '@/lib/pi-mainnet-network-insights.mjs';
import PiPublicWalletActivity from '@/components/observatory/PiPublicWalletActivity';
import { getServerLocaleSnapshot, getStoredLocaleSnapshot, subscribeToLocale } from '@/lib/i18n';
import { subscribeToObservatoryRealtime } from '@/lib/observatory/realtime-subscription';

type Row = Record<string, unknown>;
type Data = { overview?: Row[]; windows?: Row[]; recent?: Row[]; flow?: Row[]; verifiedAppReceipts?: Row[]; indexer?: Row[] };
type D1IndexerHeartbeat = {
  status: 'idle' | 'healthy' | 'partial' | 'error';
  lastAttemptedAtUtc: string | null;
  lastSuccessfulAtUtc: string | null;
  recordsScanned: number;
  recordsVerified: number;
  lastLedgerSequence: number;
  lastErrorCode: string | null;
};
type PublicNetworkInsights = {
  velocity: Array<{ window: string; minutes: number | null; operations: number; payments: number; nativePaymentVolume: number; uniqueSenders: number; uniqueReceivers: number; operationsPerMinute: number | null; paymentsPerMinute: number | null; nativeVolumePerMinute: number | null }>;
  shortWindowMomentumPct: number | null;
  recentOperationLayers: Array<{ id: string; count: number; percentage: number }>;
  nodeSample: { flowRecords: number; uniqueSenders: number; uniqueReceivers: number; uniqueNodes: number; scope: string };
  coverage: { recentOperationRecords: number; flowRecords: number; completeHistoricalArchive: false; note: string };
  report: Record<string, unknown>;
};
type DataFreshness = { status?: 'fresh' | 'stale' | 'partial' | 'unknown'; sourceLastSyncedAtUtc?: string | null; sourceAgeSeconds?: number | null; cacheMaxAgeSeconds?: number; staleWhileRevalidateSeconds?: number };
type Payload = {
  status?: string;
  network?: string;
  fetchedAtUtc?: string;
  data?: Data;
  unavailable?: string[];
  deferred?: string[];
  dataFreshness?: DataFreshness;
  networkInsights?: PublicNetworkInsights;
  chainEvidence?: { indexerStatus?: D1IndexerHeartbeat | null };
};
const TEXT = {
  en: {
    title: 'Pi Mainnet Chain Observatory', subtitle: 'Public ledger ingestion and source-attributed transaction-flow analytics.',
    refresh: 'Refresh network data', loading: 'Loading Mainnet activity…', unavailable: 'Indexed chain data is currently unavailable.', refreshDelayed: 'The latest refresh failed; showing the last successful snapshot.',
    connected: 'Indexer connected', awaiting: 'Waiting for the first indexer cycle', partial: 'Partially available',
    latest: 'Latest indexed ledger', protocol: 'Protocol', tx: 'Transactions · 24h', ops: 'Operations · 24h',
    volume: 'Native payment volume · 24h', last: 'Latest indexed activity', windows: 'Activity windows',
    payments: 'Payments', senders: 'Unique senders', receivers: 'Unique receivers', recent: 'Recent on-chain operations',
    operation: 'Operation', amount: 'Amount', ledger: 'Ledger', accounts: 'Public accounts',
    none: 'No indexed records yet.',
    safeguards: 'Execution boundaries', signing: 'No wallet signing or transaction submission',
    contracts: 'No smart-contract deployment', agents: 'No autonomous agent execution',
    coverage: 'The first sync seeds a recent window, then follows new ledger activity. It is not a complete historical archive.',
    note: 'These indicators summarize public indexed data and bounded samples; they are not a complete historical archive or permission to execute transactions.',
    velocity: 'Network velocity and pace', operationsPerMinute: 'Operations / min · 15m', paymentsPerMinute: 'Payments / min · 15m', volumePerMinute: 'Native volume / min · 15m', momentum: '15m pace vs 1h rolling baseline', nodes: 'Unique nodes in recent flow sample', layers: 'Observed operation families · recent sample', copyReport: 'Copy aggregate report', reportCopied: 'Aggregate report copied.', reportCopyFailed: 'Copy is unavailable in this browser.', sampleNote: 'Rolling windows overlap. Operation families and node counts are based only on the recent samples, not the full network or a complete historical archive.',
    deferredAnalytics: 'Short rolling activity windows (15m/1h) remain deferred to protect the Mainnet database. The 24-hour totals below come from a bounded public overview refreshed at most every five minutes; the latest ledger and recent samples remain available.', claimable: 'Claimable balances', smartContracts: 'Smart contracts', accountTrust: 'Accounts and trust', exchange: 'Exchange and liquidity', other: 'Other operations',
    source: 'Source', checked: 'Response generated', sourceSync: 'Supabase source last synced', stale: 'Source data is delayed; metrics may be older than two minutes.', status: 'Supabase indexer status', back: 'Command Center', errors: 'Unavailable datasets',
    d1Heartbeat: 'Cloudflare D1 · Horizon indexer heartbeat',
    d1HeartbeatNote: 'Independent D1 ingestion health; separate from Supabase source synchronization and not evidence of a Pi payment.',
    d1LastAttempt: 'Last attempt', d1LastSuccess: 'Last successful run', d1Scanned: 'Records scanned',
    d1Verified: 'Records verified', d1LedgerSequence: 'Horizon ledger cursor', d1Unavailable: 'D1 heartbeat unavailable',
    d1Healthy: 'Healthy', d1Partial: 'Partial', d1Error: 'Error', d1Idle: 'Idle', d1ErrorCode: 'Last error code',
    draftSuggestions: 'Suggested agent and contract work', agentDraft: 'Agent draft', contractDraft: 'Contract specification', draftOnly: 'DRAFT ONLY',
    draftEvidence: 'Evidence', draftProblem: 'Problem to solve', draftOutput: 'Expected output', draftInputs: 'Required inputs', draftSteps: 'Implementation outline', draftChecks: 'Acceptance checks', draftAccess: 'Required access', draftScope: 'Evidence scope', draftSafety: 'These are read-only specifications derived locally from public indexed samples. They do not deploy contracts, execute agents, sign transactions, or grant wallet permissions.',
  },
  ar: {
    title: 'مرصد سلسلة Pi Mainnet', subtitle: 'قراءة الدفتر العام وتحليل حركة المعاملات العامة مع إظهار مصدر البيانات وتوقيتها.',
    refresh: 'تحديث بيانات الشبكة', loading: 'جارٍ تحميل حركة Mainnet…', unavailable: 'بيانات السلسلة المفهرسة غير متاحة حالياً.', refreshDelayed: 'تعذر تحديث البيانات الآن؛ ما زالت آخر لقطة ناجحة معروضة.',
    connected: 'الفهرس متصل', awaiting: 'بانتظار دورة الفهرسة الأولى', partial: 'البيانات متاحة جزئياً',
    latest: 'آخر دفتر مفهرس', protocol: 'البروتوكول', tx: 'المعاملات · 24 ساعة', ops: 'العمليات · 24 ساعة',
    volume: 'حجم المدفوعات الأصلية · 24 ساعة', last: 'أحدث حركة مفهرسة', windows: 'نوافذ النشاط',
    payments: 'المدفوعات', senders: 'مرسِلون فريدون', receivers: 'مستلمون فريدون', recent: 'أحدث عمليات الشبكة',
    operation: 'نوع العملية', amount: 'المبلغ', ledger: 'رقم الدفتر', accounts: 'الحسابات العامة',
    none: 'لا توجد عمليات مفهرسة بعد.',
    safeguards: 'حدود التنفيذ', signing: 'لا يوجد توقيع محفظة أو إرسال معاملات',
    contracts: 'لا يوجد نشر للعقود الذكية', agents: 'لا يوجد تشغيل مستقل للوكلاء',
    coverage: 'تبدأ المزامنة بنافذة حديثة فقط، ثم يتابع المؤشر العمليات الجديدة. لا تمثل هذه المرحلة أرشيفاً تاريخياً كاملاً.',
    note: 'تلخص هذه المؤشرات بيانات عامة مفهرسة وعينات محدودة، ولا تمثل أرشيفاً تاريخياً كاملاً أو إذناً بتنفيذ المعاملات.',
    velocity: 'سرعة نشاط الشبكة', operationsPerMinute: 'العمليات / دقيقة · 15 دقيقة', paymentsPerMinute: 'المدفوعات / دقيقة · 15 دقيقة', volumePerMinute: 'حجم المدفوعات الأصلية / دقيقة', momentum: 'وتيرة 15 دقيقة مقابل متوسط الساعة المتحرك', nodes: 'العقد الفريدة في عينة التدفق الحديثة', layers: 'عائلات العمليات المرصودة · العينة الحديثة', copyReport: 'نسخ التقرير التجميعي', reportCopied: 'تم نسخ التقرير التجميعي.', reportCopyFailed: 'النسخ غير متاح في هذا المتصفح.', sampleNote: 'النوافذ الزمنية متداخلة. تصنيف العمليات وعدّ العقد مبنيان على العينات الحديثة فقط، وليس كامل الشبكة أو أرشيفاً تاريخياً كاملاً.', deferredAnalytics: 'نوافذ النشاط القصيرة (15 دقيقة/ساعة) مؤجلة لحماية قاعدة بيانات Mainnet. أما إجماليات 24 ساعة أدناه فتأتي من عرض عام محدود يُحدّث كل خمس دقائق كحد أقصى؛ ويظل آخر دفتر والعينات الحديثة متاحين.', claimable: 'الأرصدة القابلة للمطالبة', smartContracts: 'العقود الذكية', accountTrust: 'الحسابات والثقة', exchange: 'التبادل والسيولة', other: 'عمليات أخرى',
    source: 'المصدر', checked: 'وقت الاستجابة', sourceSync: 'آخر مزامنة لمصدر Supabase', stale: 'تأخرت بيانات المصدر؛ قد تكون المؤشرات أقدم من دقيقتين.', status: 'حالة فهرس Supabase', back: 'مركز القيادة', errors: 'بيانات غير متاحة',
    d1Heartbeat: 'نبض مفهرس Horizon في Cloudflare D1',
    d1HeartbeatNote: 'صحة إدخال D1 مستقلة عن مزامنة Supabase، ولا تمثل دليلاً على دفعة Pi.',
    d1LastAttempt: 'آخر محاولة', d1LastSuccess: 'آخر تشغيل ناجح', d1Scanned: 'سجلات جرى فحصها',
    d1Verified: 'سجلات تم التحقق منها', d1LedgerSequence: 'مؤشر دفتر Horizon', d1Unavailable: 'نبض D1 غير متاح',
    d1Healthy: 'سليم', d1Partial: 'جزئي', d1Error: 'خطأ', d1Idle: 'خامل', d1ErrorCode: 'رمز آخر خطأ',
    draftSuggestions: 'مقترحات أولية للوكلاء والعقود', agentDraft: 'مسودة وكيل', contractDraft: 'مواصفة عقد أولية', draftOnly: 'مسودة فقط',
    draftEvidence: 'الدليل', draftProblem: 'المشكلة', draftOutput: 'المخرجات المتوقعة', draftInputs: 'المدخلات المطلوبة', draftSteps: 'خطة التنفيذ', draftChecks: 'اختبارات القبول', draftAccess: 'الصلاحيات المطلوبة', draftScope: 'نطاق الأدلة', draftSafety: 'هذه مواصفات قراءة فقط تُشتق محلياً من عينات عامة مفهرسة. لا تنشر عقوداً أو تشغّل وكلاء أو توقّع معاملات أو تمنح صلاحيات للمحفظة.',
  },
};
function fmt(value: unknown, locale: string) {
  const n = typeof value === 'number' ? value : Number(value ?? 0);
  return Number.isFinite(n) ? new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(n) : '—';
}
function fmtAvailable(value: unknown, locale: string) {
  return value === null || value === undefined ? '—' : fmt(value, locale);
}
function pi(value: unknown, locale: string) {
  if (value === null || value === undefined) return '—';
  const n = Number(value);
  return Number.isFinite(n) ? new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(n) + ' π' : String(value);
}
function fmtRate(value: number | null | undefined, locale: string) {
  return typeof value === 'number' && Number.isFinite(value) ? new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value) : '—';
}
function date(value: unknown, locale: string) {
  if (typeof value !== 'string') return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}
function account(value: unknown) {
  return typeof value === 'string' && value.length > 12 ? value.slice(0, 6) + '…' + value.slice(-5) : '—';
}
function Stat({ label, value, icon: Icon }: { label: string; value: string; icon: ComponentType<{ className?: string }> }) {
  return <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4"><div className="flex items-center justify-between text-xs text-slate-400"><span>{label}</span><Icon className="h-4 w-4 text-cyan-200" /></div><div className="mt-3 break-words text-2xl font-semibold text-white">{value}</div></div>;
}

export default function PiMainnetObservatoryPage() {
  const locale = useSyncExternalStore(subscribeToLocale, getStoredLocaleSnapshot, getServerLocaleSnapshot);
  const ar = locale === 'ar';
  const c = ar ? TEXT.ar : TEXT.en;
  const dateLocale = ar ? 'ar-JO' : 'en-GB';
  const [payload, setPayload] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reportMessage, setReportMessage] = useState('');
  const inFlightRef = useRef(false);
  const hasPayloadRef = useRef(false);
  const refresh = useCallback(async () => {
    if (document.visibilityState !== 'visible' || inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    try {
      const response = await fetch('/api/pi/mainnet-activity', { cache: 'no-store' });
      const value = await response.json() as Payload;
      if (!response.ok && !value.data) throw new Error('indexer_unavailable');
      setPayload(value);
      hasPayloadRef.current = Boolean(value.data);
      setError(null);
    } catch {
      setError(hasPayloadRef.current ? c.refreshDelayed : c.unavailable);
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [c.refreshDelayed, c.unavailable]);
  useEffect(() => {
    let timer: number | null = null;
    const stopPolling = () => {
      if (timer === null) return;
      window.clearInterval(timer);
      timer = null;
    };
    const startPolling = () => {
      if (document.visibilityState !== 'visible' || timer !== null) return;
      void refresh();
      timer = window.setInterval(() => { void refresh(); }, 300_000);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') startPolling();
      else stopPolling();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    startPolling();
    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [refresh]);

  useEffect(() => {
    let refreshTimer: number | undefined;
    const unsubscribe = subscribeToObservatoryRealtime((event) => {
      if (event.dataset !== 'pi-chain-operations') return;
      if (document.visibilityState !== 'visible') return;
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        refreshTimer = undefined;
        void refresh();
      }, 350);
    });
    return () => {
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
      unsubscribe();
    };
  }, [refresh]);

  const data = payload?.data;
  const overview = data?.overview?.[0] ?? {};
  const windows = data?.windows ?? [];
  const recent = data?.recent ?? [];
  const indexer = data?.indexer ?? [];
  const networkInsights: PublicNetworkInsights = payload?.networkInsights ?? {
    velocity: [], shortWindowMomentumPct: null, recentOperationLayers: [],
    nodeSample: { flowRecords: 0, uniqueSenders: 0, uniqueReceivers: 0, uniqueNodes: 0, scope: 'recent_flow_sample_only' },
    coverage: { recentOperationRecords: 0, flowRecords: 0, completeHistoricalArchive: false, note: 'Network analytics are not yet available.' },
    report: {},
  };
  const draftRecommendations = buildPiMainnetNetworkInsights({
    windows,
    flow: data?.flow ?? [],
    recent,
    generatedAtUtc: payload?.fetchedAtUtc,
  }).recommendations;
  const draftTitles: Record<string, string> = ar ? {
    'Pi Ledger Velocity Monitor Agent': 'وكيل مراقبة سرعة دفتر Pi',
    'Soroban Evidence Snapshot Registry — draft specification': 'مواصفة سجل لقطات أدلة Soroban',
    'Claimable Balance Lifecycle Monitor Agent': 'وكيل متابعة دورة الأرصدة القابلة للمطالبة',
    'Soroban Activity Auditor Agent': 'وكيل تدقيق نشاط Soroban',
  } : {};
  const draftTranslations: Record<string, Record<string, unknown>> = ar ? {
    'Pi Ledger Velocity Monitor Agent': {
      problem: 'يحتاج المشغّل إلى تمييز تغير النشاط في العينات عن التذبذب المعتاد دون تحويل نافذة واحدة إلى إنذار.',
      expectedOutput: 'ملخص مؤرخ لوتيرة العمليات والمدفوعات ومزيج العينات وحداثة البيانات ونقاط الاستثناء للمراجعة البشرية.',
      requiredInputs: ['نوافذ تجميع 15 دقيقة وساعة و24 ساعة عند توفرها', 'وقت الإنشاء وإشارات المصادر غير المتاحة'],
      implementationSteps: ['قراءة النوافذ مع الاحتفاظ بمفاتيحها وأوقاتها.', 'مقارنة وتيرة 15 دقيقة بمتوسط الساعة واستخدام 24 ساعة كسياق.', 'إظهار خط الأساس المفقود كغير متاح لا كنسبة مختلقة.', 'إرفاق تغطية المصدر وحجم العينة بكل تقرير.', 'اشتراط مراجعة Pioneer قبل اعتماد أي مسودة تنبيه.'],
      acceptanceChecks: ['مطابقة المعدلات لعينات اختبار معروفة.', 'إظهار النوافذ وخطوط الأساس المفقودة كغير متاحة.', 'إرفاق الوقت وحدود العينة بكل تنبيه.', 'عدم توقيع محفظة أو إرسال معاملة أو تشغيل وكيل مستقل.'],
      requiredAccess: ['قراءة واجهة تجميع Pi Mainnet فقط', 'لا حاجة إلى توقيع محفظة أو معاملات'],
      evidenceScope: 'نوافذ 15 دقيقة/ساعة/24 ساعة؛ لا تمثل أرشيفاً تاريخياً كاملاً.',
    },
    'Soroban Evidence Snapshot Registry — draft specification': {
      problem: 'قد يحتاج التقرير الذي تمت مراجعته إلى مرجع مقاوم للتلاعب دون نشر معرّفات Pioneer أو عناوين الحسابات أو تفاصيل المعاملات.',
      expectedOutput: 'تصميم عقد يخزن بصمة التقرير وإصدار المخطط ووقت الدليل ومرجع مفتاح الناشر فقط، مع حزمة أدلة منفصلة خارج السلسلة.',
      requiredInputs: ['بصمة التقرير وإصدار المخطط', 'هوية الناشر المعتمدة وتصميم حفظ المفاتيح', 'مراجعة الخصوصية والاحتفاظ بالبيانات'],
      implementationSteps: ['تعريف حالة لا تخزن إلا البصمات ومنع المعرّفات والحمولات الخام.', 'تحديد صلاحيات الناشر والإصدارات ومنع التكرار والتصحيح.', 'إنشاء اختبارات محلية وبناء قابل لإعادة الإنتاج على Testnet.', 'الحصول على مراجعة مستقلة للعقد والخصوصية وحفظ المفاتيح.', 'إبقاء استدعاء Mainnet ودوال تغيير الحالة معطلة حتى موافقة إصدار صريحة.'],
      acceptanceChecks: ['عدم تخزين UID أو عنوان محفظة أو غلاف معاملة على السلسلة.', 'رفض الناشرين غير المصرح لهم والتقديم المكرر.', 'إمكانية إعادة إنتاج البصمات وملفات البناء.', 'عدم توقيع العقد أو نشره أو استدعائه من المرصد.'],
      requiredAccess: ['مدخل تقرير للقراءة فقط أثناء التصميم', 'تتطلب المفاتيح والنشر موافقة منفصلة لاحقاً'],
      evidenceScope: 'لقطات عامة مفهرسة ومأخوذة من عينات ومراجعة؛ لا ضمان للأرشيف الكامل.',
    },
    'Claimable Balance Lifecycle Monitor Agent': {
      problem: 'تحتاج العمليات المرصودة للأرصدة القابلة للمطالبة إلى متابعة دون استنتاج الملكية أو قابلية المطالبة من عينة محدودة.',
      expectedOutput: 'ملخص إنشاء/مطالبة مع الوقت والعدادات ومتطلبات الدليل الإضافي.',
      requiredInputs: ['أنواع عمليات create_claimable_balance وclaim_claimable_balance', 'رقم الدفتر والوقت عند توفرهما'],
      implementationSteps: ['تجميع عمليات الإنشاء/المطالبة المرصودة فقط.', 'حفظ رقم الدفتر والوقت من المصدر.', 'إظهار المراجع المفقودة كغير معروفة دون إعادة بناء سجل غير موجود.', 'إنشاء مهمة مراجعة بشرية دون المطالبة بالرصيد أو إلغائه.'],
      acceptanceChecks: ['تطابق الأعداد مع العينة.', 'عدم إظهار معرّفات الحسابات أو أسرار المطالبة.', 'إظهار نقص التغطية التاريخية بوضوح.', 'عدم تنفيذ مطالبة أو إرسال معاملة.'],
      requiredAccess: ['عينة العمليات الحديثة للقراءة فقط', 'لا حاجة إلى صلاحيات توقيع رصيد قابل للمطالبة'],
      evidenceScope: 'عمليات الأرصدة القابلة للمطالبة الموجودة في العينة الحديثة فقط.',
    },
    'Soroban Activity Auditor Agent': {
      problem: 'يحتاج المشغّل إلى فرز استدعاءات العقود في العينة وتحديد فجوات أدلة الأحداث والمعاملات.',
      expectedOutput: 'ملخص قراءة فقط لنشاط العقود وتوفر أدلة الأحداث وقائمة مراجعة يدوية.',
      requiredInputs: ['سجلات invoke_host_function الحديثة', 'بيانات نتائج المعاملة والأحداث وأوقاتها عند توفرها'],
      implementationSteps: ['عد عمليات invoke_host_function المرصودة فقط.', 'ربط الأحداث فقط عند وجود مرجع معاملة موثق.', 'فصل وجود العملية عن نجاح العقد والتفسير التجاري.', 'إنشاء قائمة تحقق للمراجعة والفجوات.'],
      acceptanceChecks: ['مطابقة أعداد الاستدعاءات للعينة.', 'الإبقاء على تفاصيل الأحداث المفقودة كغير متاحة.', 'عدم استدعاء عقد يغير الحالة.', 'إظهار الوقت وحجم العينة لكل نتيجة.'],
      requiredAccess: ['عمليات وأحداث عينة للقراءة فقط', 'لا حاجة إلى صلاحية توقيع أو استدعاء عقد'],
      evidenceScope: 'سجلات Soroban حديثة مأخوذة من عينة؛ لا تمثل تاريخ العقد كاملاً.',
    },
  } : {};
  const shortWindow = networkInsights.velocity.find((row) => row.window === '15m');
  const layerLabels: Record<string, string> = {
    payments: c.payments, claimable_balances: c.claimable, smart_contracts: c.smartContracts,
    account_and_trust: c.accountTrust, exchange_and_liquidity: c.exchange, other: c.other,
  };
  const copyNetworkReport = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(networkInsights.report, null, 2));
      setReportMessage(c.reportCopied);
    } catch {
      setReportMessage(c.reportCopyFailed);
    }
  };
  const status = payload?.status ?? 'awaiting_indexer';
  const statusLabel = status === 'connected' ? c.connected : status === 'partial' ? c.partial : status === 'awaiting_indexer' ? c.awaiting : c.unavailable;
  const d1Heartbeat = payload?.chainEvidence?.indexerStatus ?? null;
  const d1HeartbeatLabel = !d1Heartbeat
    ? c.d1Unavailable
    : d1Heartbeat.status === 'healthy' ? c.d1Healthy
      : d1Heartbeat.status === 'partial' ? c.d1Partial
        : d1Heartbeat.status === 'error' ? c.d1Error : c.d1Idle;
  const d1HeartbeatTone = !d1Heartbeat
    ? 'border-white/10 bg-white/[0.03] text-slate-400'
    : d1Heartbeat.status === 'healthy' ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200'
      : d1Heartbeat.status === 'partial' ? 'border-amber-400/25 bg-amber-400/10 text-amber-200'
        : d1Heartbeat.status === 'error' ? 'border-rose-400/25 bg-rose-400/10 text-rose-200'
          : 'border-white/10 bg-white/[0.03] text-slate-300';

  return <main className="min-h-screen bg-[#07070B] text-white">
    <GatewayNavigation locale={locale} />
    <div className="mx-auto max-w-[1500px] px-4 py-7 sm:px-6 lg:px-8">
      <header className="mb-7 flex flex-col gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div><div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-200"><Blocks className="h-4 w-4" /> Pi Network · Mainnet</div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{c.title}</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">{c.subtitle}</p></div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void refresh()} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-cyan-300/40 bg-cyan-300/10 px-4 text-sm font-semibold text-cyan-100 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> {loading ? c.loading : c.refresh}</button>
          <Link href="/portals/command-center" className="inline-flex min-h-10 items-center rounded-xl border border-white/15 px-4 text-sm text-slate-200 hover:bg-white/5">{c.back}</Link>
        </div>
      </header>
      {error && <div role="alert" className="mb-5 rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-100">{error}</div>}
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/[0.035] px-4 py-3 text-sm"><span className={`h-2.5 w-2.5 rounded-full ${status === 'connected' ? 'bg-emerald-400' : status === 'partial' ? 'bg-amber-400' : 'bg-slate-500'}`} /><span className="font-semibold">{statusLabel}</span><span className="text-slate-500">· Pi Mainnet</span><span className="ms-auto text-xs text-slate-500">{c.checked}: {date(payload?.fetchedAtUtc, dateLocale)} · {c.sourceSync}: {date(payload?.dataFreshness?.sourceLastSyncedAtUtc, dateLocale)}</span></div>
      <section aria-label={c.d1Heartbeat} className="mb-5 rounded-2xl border border-cyan-300/15 bg-[#101722] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-cyan-100">{c.d1Heartbeat}</h2>
            <p className="mt-1 text-xs leading-5 text-slate-400">{c.d1HeartbeatNote}</p>
          </div>
          <span role="status" className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${d1HeartbeatTone}`}>{d1HeartbeatLabel}</span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Stat label={c.d1LastAttempt} value={date(d1Heartbeat?.lastAttemptedAtUtc, dateLocale)} icon={RefreshCw} />
          <Stat label={c.d1LastSuccess} value={date(d1Heartbeat?.lastSuccessfulAtUtc, dateLocale)} icon={ShieldCheck} />
          <Stat label={c.d1Scanned} value={d1Heartbeat ? fmt(d1Heartbeat.recordsScanned, dateLocale) : '—'} icon={Activity} />
          <Stat label={c.d1Verified} value={d1Heartbeat ? fmt(d1Heartbeat.recordsVerified, dateLocale) : '—'} icon={ShieldCheck} />
          <Stat label={c.d1LedgerSequence} value={d1Heartbeat ? fmt(d1Heartbeat.lastLedgerSequence, dateLocale) : '—'} icon={Blocks} />
        </div>
        {d1Heartbeat?.lastErrorCode && <p className="mt-3 text-xs text-amber-200">{c.d1ErrorCode}: <span className="font-mono">{d1Heartbeat.lastErrorCode}</span></p>}
      </section>
      {payload?.dataFreshness?.status === 'stale' && <div role="status" className="mb-5 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">{c.stale}</div>}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={c.latest} value={fmt(overview.latest_ledger_sequence, dateLocale)} icon={Blocks} /><Stat label={c.protocol} value={overview.protocol_version ? 'v' + String(overview.protocol_version) : '—'} icon={ShieldCheck} />
        <Stat label={c.tx} value={fmtAvailable(overview.transactions_24h, dateLocale)} icon={Activity} /><Stat label={c.ops} value={fmtAvailable(overview.operations_24h, dateLocale)} icon={ArrowUpRight} />
        <Stat label={c.volume} value={pi(overview.native_payment_volume_24h, dateLocale)} icon={ArrowUpRight} /><Stat label={c.last} value={date(overview.latest_indexed_activity_at, dateLocale)} icon={RefreshCw} />
        <Stat label={c.source} value="Pi Horizon" icon={Blocks} /><Stat label={c.status} value={indexer.length ? indexer.filter(x => x.sync_status === 'healthy').length + '/' + indexer.length : '—'} icon={Activity} />
      </section>
      <section className="mt-7"><PiTransactionFlowGraph operations={data?.flow ?? []} verifiedAppReceipts={data?.verifiedAppReceipts ?? []} locale={locale} fetchedAtUtc={payload?.fetchedAtUtc} /></section>
      <section className="mt-7"><PiPublicWalletActivity locale={locale} /></section>
      <section className="mt-8"><h2 className="mb-3 text-lg font-semibold">{c.windows}</h2><div className="grid gap-3 lg:grid-cols-3">
        {windows.map((row,i) => <div key={String(row.window_key ?? i)} className="rounded-2xl border border-white/10 bg-[#101722] p-4"><div className="text-xs uppercase tracking-widest text-cyan-200">{String(row.window_key ?? '—')}</div><div className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div><div className="text-slate-500">{c.payments}</div><div className="mt-1 text-xl font-semibold">{fmt(row.payment_count,dateLocale)}</div></div>
          <div><div className="text-slate-500">{c.amount}</div><div className="mt-1 text-xl font-semibold">{pi(row.native_payment_volume,dateLocale)}</div></div>
          <div><div className="text-slate-500">{c.senders}</div><div className="mt-1 font-semibold">{fmt(row.unique_senders,dateLocale)}</div></div>
          <div><div className="text-slate-500">{c.receivers}</div><div className="mt-1 font-semibold">{fmt(row.unique_receivers,dateLocale)}</div></div>
        </div></div>)}
        {!windows.length && <div className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">{loading ? c.loading : payload?.deferred?.includes('activity_windows') ? c.deferredAnalytics : c.none}</div>}
      </div></section>
      <section className="mt-8 rounded-2xl border border-cyan-300/15 bg-[#101722] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-lg font-semibold">{c.velocity}</h2><p className="mt-1 text-xs text-slate-500">{c.sampleNote}</p></div>
          <button type="button" onClick={() => void copyNetworkReport()} className="rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-3 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-300/15">{c.copyReport}</button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Stat label={c.operationsPerMinute} value={fmtRate(shortWindow?.operationsPerMinute, dateLocale)} icon={Activity} />
          <Stat label={c.paymentsPerMinute} value={fmtRate(shortWindow?.paymentsPerMinute, dateLocale)} icon={ArrowUpRight} />
          <Stat label={c.volumePerMinute} value={shortWindow ? pi(shortWindow.nativeVolumePerMinute, dateLocale) : '—'} icon={Blocks} />
          <Stat label={c.momentum} value={networkInsights.shortWindowMomentumPct === null ? '—' : `${fmtRate(networkInsights.shortWindowMomentumPct, dateLocale)}%`} icon={Activity} />
          <Stat label={c.nodes} value={fmt(networkInsights.nodeSample.uniqueNodes, dateLocale)} icon={Blocks} />
        </div>
        <div className="mt-5 rounded-xl border border-white/10 bg-black/20 p-4">
          <h3 className="text-sm font-semibold text-white">{c.layers}</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {networkInsights.recentOperationLayers.map((layer) => (
              <span key={layer.id} className="rounded-lg border border-white/10 bg-white/[0.035] px-3 py-2 text-xs text-slate-300">
                {layerLabels[layer.id] ?? layer.id}: {fmt(layer.count, dateLocale)} · {fmtRate(layer.percentage, dateLocale)}%
              </span>
            ))}
            {!networkInsights.recentOperationLayers.length && <span className="text-xs text-slate-500">{c.none}</span>}
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-400">{networkInsights.coverage.note}</p>
          <p className="mt-2 text-[11px] leading-5 text-slate-500">{fmt(networkInsights.coverage.recentOperationRecords, dateLocale)} {c.layers.toLowerCase()} · {fmt(networkInsights.nodeSample.flowRecords, dateLocale)} {c.nodes.toLowerCase()} · {fmt(networkInsights.nodeSample.uniqueNodes, dateLocale)} {c.senders.toLowerCase()}</p>
        </div>
        {reportMessage && <p role="status" className="mt-3 text-xs text-cyan-100/80">{reportMessage}</p>}
      </section>
      <section className="mt-8">
        <div className="w-full"><h2 className="mb-3 text-lg font-semibold">{c.recent}</h2><div className="overflow-hidden rounded-2xl border border-white/10"><div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm rtl:text-right"><thead className="bg-white/[0.045] text-xs text-slate-400"><tr><th className="px-4 py-3">{c.operation}</th><th className="px-4 py-3">{c.amount}</th><th className="px-4 py-3">{c.ledger}</th><th className="px-4 py-3">{c.accounts}</th><th className="px-4 py-3">UTC</th></tr></thead>
            <tbody>{recent.map((row,i) => <tr key={String(row.id ?? i)} className="border-t border-white/10 text-slate-200"><td className="px-4 py-3 font-medium">{String(row.operation_type ?? '—')}</td><td className="px-4 py-3 tabular-nums">{pi(row.amount,dateLocale)}</td><td className="px-4 py-3 tabular-nums">{fmt(row.ledger_sequence,dateLocale)}</td><td className="px-4 py-3 font-mono text-xs text-slate-400">{account(row.from_account ?? row.source_account)} → {account(row.to_account)}</td><td className="whitespace-nowrap px-4 py-3 text-xs text-slate-400">{date(row.created_at,dateLocale)}</td></tr>)}
              {!recent.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">{loading ? c.loading : c.none}</td></tr>}</tbody>
          </table>
        </div></div></div>
      </section>
      <section className="mt-8 rounded-2xl border border-cyan-300/15 bg-[#101722] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{c.draftSuggestions}</h2>
          <span className="rounded-full border border-amber-300/25 bg-amber-300/10 px-2 py-1 text-[10px] font-semibold text-amber-100">{c.draftOnly}</span>
        </div>
        <p className="mb-4 text-xs leading-5 text-slate-400">{c.draftSafety}</p>
        <div className="grid gap-3 xl:grid-cols-2">
          {draftRecommendations.map((item) => {
            const localized = draftTranslations[item.title] ?? {};
            const field = (key: string, fallback: unknown) => localized[key] ?? fallback;
            const textField = (key: string, fallback: unknown) => String(field(key, fallback) ?? '');
            const listField = (key: string, fallback: unknown) => {
              const value = field(key, fallback);
              return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
            };
            return (
              <article key={item.title} className="rounded-xl border border-white/10 bg-black/20 p-4">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-cyan-300/10 px-2 py-1 text-[10px] font-semibold text-cyan-100">
                    {item.kind === 'agent' ? c.agentDraft : c.contractDraft}
                  </span>
                  <span className="text-[10px] text-amber-200">{c.draftOnly}</span>
                </div>
                <h3 className="text-sm font-semibold text-white">{draftTitles[item.title] ?? item.title}</h3>
                <p className="mt-2 text-xs leading-5 text-slate-400"><strong>{c.draftEvidence}: </strong>{item.evidence}</p>
                <details className="mt-3 rounded-lg border border-white/10 p-3">
                  <summary className="cursor-pointer text-xs font-semibold text-cyan-100">{ar ? 'عرض مواصفات المقترح' : 'View draft specification'}</summary>
                  <div className="mt-3 space-y-3 text-xs leading-5 text-slate-300">
                    <div><strong>{c.draftProblem}: </strong>{textField('problem', item.problem)}</div>
                    <div><strong>{c.draftOutput}: </strong>{textField('expectedOutput', item.expectedOutput)}</div>
                    <div>
                      <strong>{c.draftInputs}</strong>
                      <ul className="mt-1 list-disc space-y-1 ps-4">{(listField('requiredInputs', item.requiredInputs)).map((value) => <li key={value}>{value}</li>)}</ul>
                    </div>
                    <div>
                      <strong>{c.draftSteps}</strong>
                      <ol className="mt-1 list-decimal space-y-1 ps-4">{(listField('implementationSteps', item.implementationSteps)).map((value) => <li key={value}>{value}</li>)}</ol>
                    </div>
                    <div>
                      <strong>{c.draftChecks}</strong>
                      <ul className="mt-1 list-disc space-y-1 ps-4">{(listField('acceptanceChecks', item.acceptanceChecks)).map((value) => <li key={value}>{value}</li>)}</ul>
                    </div>
                    <div><strong>{c.draftAccess}: </strong>{listField('requiredAccess', item.requiredAccess).join(' · ')}</div>
                    <div className="text-[11px] text-slate-400"><strong>{c.draftScope}: </strong>{textField('evidenceScope', item.evidenceScope)}</div>
                  </div>
                </details>
              </article>
            );
          })}
        </div>
      </section>
      <section className="mt-8 rounded-2xl border border-amber-300/20 bg-amber-300/[0.045] p-5"><h2 className="mb-3 flex items-center gap-2 font-semibold text-amber-100"><ShieldCheck className="h-4 w-4" />{c.safeguards}</h2>
        <div className="grid gap-2 text-sm text-slate-300 sm:grid-cols-3"><p>{c.signing}</p><p>{c.contracts}</p><p>{c.agents}</p></div><p className="mt-4 text-sm leading-6 text-slate-400">{c.coverage}</p><p className="mt-2 text-sm leading-6 text-slate-400">{c.note}</p>{payload?.unavailable?.length ? <p className="mt-3 text-xs text-amber-100">{c.errors}: {payload.unavailable.join(', ')}</p> : null}
      </section>
    </div>
  </main>;
}
