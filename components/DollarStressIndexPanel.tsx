'use client';

import { useCallback, useEffect, useState } from 'react';
import { Gauge, RefreshCw } from 'lucide-react';
import type { AppLocale } from '@/lib/types';

type ComponentId = 'fxBasket' | 'gold' | 'publicDebt' | 'stablecoinPar';

type ComponentSnapshot = {
  available: boolean;
  weight: number;
  effectiveWeight?: number | null;
  source: string;
  score?: number;
  asOf?: string;
  freshness?: 'fresh' | 'stale';
  stale?: boolean;
  ageDays?: number | null;
  maxAgeDays?: number;
  inputs?: Record<string, number | string | null>;
};

type Snapshot = {
  status: 'connected' | 'partial' | 'unavailable';
  fetchedAtUtc?: string;
  index?: {
    score: number;
    band: string;
    coveredWeight: number;
    totalWeight: number;
    partial: boolean;
    staleComponents?: string[];
  };
  components?: Partial<Record<ComponentId, ComponentSnapshot>>;
};

const COMPONENT_ORDER: ComponentId[] = ['fxBasket', 'gold', 'publicDebt', 'stablecoinPar'];

const COPY = {
  en: {
    eyebrow: 'DOLLAR STRESS INDEX',
    title: 'Dollar & economy stress gauge',
    description:
      'A descriptive 0-100 gauge from free public data: dollar vs a currency basket, gold proxy, US public-debt growth and stablecoin par. Higher means more stress in the inputs — it is not a collapse probability or a forecast.',
    loading: 'Loading public sources…',
    unavailable: 'The index is unavailable right now because too few public sources responded. No number is estimated.',
    retry: 'Retry',
    refresh: 'Refresh',
    partial: 'Partial index: some sources did not respond or were stale and excluded; weights were renormalized and coverage is shown.',
    staleComponent: 'Stale — older than its freshness bound, excluded from the score',
    coverage: 'Source coverage',
    fetched: 'Fetched',
    asOf: 'as of',
    weight: 'weight',
    score: 'score',
    unavailableComponent: 'source unavailable',
    methodology: 'Methodology & weights (reproducible)',
    methodologyLines: [
      'Currency basket 40%: USD depreciation vs EUR, GBP, JPY, CHF, CNY, CAD, AUD (ECB reference rates via Frankfurter). 30-day ±10% and 90-day ±20% depreciation span the 0-100 sub-score (60/40).',
      'Gold proxy 30%: PAXG/USD daily closes on Kraken (gold-backed token, labelled as a proxy, not spot gold). 30-day ±20% and 90-day ±40% span the sub-score (60/40).',
      'US public debt 20%: year-over-year growth of total public debt (US Treasury Fiscal Data). 2%/yr scores 0, 6%/yr scores 50, 10%/yr scores 100.',
      'Stablecoin par 10%: USDT/USD deviation below $1 on Kraken. At most 0.05% below par scores 0; 0.5% below par scores 100.',
      'Bands: calm under 35, watch 35-55, elevated 55-70, high 70-85, severe 85+. Missing components renormalize; fewer than two components (or no market component) shows unavailable instead of a number.',
    ],
    disclaimer: 'Public-data description only. Not a collapse prediction, Pi/PFO price, or financial advice.',
    bands: { calm: 'Calm', watch: 'Watch', elevated: 'Elevated', high: 'High', severe: 'Severe' } as Record<string, string>,
    components: {
      fxBasket: 'Dollar vs currency basket',
      gold: 'Gold proxy (PAXG/USD)',
      publicDebt: 'US public-debt growth',
      stablecoinPar: 'USDT par deviation',
    } as Record<ComponentId, string>,
    inputs: {
      usdDepreciation30dPercent: 'USD depreciation 30d',
      usdDepreciation90dPercent: 'USD depreciation 90d',
      goldProxyChange30dPercent: 'Gold proxy change 30d',
      goldProxyChange90dPercent: 'Gold proxy change 90d',
      debtGrowthYoyPercent: 'Debt growth YoY',
      deviationBelowParPercent: 'Below par',
    } as Record<string, string>,
  },
  ar: {
    eyebrow: 'مؤشر ضغط الدولار',
    title: 'مقياس ضغط الدولار والاقتصاد',
    description:
      'مقياس وصفي من 0 إلى 100 من بيانات عامة مجانية: الدولار مقابل سلة عملات، ومؤشر ذهب، ونمو الدين العام الأمريكي، وانحراف العملة المستقرة عن التعادل. الارتفاع يعني ضغطاً أكبر في المدخلات — وليس احتمال انهيار ولا تنبؤاً.',
    loading: 'جارٍ تحميل المصادر العامة…',
    unavailable: 'المؤشر غير متاح حالياً لأن مصادر عامة قليلة جداً استجابت. لا نقدّر أي رقم.',
    retry: 'إعادة المحاولة',
    refresh: 'تحديث',
    partial: 'مؤشر جزئي: بعض المصادر لم تستجب أو كانت قديمة فاستُبعدت؛ أُعيد توزيع الأوزان وتظهر التغطية.',
    staleComponent: 'قديم — تجاوز حد الحداثة، ومستبعد من الحساب',
    coverage: 'تغطية المصادر',
    fetched: 'جُلب في',
    asOf: 'حتى',
    weight: 'الوزن',
    score: 'النقاط',
    unavailableComponent: 'المصدر غير متاح',
    methodology: 'المنهجية والأوزان (قابلة لإعادة الحساب)',
    methodologyLines: [
      'سلة العملات 40٪: انخفاض الدولار مقابل EUR وGBP وJPY وCHF وCNY وCAD وAUD (أسعار ECB المرجعية عبر Frankfurter). انخفاض ±10٪ خلال 30 يوماً و±20٪ خلال 90 يوماً يغطيان نقاط المكون 0-100 (60/40).',
      'مؤشر الذهب 30٪: إغلاقات PAXG/USD اليومية على Kraken (رمز مدعوم بالذهب، مُعلن كبديل تقريبي لا ذهب فوري). ±20٪ خلال 30 يوماً و±40٪ خلال 90 يوماً يغطيان النقاط (60/40).',
      'الدين العام الأمريكي 20٪: نمو إجمالي الدين العام سنوياً (بيانات الخزانة الأمريكية Fiscal Data). نمو 2٪ سنوياً = 0، و6٪ = 50، و10٪ = 100.',
      'تعادل العملة المستقرة 10٪: انحراف USDT/USD تحت دولار واحد على Kraken. حتى 0.05٪ تحت التعادل = 0، و0.5٪ = 100.',
      'النطاقات: هادئ تحت 35، مراقبة 35-55، مرتفع 55-70، عالٍ 70-85، شديد 85+. المكونات المفقودة يُعاد توزيع أوزانها؛ وأقل من مكونين (أو بلا مكون سوق) يظهر «غير متاح» بدل رقم.',
    ],
    disclaimer: 'وصف من بيانات عامة فقط. ليس تنبؤاً بانهيار ولا سعراً لـPi/PFO ولا نصيحة مالية.',
    bands: { calm: 'هادئ', watch: 'مراقبة', elevated: 'مرتفع', high: 'عالٍ', severe: 'شديد' } as Record<string, string>,
    components: {
      fxBasket: 'الدولار مقابل سلة العملات',
      gold: 'مؤشر الذهب (PAXG/USD)',
      publicDebt: 'نمو الدين العام الأمريكي',
      stablecoinPar: 'انحراف USDT عن التعادل',
    } as Record<ComponentId, string>,
    inputs: {
      usdDepreciation30dPercent: 'انخفاض الدولار 30 يوماً',
      usdDepreciation90dPercent: 'انخفاض الدولار 90 يوماً',
      goldProxyChange30dPercent: 'تغير مؤشر الذهب 30 يوماً',
      goldProxyChange90dPercent: 'تغير مؤشر الذهب 90 يوماً',
      debtGrowthYoyPercent: 'نمو الدين سنوياً',
      deviationBelowParPercent: 'تحت التعادل',
    } as Record<string, string>,
  },
} as const;

function bandClass(band: string | undefined) {
  switch (band) {
    case 'calm': return 'text-emerald-300';
    case 'watch': return 'text-cyan-200';
    case 'elevated': return 'text-amber-200';
    case 'high': return 'text-orange-300';
    case 'severe': return 'text-rose-300';
    default: return 'text-slate-300';
  }
}

async function fetchDollarStressSnapshot(): Promise<Snapshot | null> {
  try {
    const response = await fetch('/api/dollar-stress-index', {
      credentials: 'same-origin',
      cache: 'default',
      signal: AbortSignal.timeout(9000),
    });
    const data = await response.json().catch(() => null) as Snapshot | null;
    if (!response.ok || !data || (data.status !== 'connected' && data.status !== 'partial') || !data.index) return null;
    return data;
  } catch {
    return null;
  }
}

export default function DollarStressIndexPanel({ locale }: { locale: AppLocale }) {
  const copy = COPY[locale === 'ar' ? 'ar' : 'en'];
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const data = await fetchDollarStressSnapshot();
    if (data) {
      setSnapshot(data);
      setFailed(false);
    } else {
      setFailed(true);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const data = await fetchDollarStressSnapshot();
      if (!active) return;
      if (data) {
        setSnapshot(data);
        setFailed(false);
      } else {
        setFailed(true);
      }
      setLoading(false);
    };
    void load();
    const timer = window.setInterval(() => void load(), 3600_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const percent = (value: number) =>
    new Intl.NumberFormat(locale === 'ar' ? 'ar-JO' : 'en-GB', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      signDisplay: 'always',
    }).format(value) + '%';
  const plain = (value: number) =>
    new Intl.NumberFormat(locale === 'ar' ? 'ar-JO' : 'en-GB', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(value);
  const fetchedLabel = snapshot?.fetchedAtUtc && Number.isFinite(Date.parse(snapshot.fetchedAtUtc))
    ? new Intl.DateTimeFormat(locale === 'ar' ? 'ar-JO' : 'en-GB', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
      }).format(new Date(snapshot.fetchedAtUtc)) + ' UTC'
    : null;
  const index = snapshot?.index;

  return (
    <section id="dollar-stress-index" className="scroll-mt-24 rounded-2xl border border-amber-300/15 bg-slate-950/70 p-4 sm:p-5" aria-labelledby="dollar-stress-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-[0.22em] text-amber-200/80">{copy.eyebrow}</p>
          <h2 id="dollar-stress-title" className="mt-1 flex items-center gap-2 text-lg font-bold text-white">
            <Gauge className="h-5 w-5 text-amber-200" aria-hidden="true" />
            {copy.title}
          </h2>
          <p className="mt-1 max-w-3xl text-xs leading-6 text-slate-400">{copy.description}</p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs font-semibold text-slate-200 hover:bg-white/[0.06] disabled:opacity-50"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {loading ? copy.loading : copy.refresh}
        </button>
      </div>

      {failed && !index ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-100">
          <span>{copy.unavailable}</span>
          <button type="button" onClick={() => void refresh()} className="rounded-lg border border-amber-300/30 px-3 py-1.5 font-semibold hover:bg-amber-300/10">
            {copy.retry}
          </button>
        </div>
      ) : index ? (
        <>
          <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
            <p className={'text-5xl font-bold tabular-nums ' + bandClass(index.band)}>
              {plain(index.score)}
              <span className="text-base font-semibold text-slate-500"> / 100</span>
            </p>
            <div className="pb-1 text-xs text-slate-400">
              <p className={'text-sm font-bold ' + bandClass(index.band)}>{copy.bands[index.band] ?? index.band}</p>
              <p className="mt-1">
                {copy.coverage}: {plain(index.coveredWeight)} / {plain(index.totalWeight)}
                {fetchedLabel ? ' · ' + copy.fetched + ': ' + fetchedLabel : ''}
              </p>
            </div>
          </div>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/10" role="img" aria-label={copy.title + ': ' + plain(index.score) + ' / 100'}>
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-300 to-rose-400"
              style={{ width: Math.min(100, Math.max(0, index.score)) + '%' }}
            />
          </div>
          {index.partial && (
            <p role="status" className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11px] text-amber-100">
              {copy.partial}
            </p>
          )}

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {COMPONENT_ORDER.map((id) => {
              const component = snapshot?.components?.[id];
              const inputEntries = Object.entries(component?.inputs ?? {})
                .filter(([key, value]) => key in copy.inputs && typeof value === 'number');
              return (
                <article key={id} className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-100">{copy.components[id]}</h3>
                    <span className="shrink-0 rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-slate-400">
                      {copy.weight} {component?.weight ?? '—'}%
                    </span>
                  </div>
                  {component?.stale && (
                    <p role="status" className="mt-2 rounded border border-amber-400/20 bg-amber-400/5 px-2 py-1 text-[11px] text-amber-100">
                      {copy.staleComponent}
                      {typeof component.ageDays === 'number' && component.maxAgeDays
                        ? ' (' + plain(component.ageDays) + 'd / ' + component.maxAgeDays + 'd)'
                        : ''}
                    </p>
                  )}
                  {typeof component?.score === 'number' && (component.available || component.stale) ? (
                    <>
                      <p className="mt-2 text-2xl font-bold tabular-nums text-white">
                        {plain(component.score)}
                        <span className="text-xs font-semibold text-slate-500"> {copy.score}</span>
                      </p>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                        <div className="h-full rounded-full bg-amber-300" style={{ width: Math.min(100, Math.max(0, component.score)) + '%' }} />
                      </div>
                      <ul className="mt-2 space-y-1 text-[11px] text-slate-400">
                        {inputEntries.map(([key, value]) => (
                          <li key={key} className="flex justify-between gap-2">
                            <span>{copy.inputs[key]}</span>
                            <span className="font-semibold tabular-nums text-slate-200">{percent(value as number)}</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p className="mt-2 text-xs text-amber-100">{copy.unavailableComponent}</p>
                  )}
                  <p className="mt-2 text-[10px] leading-4 text-slate-500">
                    {component?.source}
                    {component?.asOf ? ' · ' + copy.asOf + ' ' + component.asOf.slice(0, 10) : ''}
                  </p>
                </article>
              );
            })}
          </div>

          <details className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3">
            <summary className="cursor-pointer text-xs font-bold text-slate-200">{copy.methodology}</summary>
            <ul className="mt-2 list-disc space-y-1.5 ps-5 text-[11px] leading-5 text-slate-400">
              {copy.methodologyLines.map((line) => <li key={line}>{line}</li>)}
            </ul>
          </details>
        </>
      ) : (
        <p role="status" className="mt-4 text-sm text-slate-300">{copy.loading}</p>
      )}

      <p className="mt-4 border-t border-white/10 pt-3 text-[10px] text-slate-500">{copy.disclaimer}</p>
    </section>
  );
}
