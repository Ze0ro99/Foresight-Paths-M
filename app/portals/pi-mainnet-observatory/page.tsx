'use client';

import { useCallback, useEffect, useState, type ComponentType } from 'react';
import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Activity, ArrowUpRight, Blocks, Bot, Code2, RefreshCw, ShieldCheck } from 'lucide-react';
import GatewayNavigation from '@/components/GatewayNavigation';
import ReleaseNotice72h from '@/components/ReleaseNotice72h';
import PiTransactionFlowGraph from '@/components/observatory/PiTransactionFlowGraph';
import { buildPiMainnetNetworkInsights } from '@/lib/pi-mainnet-network-insights.mjs';
import { getServerLocaleSnapshot, getStoredLocaleSnapshot, subscribeToLocale } from '@/lib/i18n';

type Row = Record<string, unknown>;
type Data = { overview?: Row[]; windows?: Row[]; recent?: Row[]; flow?: Row[]; proposals?: Row[]; indexer?: Row[] };
type DataFreshness = { status?: 'fresh' | 'stale' | 'partial' | 'unknown'; sourceLastSyncedAtUtc?: string | null; sourceAgeSeconds?: number | null; cacheMaxAgeSeconds?: number; staleWhileRevalidateSeconds?: number };
type Payload = { status?: string; network?: string; fetchedAtUtc?: string; data?: Data; unavailable?: string[]; deferred?: string[]; dataFreshness?: DataFreshness };
const TEXT = {
  en: {
    title: 'Pi Mainnet Chain Observatory', subtitle: 'Public ledger ingestion, transaction-flow analytics, and evidence-linked draft proposals.',
    refresh: 'Refresh network data', loading: 'Loading Mainnet activity…', unavailable: 'Indexed chain data is currently unavailable.',
    connected: 'Indexer connected', awaiting: 'Waiting for the first indexer cycle', partial: 'Partially available',
    latest: 'Latest indexed ledger', protocol: 'Protocol', tx: 'Transactions · 24h', ops: 'Operations · 24h',
    volume: 'Native payment volume · 24h', last: 'Latest indexed activity', windows: 'Activity windows',
    payments: 'Payments', senders: 'Unique senders', receivers: 'Unique receivers', recent: 'Recent on-chain operations',
    operation: 'Operation', amount: 'Amount', ledger: 'Ledger', accounts: 'Public accounts', proposals: 'Evidence-linked proposals',
    agent: 'Agent draft', contract: 'Contract specification', confidence: 'Confidence', draft: 'DRAFT ONLY',
    none: 'No indexed records yet.', noDrafts: 'Drafts appear after the first successful index and analysis.',
    safeguards: 'Execution boundaries', signing: 'No wallet signing or transaction submission',
    contracts: 'No smart-contract deployment', agents: 'No autonomous agent execution',
    coverage: 'The first sync seeds a recent window, then follows new ledger activity. It is not a complete historical archive.',
    note: 'Proposals are generated from public indexed data. They are not audited contracts, confirmed alerts, investment advice, or permission to execute.',
    velocity: 'Network velocity and pace', operationsPerMinute: 'Operations / min · 15m', paymentsPerMinute: 'Payments / min · 15m', volumePerMinute: 'Native volume / min · 15m', momentum: '15m pace vs 1h rolling baseline', nodes: 'Unique nodes in recent flow sample', layers: 'Observed operation families · recent sample', suggestions: 'Suggested agent and contract work', copyReport: 'Copy aggregate report', reportCopied: 'Aggregate report copied.', reportCopyFailed: 'Copy is unavailable in this browser.', sampleNote: 'Rolling windows overlap. Operation families and node counts are based only on the recent samples, not the full network or a complete historical archive.',
    deferredAnalytics: 'Short rolling activity windows (15m/1h) remain deferred to protect the Mainnet database. The 24-hour totals below come from a bounded public overview refreshed at most every five minutes; the latest ledger and recent samples remain available.', claimable: 'Claimable balances', smartContracts: 'Smart contracts', accountTrust: 'Accounts and trust', exchange: 'Exchange and liquidity', other: 'Other operations',
    source: 'Source', checked: 'Response generated', sourceSync: 'Source last synced', stale: 'Source data is delayed; metrics may be older than two minutes.', status: 'Indexer status', back: 'Command Center', errors: 'Unavailable datasets', problem: 'Problem to solve', expectedOutput: 'Expected output', inputs: 'Required inputs', steps: 'Implementation outline', acceptance: 'Acceptance checks', access: 'Required access', scope: 'Evidence scope',
  },
  ar: {
    title: 'مرصد سلسلة Pi Mainnet', subtitle: 'قراءة الدفتر العام وتحليل حركة المعاملات وإنشاء مقترحات أولية مرتبطة بأدلة الشبكة.',
    refresh: 'تحديث بيانات الشبكة', loading: 'جارٍ تحميل حركة Mainnet…', unavailable: 'بيانات السلسلة المفهرسة غير متاحة حالياً.',
    connected: 'الفهرس متصل', awaiting: 'بانتظار دورة الفهرسة الأولى', partial: 'البيانات متاحة جزئياً',
    latest: 'آخر دفتر مفهرس', protocol: 'البروتوكول', tx: 'المعاملات · 24 ساعة', ops: 'العمليات · 24 ساعة',
    volume: 'حجم المدفوعات الأصلية · 24 ساعة', last: 'أحدث حركة مفهرسة', windows: 'نوافذ النشاط',
    payments: 'المدفوعات', senders: 'مرسِلون فريدون', receivers: 'مستلمون فريدون', recent: 'أحدث عمليات الشبكة',
    operation: 'نوع العملية', amount: 'المبلغ', ledger: 'رقم الدفتر', accounts: 'الحسابات العامة', proposals: 'مقترحات مرتبطة بالأدلة',
    agent: 'مسودة وكيل', contract: 'مواصفة عقد أولية', confidence: 'مستوى الثقة', draft: 'مسودة فقط',
    none: 'لا توجد عمليات مفهرسة بعد.', noDrafts: 'ستظهر المسودات بعد نجاح الفهرسة والتحليل الأول.',
    safeguards: 'حدود التنفيذ', signing: 'لا يوجد توقيع محفظة أو إرسال معاملات',
    contracts: 'لا يوجد نشر للعقود الذكية', agents: 'لا يوجد تشغيل مستقل للوكلاء',
    coverage: 'تبدأ المزامنة بنافذة حديثة فقط، ثم يتابع المؤشر العمليات الجديدة. لا تمثل هذه المرحلة أرشيفاً تاريخياً كاملاً.',
    note: 'تُنشأ المقترحات من بيانات عامة مفهرسة. وهي ليست عقوداً مدققة أو تنبيهات مؤكدة أو توصيات استثمارية أو إذناً بالتنفيذ.',
    velocity: 'سرعة نشاط الشبكة', operationsPerMinute: 'العمليات / دقيقة · 15 دقيقة', paymentsPerMinute: 'المدفوعات / دقيقة · 15 دقيقة', volumePerMinute: 'حجم المدفوعات الأصلية / دقيقة', momentum: 'وتيرة 15 دقيقة مقابل متوسط الساعة المتحرك', nodes: 'العقد الفريدة في عينة التدفق الحديثة', layers: 'عائلات العمليات المرصودة · العينة الحديثة', suggestions: 'اقتراحات وكلاء وعقود', copyReport: 'نسخ التقرير التجميعي', reportCopied: 'تم نسخ التقرير التجميعي.', reportCopyFailed: 'النسخ غير متاح في هذا المتصفح.', sampleNote: 'النوافذ الزمنية متداخلة. تصنيف العمليات وعدّ العقد مبنيان على العينات الحديثة فقط، وليس كامل الشبكة أو أرشيفاً تاريخياً كاملاً.', deferredAnalytics: 'نوافذ النشاط القصيرة (15 دقيقة/ساعة) مؤجلة لحماية قاعدة بيانات Mainnet. أما إجماليات 24 ساعة أدناه فتأتي من عرض عام محدود يُحدّث كل خمس دقائق كحد أقصى؛ ويظل آخر دفتر والعينات الحديثة متاحين.', claimable: 'الأرصدة القابلة للمطالبة', smartContracts: 'العقود الذكية', accountTrust: 'الحسابات والثقة', exchange: 'التبادل والسيولة', other: 'عمليات أخرى',
    source: 'المصدر', checked: 'وقت الاستجابة', sourceSync: 'آخر مزامنة للمصدر', stale: 'تأخرت بيانات المصدر؛ قد تكون المؤشرات أقدم من دقيقتين.', status: 'حالة الفهرس', back: 'مركز القيادة', errors: 'بيانات غير متاحة', problem: 'المشكلة التي يعالجها المقترح', expectedOutput: 'المخرجات المتوقعة', inputs: 'المدخلات المطلوبة', steps: 'خطوات التنفيذ المقترحة', acceptance: 'شروط القبول والاختبار', access: 'الصلاحيات المطلوبة', scope: 'نطاق الأدلة',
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
  const refresh = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const response = await fetch('/api/pi/mainnet-activity', { cache: 'no-store' });
      const value = await response.json() as Payload;
      if (!response.ok && !value.data) throw new Error('indexer_unavailable');
      setPayload(value);
    } catch { setError(c.unavailable); } finally { setLoading(false); }
  }, [c.unavailable]);
  useEffect(() => {
    const kickoff = window.setTimeout(() => { void refresh(); }, 0);
    const timer = window.setInterval(() => { void refresh(); }, 60000);
    return () => {
      window.clearTimeout(kickoff);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const data = payload?.data;
  const overview = data?.overview?.[0] ?? {};
  const windows = data?.windows ?? [];
  const recent = data?.recent ?? [];
  const proposals = data?.proposals ?? [];
  const indexer = data?.indexer ?? [];
  const networkInsights = buildPiMainnetNetworkInsights({ windows, flow: data?.flow ?? [], recent, generatedAtUtc: payload?.fetchedAtUtc });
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

  return <main className="min-h-screen bg-[#07070B] text-white">
    <GatewayNavigation locale={locale} />
      <ReleaseNotice72h locale={locale} />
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
      {payload?.dataFreshness?.status === 'stale' && <div role="status" className="mb-5 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">{c.stale}</div>}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={c.latest} value={fmt(overview.latest_ledger_sequence, dateLocale)} icon={Blocks} /><Stat label={c.protocol} value={overview.protocol_version ? 'v' + String(overview.protocol_version) : '—'} icon={ShieldCheck} />
        <Stat label={c.tx} value={fmtAvailable(overview.transactions_24h, dateLocale)} icon={Activity} /><Stat label={c.ops} value={fmtAvailable(overview.operations_24h, dateLocale)} icon={ArrowUpRight} />
        <Stat label={c.volume} value={pi(overview.native_payment_volume_24h, dateLocale)} icon={ArrowUpRight} /><Stat label={c.last} value={date(overview.latest_indexed_activity_at, dateLocale)} icon={RefreshCw} />
        <Stat label={c.source} value="Pi Horizon" icon={Blocks} /><Stat label={c.status} value={indexer.length ? indexer.filter(x => x.sync_status === 'healthy').length + '/' + indexer.length : '—'} icon={Activity} />
      </section>
      <section className="mt-7"><PiTransactionFlowGraph operations={data?.flow ?? []} locale={locale} fetchedAtUtc={payload?.fetchedAtUtc} /></section>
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
        <div className="mt-5 grid gap-5 xl:grid-cols-2">
          <div>
            <h3 className="mb-3 text-sm font-semibold text-white">{c.layers}</h3>
            <div className="space-y-3">
              {networkInsights.recentOperationLayers.map((layer) => (
                <div key={layer.id}>
                  <div className="mb-1 flex items-center justify-between gap-3 text-xs"><span className="text-slate-300">{layerLabels[layer.id] ?? layer.id}</span><span className="tabular-nums text-slate-400">{fmt(layer.count, dateLocale)} · {fmtRate(layer.percentage, dateLocale)}%</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-cyan-300" style={{ width: `${Math.max(2, Math.min(100, layer.percentage))}%` }} /></div>
                </div>
              ))}
              {!networkInsights.recentOperationLayers.length && <p className="text-xs text-slate-500">{c.none}</p>}
            </div>
            <p className="mt-3 text-[11px] leading-5 text-slate-500">{fmt(networkInsights.nodeSample.flowRecords, dateLocale)} {c.nodes.toLowerCase()} · {fmt(networkInsights.nodeSample.uniqueSenders, dateLocale)} {c.senders.toLowerCase()} · {fmt(networkInsights.nodeSample.uniqueReceivers, dateLocale)} {c.receivers.toLowerCase()}</p>
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold text-white">{c.suggestions}</h3>
            <div className="space-y-2">
              {networkInsights.recommendations.map((item) => (
                <article key={item.title} className="rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-cyan-300/10 px-2 py-1 text-[10px] font-semibold text-cyan-100">{item.kind === 'agent' ? c.agent : c.contract}</span><span className="text-[10px] text-amber-200">{c.draft}</span></div>
                  <h4 className="mt-2 text-sm font-semibold text-white">{item.title}</h4>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{item.evidence}</p>
                  {item.problem && <p className="mt-2 text-xs leading-5 text-white/70"><strong>{c.problem}: </strong>{item.problem}</p>}
                  {item.expectedOutput && <p className="mt-2 text-xs leading-5 text-white/70"><strong>{c.expectedOutput}: </strong>{item.expectedOutput}</p>}
                  {item.requiredInputs?.length > 0 && <div className="mt-2"><p className="text-[10px] font-semibold text-slate-300">{c.inputs}</p><ul className="mt-1 list-disc space-y-1 pl-4 text-[10px] leading-4 text-slate-500">{item.requiredInputs.map((value) => <li key={value}>{value}</li>)}</ul></div>}
                  {item.implementationSteps?.length > 0 && <div className="mt-2"><p className="text-[10px] font-semibold text-slate-300">{c.steps}</p><ol className="mt-1 list-decimal space-y-1 pl-4 text-[10px] leading-4 text-slate-400">{item.implementationSteps.map((value) => <li key={value}>{value}</li>)}</ol></div>}
                  {item.acceptanceChecks?.length > 0 && <div className="mt-2"><p className="text-[10px] font-semibold text-slate-300">{c.acceptance}</p><ul className="mt-1 list-disc space-y-1 pl-4 text-[10px] leading-4 text-slate-500">{item.acceptanceChecks.map((value) => <li key={value}>{value}</li>)}</ul></div>}
                  {item.requiredAccess?.length > 0 && <p className="mt-2 text-[10px] leading-4 text-amber-100/70"><strong>{c.access}: </strong>{item.requiredAccess.join(' · ')}</p>}
                  {item.evidenceScope && <p className="mt-2 text-[10px] leading-4 text-slate-500"><strong>{c.scope}: </strong>{item.evidenceScope}</p>}
                </article>
              ))}
            </div>
          </div>
        </div>
        {reportMessage && <p role="status" className="mt-3 text-xs text-cyan-100/80">{reportMessage}</p>}
      </section>
      <section className="mt-8 grid gap-6 xl:grid-cols-[1.35fr_0.9fr]">
        <div><h2 className="mb-3 text-lg font-semibold">{c.recent}</h2><div className="overflow-hidden rounded-2xl border border-white/10"><div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm rtl:text-right"><thead className="bg-white/[0.045] text-xs text-slate-400"><tr><th className="px-4 py-3">{c.operation}</th><th className="px-4 py-3">{c.amount}</th><th className="px-4 py-3">{c.ledger}</th><th className="px-4 py-3">{c.accounts}</th><th className="px-4 py-3">UTC</th></tr></thead>
            <tbody>{recent.map((row,i) => <tr key={String(row.id ?? i)} className="border-t border-white/10 text-slate-200"><td className="px-4 py-3 font-medium">{String(row.operation_type ?? '—')}</td><td className="px-4 py-3 tabular-nums">{pi(row.amount,dateLocale)}</td><td className="px-4 py-3 tabular-nums">{fmt(row.ledger_sequence,dateLocale)}</td><td className="px-4 py-3 font-mono text-xs text-slate-400">{account(row.from_account ?? row.source_account)} → {account(row.to_account)}</td><td className="whitespace-nowrap px-4 py-3 text-xs text-slate-400">{date(row.created_at,dateLocale)}</td></tr>)}
              {!recent.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">{loading ? c.loading : c.none}</td></tr>}</tbody>
          </table>
        </div></div></div>
        <div><h2 className="mb-3 text-lg font-semibold">{c.proposals}</h2><div className="space-y-3">
          {proposals.map((row,i) => <article key={String(row.proposal_key ?? i)} className="rounded-2xl border border-white/10 bg-[#101722] p-4"><div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-300/25 bg-cyan-300/10 px-2 py-1 text-[11px] text-cyan-100">{row.proposal_kind === 'smart_contract' ? <Code2 className="h-3 w-3" /> : <Bot className="h-3 w-3" />}{row.proposal_kind === 'smart_contract' ? c.contract : c.agent}</span><span className="text-[11px] text-amber-200">{c.draft}</span>
            </div><h3 className="font-semibold leading-6">{String(row.title ?? '—')}</h3><p className="mt-2 text-sm leading-6 text-slate-300">{String(row.summary ?? '')}</p><div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500"><span>{c.confidence}: {Math.round(Number(row.confidence ?? 0)*100)}%</span><span>{date(row.generated_at,dateLocale)}</span></div></article>)}
          {!proposals.length && <div className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">{loading ? c.loading : c.noDrafts}</div>}
        </div></div>
      </section>
      <section className="mt-8 rounded-2xl border border-amber-300/20 bg-amber-300/[0.045] p-5"><h2 className="mb-3 flex items-center gap-2 font-semibold text-amber-100"><ShieldCheck className="h-4 w-4" />{c.safeguards}</h2>
        <div className="grid gap-2 text-sm text-slate-300 sm:grid-cols-3"><p>{c.signing}</p><p>{c.contracts}</p><p>{c.agents}</p></div><p className="mt-4 text-sm leading-6 text-slate-400">{c.coverage}</p><p className="mt-2 text-sm leading-6 text-slate-400">{c.note}</p>{payload?.unavailable?.length ? <p className="mt-3 text-xs text-amber-100">{c.errors}: {payload.unavailable.join(', ')}</p> : null}
      </section>
    </div>
  </main>;
}
