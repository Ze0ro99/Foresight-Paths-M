'use client';

import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Activity, ArrowUpRight, Blocks, RefreshCw, ShieldCheck } from 'lucide-react';
import GatewayNavigation from '@/components/GatewayNavigation';
import dynamic from 'next/dynamic';
// Phase 27b: the React Flow graph sits below the fold; split @xyflow/react
// out of this portal's first load.
const PiTransactionFlowGraph = dynamic(
  () => import('@/components/observatory/PiTransactionFlowGraph'),
  { loading: () => <div aria-busy="true" className="min-h-80 rounded-2xl border border-white/5 bg-white/[0.02] p-5 text-sm text-slate-400 motion-safe:animate-pulse">…</div> },
);
// Phase 29c: wallet lookup is below the fold and interactive-only; keep it
// (and its code) out of the first 4G load.
const PiPublicWalletActivity = dynamic(
  () => import('@/components/observatory/PiPublicWalletActivity'),
  { loading: () => <div aria-hidden="true" className="min-h-40 rounded-2xl border border-white/5 bg-white/[0.02]" /> },
);
import { getServerLocaleSnapshot, getStoredLocaleSnapshot, subscribeToLocale } from '@/lib/i18n';
import { subscribeToObservatoryRealtime } from '@/lib/observatory/realtime-subscription';
import { formatAgeLabel, freshnessState } from '@/lib/data-freshness.mjs';

type Row = Record<string, unknown>;
type Data = { overview?: Row[]; windows?: Row[]; recent?: Row[]; flow?: Row[]; verifiedAppReceipts?: Row[] };

type PublicNetworkInsights = {
  velocity: Array<{ window: string; minutes: number | null; operations: number; payments: number; nativePaymentVolume: number; uniqueSenders: number; uniqueReceivers: number; operationsPerMinute: number | null; paymentsPerMinute: number | null; nativeVolumePerMinute: number | null }>;
  shortWindowMomentumPct: number | null;
  recentOperationLayers: Array<{ id: string; count: number; percentage: number }>;
  nodeSample: { flowRecords: number; uniqueSenders: number; uniqueReceivers: number; uniqueNodes: number; scope: string };
  coverage: { recentOperationRecords: number; flowRecords: number; completeHistoricalArchive: false; note: string };
  report: Record<string, unknown>;
};
type DataFreshness = { status?: 'fresh' | 'stale' | 'partial' | 'unknown' };
type Payload = {
  status?: string;
  network?: string;
  fetchedAtUtc?: string;
  data?: Data;
  dataFreshness?: DataFreshness;
  networkInsights?: PublicNetworkInsights;
};
const TEXT = {
  en: {
    title: 'Pi Mainnet Chain Observatory', subtitle: 'Live insights from recent public Pi Network activity.',
    refresh: 'Refresh network data', loading: 'Loading Mainnet activity…', unavailable: 'Public network data is temporarily unavailable.', refreshDelayed: 'The latest refresh failed; showing the last successful snapshot.',
    connected: 'Network data available', awaiting: 'Waiting for network data', partial: 'Partially available',
    latest: 'Latest ledger', protocol: 'Protocol', tx: 'Transactions · 24h', ops: 'Operations · 24h',
    volume: 'Native payment volume · 24h', last: 'Latest network activity', windows: 'Activity windows',
    payments: 'Payments', senders: 'Unique senders', receivers: 'Unique receivers', recent: 'Recent on-chain operations',
    operation: 'Operation', amount: 'Amount', ledger: 'Ledger', accounts: 'Public accounts',
    none: 'No recent network activity is available.',
    coverage: 'This view shows recent public activity, not the complete history of the Pi Network.',
    note: 'Recent network samples may be incomplete or delayed.',
    velocity: 'Network velocity and pace', operationsPerMinute: 'Operations / min · 15m', paymentsPerMinute: 'Payments / min · 15m', volumePerMinute: 'Native volume / min · 15m', momentum: '15m pace vs 1h rolling baseline', nodes: 'Unique nodes in recent flow sample', layers: 'Observed operation families · recent sample', copyReport: 'Copy aggregate report', reportCopied: 'Aggregate report copied.', reportCopyFailed: 'Copy is unavailable in this browser.', sampleNote: 'Rolling windows overlap. Operation families and node counts are based only on the recent samples, not the full network or a complete historical archive.',
    deferredAnalytics: 'Short-window activity details are temporarily unavailable. The latest ledger and recent network samples remain available.', claimable: 'Claimable balances', smartContracts: 'Smart contracts', accountTrust: 'Accounts and trust', exchange: 'Exchange and liquidity', other: 'Other operations',
    source: 'Public network source', updated: 'Updated', stale: 'Network data may be delayed.', back: 'Command Center',
    time: 'Time', status: 'Status', succeeded: 'Succeeded', failed: 'Failed', unknown: 'Unknown', from: 'From', to: 'To',
  },
  ar: {
    title: 'مرصد سلسلة Pi Mainnet', subtitle: 'رؤى من أحدث نشاط شبكة Pi العام مع توضيح توقيت البيانات.',
    refresh: 'تحديث بيانات الشبكة', loading: 'جارٍ تحميل حركة Mainnet…', unavailable: 'بيانات الشبكة العامة غير متاحة مؤقتاً.', refreshDelayed: 'تعذر تحديث البيانات الآن؛ ما زالت آخر لقطة ناجحة معروضة.',
    connected: 'بيانات الشبكة متاحة', awaiting: 'بانتظار بيانات الشبكة', partial: 'البيانات متاحة جزئياً',
    latest: 'أحدث دفتر', protocol: 'البروتوكول', tx: 'المعاملات · 24 ساعة', ops: 'العمليات · 24 ساعة',
    volume: 'حجم المدفوعات الأصلية · 24 ساعة', last: 'أحدث نشاط للشبكة', windows: 'نوافذ النشاط',
    payments: 'المدفوعات', senders: 'مرسِلون فريدون', receivers: 'مستلمون فريدون', recent: 'أحدث عمليات الشبكة',
    operation: 'نوع العملية', amount: 'المبلغ', ledger: 'رقم الدفتر', accounts: 'الحسابات العامة',
    none: 'لا يتوفر نشاط حديث للشبكة.',
    safeguards: 'حدود التنفيذ', signing: 'لا يوجد توقيع محفظة أو إرسال معاملات',
    contracts: 'لا يوجد نشر للعقود الذكية', agents: 'لا يوجد تشغيل مستقل للوكلاء',
    coverage: 'يعرض هذا القسم أحدث النشاط العام، ولا يمثل كامل تاريخ شبكة Pi.',
    note: 'تلخص هذه المؤشرات بيانات عامة مفهرسة وعينات محدودة، ولا تمثل أرشيفاً تاريخياً كاملاً أو إذناً بتنفيذ المعاملات.',
    velocity: 'سرعة نشاط الشبكة', operationsPerMinute: 'العمليات / دقيقة · 15 دقيقة', paymentsPerMinute: 'المدفوعات / دقيقة · 15 دقيقة', volumePerMinute: 'حجم المدفوعات الأصلية / دقيقة', momentum: 'وتيرة 15 دقيقة مقابل متوسط الساعة المتحرك', nodes: 'العقد الفريدة في عينة التدفق الحديثة', layers: 'عائلات العمليات المرصودة · العينة الحديثة', copyReport: 'نسخ التقرير التجميعي', reportCopied: 'تم نسخ التقرير التجميعي.', reportCopyFailed: 'النسخ غير متاح في هذا المتصفح.', sampleNote: 'النوافذ الزمنية متداخلة. تصنيف العمليات وعدّ العقد مبنيان على العينات الحديثة فقط، وليس كامل الشبكة أو أرشيفاً تاريخياً كاملاً.', deferredAnalytics: 'تفاصيل النشاط ضمن النوافذ القصيرة غير متاحة مؤقتاً، بينما تظل أحدث بيانات الدفتر وعينات الشبكة متاحة.', claimable: 'الأرصدة القابلة للمطالبة', smartContracts: 'العقود الذكية', accountTrust: 'الحسابات والثقة', exchange: 'التبادل والسيولة', other: 'عمليات أخرى',
    source: 'مصدر الشبكة العام', updated: 'آخر تحديث', stale: 'قد تكون بيانات الشبكة متأخرة.', back: 'مركز القيادة',
    time: 'الوقت', status: 'الحالة', succeeded: 'ناجحة', failed: 'فاشلة', unknown: 'غير معروف', from: 'من', to: 'إلى',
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
  const dateLocale = ar ? 'ar-JO-u-nu-latn' : 'en-GB';
  const [payload, setPayload] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reportMessage, setReportMessage] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') setNowMs(Date.now());
    }, 10_000);
    return () => window.clearInterval(timer);
  }, []);
  const inFlightRef = useRef(false);
  const hasPayloadRef = useRef(false);
  const refresh = useCallback(async () => {
    if (document.visibilityState !== 'visible' || inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    try {
      const response = await fetch('/api/pi/mainnet-activity', { cache: 'default' });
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
  const networkInsights: PublicNetworkInsights = payload?.networkInsights ?? {
    velocity: [], shortWindowMomentumPct: null, recentOperationLayers: [],
    nodeSample: { flowRecords: 0, uniqueSenders: 0, uniqueReceivers: 0, uniqueNodes: 0, scope: 'recent_flow_sample_only' },
    coverage: { recentOperationRecords: 0, flowRecords: 0, completeHistoricalArchive: false, note: 'Network analytics are not yet available.' },
    report: {},
  };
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
  const status = payload?.status ?? 'awaiting_data';
  const statusLabel = status === 'connected' ? c.connected : status === 'partial' ? c.partial : status === 'awaiting_data' ? c.awaiting : c.unavailable;
  const freshness = freshnessState(payload?.fetchedAtUtc, nowMs);
  const ageLabel = formatAgeLabel(payload?.fetchedAtUtc, ar, nowMs);
  const livePulse = status === 'connected' && freshness.state === 'fresh';
  return <main className="min-h-screen bg-[#07070B] text-white">
    <GatewayNavigation locale={locale} />
    <div className="gateway-content-offset"><div className="mx-auto max-w-[1500px] px-4 py-7 sm:px-6 lg:px-8">
      <header className="mb-7 flex flex-col gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div><div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-200"><Blocks className="h-4 w-4" /> Pi Network · Mainnet</div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{c.title}</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">{c.subtitle}</p></div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void refresh()} disabled={loading} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-cyan-300/40 bg-cyan-300/10 px-4 text-sm font-semibold text-cyan-100 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> {loading ? c.loading : c.refresh}</button>
          <Link href="/portals/command-center" className="inline-flex min-h-11 items-center rounded-xl border border-white/15 px-4 text-sm text-slate-200 hover:bg-white/5">{c.back}</Link>
        </div>
      </header>
      {error && <div role="alert" className="mb-5 rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-100">{error}</div>}
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/[0.035] px-4 py-3 text-sm"><span className="relative flex h-2.5 w-2.5 shrink-0">{livePulse && <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60 motion-safe:animate-ping" />}<span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${status === 'connected' ? 'bg-emerald-400' : status === 'partial' ? 'bg-amber-400' : 'bg-slate-500'}`} /></span><span className="font-semibold">{statusLabel}</span><span className="text-slate-500">· Pi Mainnet</span><span className="ms-auto text-xs text-slate-500">{c.updated}: {date(payload?.fetchedAtUtc, dateLocale)}{ageLabel ? <span className={freshness.state === 'stale' ? 'text-amber-300' : 'text-slate-400'}> · {ageLabel}</span> : null}</span></div>
      {payload?.dataFreshness?.status === 'stale' && <div role="status" className="mb-5 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">{c.stale}</div>}
      {loading && !payload && (
        <div aria-busy="true" aria-label={c.loading} className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((slot) => (
            <div key={slot} aria-hidden="true" className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="h-3 w-1/2 rounded bg-white/10 motion-safe:animate-pulse" />
              <div className="mt-3 h-6 w-2/3 rounded bg-white/[0.07] motion-safe:animate-pulse" />
            </div>
          ))}
          <p role="status" className="text-sm text-slate-400">{c.loading}</p>
        </div>
      )}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={c.latest} value={fmtAvailable(overview.latest_ledger_sequence, dateLocale)} icon={Blocks} /><Stat label={c.protocol} value={overview.protocol_version ? 'v' + String(overview.protocol_version) : '—'} icon={ShieldCheck} />
        <Stat label={c.tx} value={fmtAvailable(overview.transactions_24h, dateLocale)} icon={Activity} /><Stat label={c.ops} value={fmtAvailable(overview.operations_24h, dateLocale)} icon={ArrowUpRight} />
        <Stat label={c.volume} value={pi(overview.native_payment_volume_24h, dateLocale)} icon={ArrowUpRight} /><Stat label={c.last} value={date(overview.latest_activity_at, dateLocale)} icon={RefreshCw} />
        <Stat label={c.source} value="Pi Mainnet" icon={Blocks} />
      </section>
      <section className="mt-7"><PiTransactionFlowGraph operations={data?.flow ?? []} verifiedAppReceipts={data?.verifiedAppReceipts ?? []} locale={locale} fetchedAtUtc={payload?.fetchedAtUtc} /></section>
      <section className="mt-7"><PiPublicWalletActivity locale={locale} /></section>
      <section className="mt-8"><h2 className="mb-3 text-lg font-semibold">{c.windows}</h2><div className="grid gap-3 lg:grid-cols-3">
        {windows.map((row,i) => <div key={String(row.window_key ?? i)} className="rounded-2xl border border-white/10 bg-[#101722] p-4"><div className="text-xs uppercase tracking-widest text-cyan-200">{String(row.window_key ?? '—')}</div><div className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div><div className="text-slate-500">{c.payments}</div><div className="mt-1 text-xl font-semibold">{fmtAvailable(row.payment_count,dateLocale)}</div></div>
          <div><div className="text-slate-500">{c.amount}</div><div className="mt-1 text-xl font-semibold">{pi(row.native_payment_volume,dateLocale)}</div></div>
          <div><div className="text-slate-500">{c.senders}</div><div className="mt-1 font-semibold">{fmtAvailable(row.unique_senders,dateLocale)}</div></div>
          <div><div className="text-slate-500">{c.receivers}</div><div className="mt-1 font-semibold">{fmtAvailable(row.unique_receivers,dateLocale)}</div></div>
        </div></div>)}
        {!windows.length && <div className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">{loading ? c.loading : c.deferredAnalytics}</div>}
      </div></section>
      <section className="mt-8 rounded-2xl border border-white/10 bg-[#101722] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{c.velocity}</h2>
          <button onClick={() => void copyNetworkReport()} disabled={!Object.keys(networkInsights.report).length} className="inline-flex min-h-11 items-center rounded-xl border border-cyan-300/40 bg-cyan-300/10 px-4 text-sm font-semibold text-cyan-100 disabled:cursor-not-allowed disabled:opacity-40">{c.copyReport}</button>
        </div>
        {reportMessage && <p role="status" className="mt-3 text-sm text-cyan-100">{reportMessage}</p>}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Stat label={c.operationsPerMinute} value={fmtRate(shortWindow?.operationsPerMinute, dateLocale)} icon={Activity} />
          <Stat label={c.paymentsPerMinute} value={fmtRate(shortWindow?.paymentsPerMinute, dateLocale)} icon={ArrowUpRight} />
          <Stat label={c.volumePerMinute} value={shortWindow?.nativeVolumePerMinute == null ? '—' : pi(shortWindow.nativeVolumePerMinute, dateLocale)} icon={ArrowUpRight} />
          <Stat label={c.momentum} value={networkInsights.shortWindowMomentumPct == null ? '—' : fmtRate(networkInsights.shortWindowMomentumPct, dateLocale) + '%'} icon={Activity} />
          <Stat label={c.nodes} value={payload?.networkInsights ? fmt(networkInsights.nodeSample.uniqueNodes, dateLocale) : '—'} icon={Blocks} />
        </div>
        <h3 className="mt-6 text-sm font-semibold text-slate-200">{c.layers}</h3>
        <div className="mt-3 space-y-3">
          {networkInsights.recentOperationLayers.map((layer) => <div key={layer.id}>
            <div className="flex items-center justify-between gap-3 text-sm"><span className="text-slate-300">{layerLabels[layer.id] ?? layer.id}</span><span className="tabular-nums text-slate-400">{fmt(layer.count, dateLocale)} · {fmtRate(layer.percentage, dateLocale)}%</span></div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-cyan-300 motion-safe:transition-[width] motion-safe:duration-700" style={{ width: Math.max(0, Math.min(100, layer.percentage)) + '%' }} /></div>
          </div>)}
          {!networkInsights.recentOperationLayers.length && <p className="text-sm text-slate-400">{loading ? c.loading : c.deferredAnalytics}</p>}
        </div>
        <p className="mt-4 text-xs leading-5 text-slate-500">{c.sampleNote}</p>
      </section>
      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">{c.recent}</h2>
        {recent.length ? <>
        <ul className="grid gap-2 sm:hidden">
          {recent.slice(0, 15).map((row, i) => <li key={String(row.transaction_hash ?? i)} className="rounded-2xl border border-white/10 bg-[#101722] p-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-slate-100">{String(row.operation_type ?? '—')}</span>
              <span className="tabular-nums text-slate-200">{row.amount == null ? '—' : pi(row.amount, dateLocale)}</span>
            </div>
            <div className="mt-1 font-mono text-xs text-slate-400" dir="ltr">{c.from} {account(row.from_account ?? row.source_account)} → {c.to} {account(row.to_account)}</div>
            <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-400">
              <span>{c.ledger}: {fmtAvailable(row.ledger_sequence, dateLocale)}</span>
              <span>{date(row.created_at, dateLocale)}</span>
              <span className={row.transaction_successful === false ? 'text-rose-300' : row.transaction_successful === true ? 'text-emerald-300' : 'text-slate-400'}>{row.transaction_successful === false ? c.failed : row.transaction_successful === true ? c.succeeded : c.unknown}</span>
            </div>
          </li>)}
        </ul>
        <div className="hidden overflow-x-auto rounded-2xl border border-white/10 sm:block">
          <table className="w-full min-w-[760px] text-start text-sm">
            <thead className="bg-white/[0.04] text-xs uppercase tracking-wider text-slate-400"><tr>
              <th className="px-4 py-3 text-start font-semibold">{c.operation}</th>
              <th className="px-4 py-3 text-start font-semibold">{c.amount}</th>
              <th className="px-4 py-3 text-start font-semibold">{c.ledger}</th>
              <th className="px-4 py-3 text-start font-semibold">{c.accounts}</th>
              <th className="px-4 py-3 text-start font-semibold">{c.time}</th>
              <th className="px-4 py-3 text-start font-semibold">{c.status}</th>
            </tr></thead>
            <tbody>{recent.slice(0, 15).map((row, i) => <tr key={String(row.id ?? row.transaction_hash ?? i)} className="border-t border-white/5">
              <td className="px-4 py-3 font-medium text-slate-100">{String(row.operation_type ?? '—')}</td>
              <td className="px-4 py-3 tabular-nums text-slate-200">{row.amount == null ? '—' : pi(row.amount, dateLocale)}</td>
              <td className="px-4 py-3 tabular-nums text-slate-300">{fmtAvailable(row.ledger_sequence, dateLocale)}</td>
              <td className="px-4 py-3 font-mono text-xs text-slate-400" dir="ltr">{c.from} {account(row.from_account ?? row.source_account)} → {c.to} {account(row.to_account)}</td>
              <td className="px-4 py-3 text-slate-300">{date(row.created_at, dateLocale)}</td>
              <td className={`px-4 py-3 font-semibold ${row.transaction_successful === false ? 'text-rose-300' : row.transaction_successful === true ? 'text-emerald-300' : 'text-slate-400'}`}>{row.transaction_successful === false ? c.failed : row.transaction_successful === true ? c.succeeded : c.unknown}</td>
            </tr>)}</tbody>
          </table>
        </div>
        </> : <div className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">{loading ? c.loading : c.none}</div>}
      </section>
      <section className="mt-8 rounded-xl border border-white/10 bg-white/[0.025] p-5">
        <p className="text-sm leading-6 text-slate-300">{c.coverage}</p>
        <p className="mt-2 text-xs leading-5 text-slate-500">{c.note}</p>
      </section>
    </div></div>
  </main>;
}
