'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, Bot, BrainCircuit, CheckCircle2, ChevronRight, CircleDot, Copy, Database, Eye, Fingerprint, Globe2, Layers3, LockKeyhole, Network, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';
import { usePiSession } from '@/components/auth/PiSessionProvider';

type State = 'healthy' | 'degraded' | 'offline' | 'disabled' | 'unknown' | 'active' | 'ended' | 'schema_missing' | 'empty' | 'stale' | string;
type Overview = {
  checkedAt: string;
  readiness: { index: number; scale: number; label: string; note: string };
  network: { piMainnetHorizon: { state: State; latestLedger: number | null; closedAt: string | null; ageSeconds?: number } };
  data: {
    supabase: { state: State; httpStatus: number | null };
    privateD1: { state: State; chainEvidenceRows: number | null; serviceLedger: { schemaPresent: boolean; ready: boolean } | null };
    publicCache: { state: State; datasets: Array<{ key: string; state: State; rows: number | null; latestObservedAt: string | null; ageSeconds?: number | null }> };
  };
  services: {
    subscriptions: { maintenance: boolean; newSalesEnabled: boolean };
    linkInspection: { paymentsEnabled: boolean; d1LedgerEnabled: boolean; d1LedgerReady: boolean };
    fiveUsePromotion: { enabled: boolean; windowDays: number; requiredConsumedUses: number; rewardDays: number };
    appWallet: { receivingAddressConfigured: boolean; piPlatformApiKeyConfigured: boolean };
  };
  ai: {
    provider: string; enabled: boolean; bindingPresent: boolean; sharedLimiterPresent: boolean;
    sharedLimiterHealth: { state: State; available: boolean; storage: string | null; schemaVersion: number | null; quotaTablePresent: boolean | null; aiBudgetTablePresent: boolean | null; budgetTableState: string | null; reason: string | null };
    perPioneerRequestsPerMinute: number; perPioneerRequestsPerUtcDay: number; fallback: string;
  };
  agents: { cloudExecutionEnabled: boolean; mainnetMode: string; catalogMode: string; hermesRewardsEnabled: boolean };
  economicRisk: { calibratedProbabilityAvailable: boolean; label: string; note: string };
  recommendations: string[];
};
type Props = { locale: string };

function dateLabel(value: string | null | undefined, locale: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString(locale === 'ar' ? 'ar' : locale) : '—';
}

function signalLabel(state: State, ar: boolean) {
  const labels: Record<string, [string,string]> = {
    healthy: ['HEALTHY','سليم'],
    degraded: ['DEGRADED','متدهور'],
    offline: ['OFFLINE','غير متصل'],
    disabled: ['DISABLED','معطل'],
    unknown: ['UNKNOWN','غير معروف'],
    active: ['ACTIVE','نشط'],
    ended: ['ENDED','منتهٍ'],
    schema_missing: ['DATA NOT READY','البيانات غير جاهزة'],
    empty: ['EMPTY','فارغ'],
    stale: ['STALE','قديم'],
  };
  return labels[state]?.[ar ? 1 : 0] ?? state.toUpperCase();
}

function signalClass(state: State) {
  if (state === 'healthy' || state === 'active') return 'text-emerald-300 border-emerald-300/20 bg-emerald-300/[0.07]';
  if (state === 'degraded' || state === 'stale' || state === 'schema_missing' || state === 'empty') return 'text-amber-200 border-amber-200/20 bg-amber-200/[0.07]';
  if (state === 'offline') return 'text-rose-300 border-rose-300/20 bg-rose-300/[0.07]';
  return 'text-slate-300 border-white/10 bg-white/[0.04]';
}

function StatusBadge({ state, ar }: { state: State; ar: boolean }) {
  return <span className={'inline-flex rounded-full border px-2.5 py-1 text-[9px] font-bold tracking-[0.12em] ' + signalClass(state)}>{signalLabel(state, ar)}</span>;
}

export default function OpsaedenControlRoom({ locale }: Props) {
  const { status: sessionStatus } = usePiSession();
  const ar = locale === 'ar';
  const [data, setData] = useState<Overview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async () => {
    if (sessionStatus !== 'authenticated') {
      setData(null);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/opsaeden/ops/overview', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(11000),
      });
      const payload = await response.json().catch(() => null) as { ok?: boolean } & Partial<Overview> | null;
      if (!response.ok || payload?.ok !== true || !payload.readiness) {
        setError(ar ? 'تعذر جمع إشارات غرفة العمليات.' : 'The operations signals could not be collected.');
        return;
      }
      setData(payload as Overview);
      setError('');
    } catch {
      setError(ar ? 'تعذر الوصول إلى فحص حالة الأنظمة. أعد المحاولة.' : 'The system health check could not be reached. Please try again.');
    } finally {
      setBusy(false);
    }
  }, [ar, sessionStatus]);

  useEffect(() => {
    const initial = window.setTimeout(() => { void refresh(); }, 0);
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);

  const signals = useMemo(() => {
    if (!data) return [];
    const d1 = data.data.privateD1.serviceLedger;
    return [
      { key: ar ? 'شبكة Pi الرئيسية' : 'Pi Mainnet', sub: data.network.piMainnetHorizon.latestLedger ? (ar ? 'آخر سجل شبكة رقم ' : 'Latest network record #') + data.network.piMainnetHorizon.latestLedger : (ar ? 'بيانات الشبكة الرئيسية' : 'Mainnet network data'), state: data.network.piMainnetHorizon.state, icon: Globe2 },
      { key: ar ? 'قاعدة بيانات التطبيق' : 'App database', sub: data.data.supabase.httpStatus ? (ar ? 'ردت الخدمة برمز ' : 'Service responded with code ') + data.data.supabase.httpStatus : (ar ? 'بيانات الشبكة الرئيسية' : 'Mainnet data'), state: data.data.supabase.state, icon: Database },
      { key: ar ? 'سجل إيصالات الخدمة' : 'Service receipt ledger', sub: d1?.schemaPresent ? (d1.ready ? (ar ? 'الإيصالات والقيود والأرصدة جاهزة' : 'Receipts, entries and balances ready') : (ar ? 'البيانات موجودة والجاهزية غير مكتملة' : 'Data present; readiness incomplete')) : (ar ? 'غير مجهّز في هذا التشغيل' : 'Not set up in this deployment'), state: d1?.ready ? 'healthy' : 'disabled', icon: Layers3 },
      { key: ar ? 'نسخة البيانات العامة المؤقتة' : 'Public data cache', sub: data.data.publicCache.datasets.length + (ar ? ' مجموعة بيانات فُحصت' : ' datasets checked'), state: data.data.publicCache.state, icon: Activity },
      { key: ar ? 'منظّم حدود الاستخدام المشترك' : 'Shared usage limiter', sub: data.ai.sharedLimiterHealth.available ? (ar ? 'سجل الحصص موجود · لم تُستهلك حصة' : 'Quota record present · no quota consumed') : (ar ? 'منظّم الحدود غير متاح' : 'Usage limiter unavailable'), state: data.ai.sharedLimiterHealth.state, icon: BrainCircuit },
      { key: ar ? 'نموذج الذكاء الاصطناعي' : 'AI model', sub: data.ai.perPioneerRequestsPerMinute + (ar ? '/دقيقة · ' : '/min · ') + data.ai.perPioneerRequestsPerUtcDay + (ar ? '/يوم لكل رائد' : '/day per Pioneer'), state: data.ai.enabled ? 'healthy' : 'disabled', icon: BrainCircuit },
      { key: ar ? 'تشغيل الوكلاء' : 'Agent execution', sub: ar ? 'وضع الشبكة الرئيسية وكتالوج الوكلاء كما هو مضبوط' : 'Mainnet mode and agent catalogue as configured', state: data.agents.cloudExecutionEnabled ? 'active' : 'disabled', icon: Bot },
    ];
  }, [data, ar]);

  const report = useMemo(() => {
    if (!data) return '';
    return [
      ar ? 'تقرير عمليات Opsaeden (قراءة فقط)' : 'OPSAEDEN READ-ONLY OPERATIONS REPORT',
      'Checked: ' + data.checkedAt,
      'Readiness index: ' + data.readiness.index + '/' + data.readiness.scale,
      'Pi Horizon: ' + data.network.piMainnetHorizon.state + ' · ledger ' + (data.network.piMainnetHorizon.latestLedger ?? 'unknown'),
      (ar ? 'قاعدة بيانات التطبيق: ' : 'App database: ') + data.data.supabase.state + (ar ? ' · رمز الرد ' : ' · response code ') + (data.data.supabase.httpStatus ?? (ar ? 'غير معروف' : 'unknown')),
      (ar ? 'سجل إيصالات الخدمة جاهز: ' : 'Service receipt ledger ready: ') + String(data.data.privateD1.serviceLedger?.ready ?? false),
      'Public cache: ' + data.data.publicCache.state,
      'Subscriptions maintenance: ' + String(data.services.subscriptions.maintenance),
      'Link Sentinel payments enabled: ' + String(data.services.linkInspection.paymentsEnabled),
      'Workers AI enabled: ' + String(data.ai.enabled),
      (ar ? 'منظّم حدود الاستخدام: ' : 'Shared usage limiter: ') + data.ai.sharedLimiterHealth.state + (ar ? ' · سجل الحصص ' : ' · quota record ') + String(data.ai.sharedLimiterHealth.available),
      (ar ? 'سجل ميزانية الذكاء الاصطناعي: ' : 'AI budget record: ') + (data.ai.sharedLimiterHealth.budgetTableState ?? (ar ? 'غير معروف' : 'unknown')),
      'Economic-collapse probability: not calibrated',
      '',
      ...data.recommendations.map((item, index) => (index + 1) + '. ' + item),
    ].join('\n');
  }, [data, ar]);

  async function copyReport() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError(ar ? 'تعذر نسخ التقرير.' : 'Could not copy the report.');
    }
  }

  if (sessionStatus !== 'authenticated') {
    return (
      <div className="rounded-2xl border border-white/10 bg-slate-950/80 p-8 text-center text-sm text-slate-300">
        <Fingerprint className="mx-auto mb-3 h-8 w-8 text-violet-300" />
        {ar ? 'سجّل الدخول عبر Pi لفتح غرفة عمليات Opsaeden.' : 'Sign in with Pi to open the Opsaeden control room.'}
      </div>
    );
  }

  const readiness = data?.readiness.index ?? 0;
  const circumference = 2 * Math.PI * 48;
  const dash = circumference * (1 - readiness / 100);

  return (
    <div className="space-y-5 text-white">
      <section className="relative overflow-hidden rounded-[28px] border border-violet-300/20 bg-[#090b18] p-5 md:p-7">
        <div className="pointer-events-none absolute inset-0 opacity-70">
          <div className="absolute -right-24 -top-28 h-80 w-80 rounded-full bg-violet-700/20 blur-[90px]" />
          <div className="absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-cyan-500/10 blur-[90px]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_0,transparent_42%,rgba(5,8,20,0.72)_85%)]" />
        </div>
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[9px] font-bold tracking-[0.35em] text-violet-200/70">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_12px_rgba(103,232,249,0.9)] motion-safe:animate-pulse" />
              {ar ? 'FORESIGHT PATHS · عمليات الاستخبارات' : 'FORESIGHT PATHS · INTELLIGENCE OPERATIONS'}
            </div>
            <h1 className="mt-3 text-2xl font-black tracking-[0.12em] text-white md:text-4xl">OPSAEDEN</h1>
            <p className="mt-2 max-w-2xl text-xs leading-6 text-slate-300">
              {ar ? 'مدير تشغيل استخباراتي للقراءة والمراقبة وتنسيق توصيات الفريق، دون صلاحيات تلقائية على الأموال أو النشر.' : 'Read-only intelligence operations director for network monitoring, subsystem coordination and team recommendations — without autonomous payment or deployment authority.'}
            </p>
          </div>
          <button type="button" onClick={() => void refresh()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-violet-200/20 bg-violet-200/[0.06] px-4 py-2.5 text-xs font-bold text-violet-100 hover:bg-violet-200/[0.12] disabled:opacity-40">
            <RefreshCw className={'h-3.5 w-3.5 ' + (busy ? 'animate-spin' : '')} />
            {ar ? 'تحديث الإشارات' : 'Refresh signals'}
          </button>
        </div>

        <div className="relative mt-7 grid items-center gap-6 lg:grid-cols-[220px_1fr]">
          <div className="relative mx-auto flex h-52 w-52 items-center justify-center">
            <div className="absolute inset-0 rounded-full border border-violet-300/10 motion-safe:animate-pulse" />
            <div className="absolute inset-3 rounded-full border border-dashed border-cyan-200/20" />
            <div className="absolute inset-7 rounded-full border border-violet-200/15" />
            <svg className="absolute inset-0 -rotate-90" viewBox="0 0 120 120" aria-label="Operational readiness gauge">
              <circle cx="60" cy="60" r="48" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
              <circle cx="60" cy="60" r="48" fill="none" stroke="#a78bfa" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={dash} className="transition-all duration-700" />
            </svg>
            <div className="relative flex h-28 w-28 flex-col items-center justify-center rounded-full border border-violet-200/20 bg-[#12152a] shadow-[0_0_50px_rgba(139,92,246,0.18)]">
              <BrainCircuit className="mb-1 h-5 w-5 text-cyan-200" />
              <span className="text-3xl font-black tabular-nums">{data ? readiness : (busy ? '…' : (ar ? 'غير متاح' : 'N/A'))}</span>
              <span className="mt-0.5 text-[8px] font-bold tracking-[0.18em] text-violet-200/60">{ar ? 'الجاهزية / 100' : 'READINESS / 100'}</span>
            </div>
            <span className="absolute right-3 top-9 h-2 w-2 rounded-full bg-cyan-200 shadow-[0_0_15px_rgba(103,232,249,0.9)]" />
            <span className="absolute bottom-5 left-5 h-1.5 w-1.5 rounded-full bg-fuchsia-300 shadow-[0_0_12px_rgba(232,121,249,0.9)]" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {signals.map(({ key, sub, state, icon: Icon }) => (
              <div key={key} className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-3.5 backdrop-blur-sm">
                <div className="flex items-center justify-between gap-2">
                  <Icon className="h-4 w-4 text-violet-200" />
                  <StatusBadge state={state} ar={ar} />
                </div>
                <p className="mt-3 text-xs font-bold text-white">{key}</p>
                <p className="mt-1 text-[10px] leading-5 text-slate-400">{sub}</p>
              </div>
            ))}
            {!data && <div className="sm:col-span-2 xl:col-span-3 rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center text-xs text-slate-400">{busy ? (ar ? 'جارٍ قراءة إشارات الأنظمة…' : 'Reading system signals…') : (ar ? 'اضغط تحديث الإشارات لبدء الفحص.' : 'Refresh signals to start the audit.')}</div>}
          </div>
        </div>
        {error && <p role="status" className="relative mt-4 text-xs text-amber-200">{error}</p>}
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-slate-950/70 p-4 md:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold"><Network className="h-4 w-4 text-cyan-200" /> {ar ? 'حالة الشبكة والبيانات' : 'Network & data fabric'}</h2>
            <StatusBadge state={data?.network.piMainnetHorizon.state ?? 'unknown'} ar={ar} />
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-white/[0.035] p-3">
              <p className="text-[10px] text-slate-400">{ar ? 'آخر دفتر Pi' : 'Latest Pi ledger'}</p>
              <p className="mt-1 text-lg font-bold tabular-nums">{data?.network.piMainnetHorizon.latestLedger?.toLocaleString('en-US') ?? (ar ? 'غير متاح بعد' : 'Not available yet')}</p>
              <p className="mt-1 text-[9px] text-slate-500">{dateLabel(data?.network.piMainnetHorizon.closedAt, locale)}</p>
            </div>
            <div className="rounded-xl bg-white/[0.035] p-3">
              <p className="text-[10px] text-slate-400">{ar ? 'دليل سلسلة محفوظ' : 'Indexed chain evidence'}</p>
              <p className="mt-1 text-lg font-bold tabular-nums">{data?.data.privateD1.chainEvidenceRows?.toLocaleString('en-US') ?? (ar ? 'غير متاح بعد' : 'Not available yet')}</p>
              <p className="mt-1 text-[9px] text-slate-500">{ar ? 'أدلة فقط وليست إثباتات اشتراك' : 'Evidence only; not subscription receipts'}</p>
            </div>
          </div>
          <div className="mt-3 rounded-xl border border-amber-200/10 bg-amber-200/[0.035] p-3 text-[10px] leading-5 text-amber-100/80">
            <AlertTriangle className="mb-1 inline h-3.5 w-3.5" /> {ar ? 'تُعرض حداثة المصدر مع كل مجموعة؛ لا تُعامل البيانات القديمة كإشارات مباشرة.' : 'Source freshness accompanies each dataset. Stale records are not treated as live telemetry.'}
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-slate-950/70 p-4 md:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold"><ShieldCheck className="h-4 w-4 text-emerald-200" /> {ar ? 'بوابات التشغيل' : 'Runtime gates'}</h2>
            <StatusBadge state={data?.services.subscriptions.maintenance ? 'degraded' : 'healthy'} ar={ar} />
          </div>
          <div className="mt-4 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <span className="text-slate-300">{ar ? 'مبيعات الاشتراك' : 'Premium sales'}</span>
              <span className="font-semibold text-amber-200">{data?.services.subscriptions.maintenance ? (ar ? 'صيانة' : 'Maintenance') : (ar ? 'مفتوحة' : 'Open')}</span>
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <span className="text-slate-300">Link Sentinel U2A</span>
              <span className={data?.services.linkInspection.paymentsEnabled && data?.services.linkInspection.d1LedgerReady ? 'text-emerald-200' : 'text-amber-200'}>{data?.services.linkInspection.paymentsEnabled && data?.services.linkInspection.d1LedgerReady ? (ar ? 'جاهز' : 'Ready') : (ar ? 'مغلق حتى اكتمال الشروط' : 'Closed until conditions complete')}</span>
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <span className="text-slate-300">{ar ? 'حملة 5 خدمات / 7 أيام' : '5-use / 7-day promotion'}</span>
              <span className="text-slate-300">{data?.services.fiveUsePromotion.enabled ? (ar ? 'مفعّلة' : 'Enabled') : (ar ? 'معطّلة' : 'Disabled')}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-300">{ar ? 'محفظة الاستقبال' : 'App receiving wallet'}</span>
              <span className={data?.services.appWallet.receivingAddressConfigured ? 'text-emerald-200' : 'text-amber-200'}>{data?.services.appWallet.receivingAddressConfigured ? (ar ? 'مضبوطة' : 'Set up') : (ar ? 'غير مضبوطة بعد' : 'Not set up yet')}</span>
            </div>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-white/10 bg-slate-950/70 p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-bold"><Bot className="h-4 w-4 text-violet-200" /> {ar ? 'الذكاء الاصطناعي والوكلاء' : 'AI & agent fleet'}</h2>
          <StatusBadge state={data?.ai.enabled ? 'healthy' : 'disabled'} ar={ar} />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
            <p className="text-[10px] text-slate-400">{ar ? 'المزود' : 'Provider'}</p>
            <p className="mt-1 text-xs font-bold">{data?.ai.provider ?? 'Cloudflare Workers AI'}</p>
            <p className="mt-1 text-[9px] text-slate-500">{ar ? 'البديل عند تعذر الذكاء الاصطناعي' : 'Fallback if AI is unavailable'}: {data?.ai.fallback ? (ar ? 'تحليل محلي ثابت القواعد' : 'Fixed-rule local analysis') : (ar ? 'تحليل محلي ثابت القواعد' : 'Fixed-rule local analysis')}</p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
            <p className="text-[10px] text-slate-400">{ar ? 'حد كل رائد' : 'Per Pioneer budget'}</p>
            <p className="mt-1 text-xs font-bold">{data?.ai.perPioneerRequestsPerMinute ?? 3} / {ar ? 'دقيقة' : 'min'}</p>
            <p className="mt-1 text-[9px] text-slate-500">{data?.ai.perPioneerRequestsPerUtcDay ?? 10} / {ar ? 'يوم (UTC)' : 'UTC day'}</p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
            <p className="text-[10px] text-slate-400">{ar ? 'فحص محدد الحصة المشترك' : 'Shared limiter health'}</p>
            <p className="mt-1 text-xs font-bold">{data?.ai.sharedLimiterHealth.available ? (ar ? 'منظّم الحدود وسجل الحصة سليمان' : 'Limiter and quota record healthy') : (ar ? 'فشل فحص الاتصال' : 'Health check failed')}</p>
            <p className="mt-1 text-[9px] text-slate-500">{data?.ai.sharedLimiterHealth.aiBudgetTablePresent ? (ar ? 'سجل الميزانية مهيأ مسبقًا' : 'AI budget record already set up') : (ar ? 'سجل الميزانية يُنشأ عند أول استخدام' : 'AI budget record is created on first use')} · {ar ? 'لا حجز مسبق للحصة' : 'No quota reserved in advance'}</p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
            <p className="text-[10px] text-slate-400">{ar ? 'تنفيذ الوكلاء في Mainnet' : 'Mainnet agent execution'}</p>
            <p className="mt-1 text-xs font-bold">{data?.agents.mainnetMode ?? 'read_only_simulation'}</p>
            <p className="mt-1 text-[9px] text-slate-500">{data?.agents.catalogMode ?? 'drafts_only'} · Hermes rewards off</p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-violet-300/15 bg-[linear-gradient(125deg,rgba(91,33,182,0.12),rgba(8,145,178,0.05),rgba(15,23,42,0.7))] p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-bold"><Eye className="h-4 w-4 text-cyan-200" /> {ar ? 'توصيات فريق العمليات' : 'Team operations recommendations'}</h2>
          <button type="button" onClick={() => void copyReport()} disabled={!report} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-[10px] font-semibold text-slate-200 hover:bg-white/[0.05] disabled:opacity-40">
            <Copy className="h-3 w-3" /> {copied ? (ar ? 'تم النسخ' : 'Copied') : (ar ? 'نسخ التقرير' : 'Copy report')}
          </button>
        </div>
        <div className="mt-4 space-y-3">
          {(data?.recommendations ?? []).map((item, index) => (
            <div key={index} className="flex gap-3 rounded-xl border border-white/[0.06] bg-black/20 p-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-violet-200/15 bg-violet-200/[0.06] text-[10px] font-bold text-violet-100">{index + 1}</span>
              <p className="text-xs leading-6 text-slate-200">{item}</p>
              <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-500" />
            </div>
          ))}
          {!data?.recommendations.length && <p className="text-xs text-slate-400">{ar ? 'لا توجد توصيات إضافية.' : 'No additional recommendations.'}</p>}
        </div>
      </section>

      <section className="rounded-2xl border border-amber-200/15 bg-amber-200/[0.035] p-4 text-xs leading-6 text-amber-100/90">
        <div className="flex items-center gap-2 font-bold"><AlertTriangle className="h-4 w-4" /> {ar ? 'حدود التنبؤ الاقتصادي' : 'Economic-risk calibration boundary'}</div>
        <p className="mt-2">{data?.economicRisk.note ?? (ar ? 'لا تتوفر حاليًا احتمالية معايرة لانهيار اقتصادي. مؤشر الجاهزية تشغيلي فقط.' : 'A calibrated economic-collapse probability is not currently available. The readiness index is operational only.')}</p>
        <p className="mt-1 text-[9px] font-bold tracking-[0.16em]">{data?.economicRisk.label ?? 'NOT CALIBRATED'}</p>
      </section>

      <p className="text-center text-[9px] tracking-[0.12em] text-slate-500">
        {ar ? 'آخر قراءة' : 'LAST OBSERVED'} · {dateLabel(data?.checkedAt, locale)} · READ-ONLY · NO PAYMENTS · NO DEPLOY ACTIONS
      </p>
    </div>
  );
}
