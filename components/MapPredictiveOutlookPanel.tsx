'use client';

import { AlertTriangle, Activity, Clock3, Layers3, TrendingDown, TrendingUp } from 'lucide-react';
import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';
import type { AppLocale, MapPredictiveOutlook, SelectedMapItem } from '@/lib/types';

const COPY = withLocaleTreeFallback({
  en: {
    eyebrow: 'PREDICTIVE OUTLOOK',
    title: 'Evidence-linked scenario outlook',
    subtitle: 'Live source activity, digital-asset breadth and transparent scenario weights.',
    ready: 'Evidence window ready',
    stale: 'Source snapshot is stale',
    insufficient: 'More independent evidence needed',
    unavailable: 'Forecast inputs unavailable',
    records24h: 'Source observations · 24h',
    sourceCoverage: 'Available source coverage',
    momentum: 'Observation momentum',
    recentVsPrevious: 'Last 6h vs previous 6h',
    rising: 'Source activity rising',
    falling: 'Source activity falling',
    steady: 'Source activity steady',
    newActivity: 'New activity · no comparison base yet',
    noBaseline: 'Not enough earlier data to compare against',
    digitalAssets: 'Digital-asset downside breadth',
    negativeOf: 'negative of',
    averageMove: 'Average 24h move',
    marketUnavailable: 'Public market sample unavailable or stale',
    crossDomain: 'Cross-domain watch',
    convergent: 'Convergent watch signal',
    mixed: 'Mixed signals',
    notObserved: 'No convergence pattern observed',
    notEnough: 'Not enough evidence',
    forecasts: 'Scenario branches',
    scenarioWeight: 'Heuristic scenario weight',
    trigger: 'Watch trigger',
    referenceAnchor: 'Illustrative reference point only',
    notImpact: 'for explanation only — not a predicted impact location and not a measurement base',
    noForecasts: 'Scenario weights are withheld until the source snapshot is fresh and at least three recent, source-attributed observations are available.',
    economicProbability: 'Economic-collapse probability',
    notCalibrated: 'NOT CALIBRATED',
    noCollapse: 'No calibrated economic-collapse probability is available. This system does not infer one from news counts or crypto prices.',
    model: 'Model',
    updated: 'Source snapshot',
    calibration: 'All scenario weights are heuristic, uncalibrated model outputs—not real-world event probabilities.',
    assetsCaveat: 'Digital-asset spot breadth is not a proxy for the whole economy and does not establish causality.',
    select: 'Open scenario on map',
  },
  ar: {
    eyebrow: 'التوقعات التحليلية',
    title: 'توقعات مرتبطة بالأدلة',
    subtitle: 'نشاط المصادر المباشر، واتساع الهبوط في الأصول الرقمية، وأوزان السيناريوهات بشفافية.',
    ready: 'نافذة الأدلة جاهزة',
    stale: 'لقطة المصادر قديمة',
    insufficient: 'نحتاج إلى أدلة مستقلة إضافية',
    unavailable: 'مدخلات التوقع غير متاحة',
    records24h: 'إشارات المصادر · 24 ساعة',
    sourceCoverage: 'تغطية المصادر المتاحة',
    momentum: 'زخم الإشارات',
    recentVsPrevious: 'آخر 6 ساعات مقابل الست السابقة',
    rising: 'نشاط المصادر يتزايد',
    falling: 'نشاط المصادر يتراجع',
    steady: 'نشاط مستقر',
    newActivity: 'نشاط جديد · لا قاعدة مقارنة سابقة بعد',
    noBaseline: 'لا بيانات سابقة كافية للمقارنة بها',
    digitalAssets: 'اتساع الهبوط في الأصول الرقمية',
    negativeOf: 'سالبة من أصل',
    averageMove: 'متوسط حركة 24 ساعة',
    marketUnavailable: 'عينة السوق العامة غير متاحة أو قديمة',
    crossDomain: 'مراقبة تقاطع المجالات',
    convergent: 'إشارة تقاطع متزامنة',
    mixed: 'إشارات مختلطة',
    notObserved: 'لم يُرصد نمط تقاطع',
    notEnough: 'الأدلة غير كافية',
    forecasts: 'فروع السيناريوهات',
    scenarioWeight: 'وزن سيناريو استدلالي',
    trigger: 'شرط المتابعة',
    referenceAnchor: 'نقطة مرجعية توضيحية فقط',
    notImpact: 'للشرح فقط — ليست موقعاً متوقعاً لوقوع الأثر ولا قاعدة قياس',
    noForecasts: 'نحجب أوزان السيناريوهات حتى تصبح لقطة المصادر حديثة وتتوافر ثلاثة رصود حديثة على الأقل ومنسوبة إلى مصادرها.',
    economicProbability: 'احتمالية الانهيار الاقتصادي',
    notCalibrated: 'غير معاير',
    noCollapse: 'لا تتوفر احتمالية معايرة للانهيار الاقتصادي. لا يستنتج النظام ذلك من أعداد الأخبار أو أسعار الأصول الرقمية.',
    model: 'النموذج',
    updated: 'لقطة المصادر',
    calibration: 'كل أوزان السيناريوهات استدلالية وغير معايرة، وليست احتمالات لأحداث واقعية.',
    assetsCaveat: 'اتساع الهبوط في الأصول الرقمية ليس بديلاً عن قياس الاقتصاد كله ولا يثبت علاقة سببية.',
    select: 'فتح السيناريو على الخريطة',
  },
});

function dateLabel(value: string | null, locale: AppLocale) {
  if (!value) return locale === 'ar' ? 'الوقت غير متاح بعد' : 'Time not available yet';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(date) + ' UTC'
    : (locale === 'ar' ? 'الوقت غير متاح بعد' : 'Time not available yet');
}

function momentumLabel(value: MapPredictiveOutlook['evidence']['momentum'], copy: typeof COPY[AppLocale]) {
  if (value === 'rising') return copy.rising;
  if (value === 'falling') return copy.falling;
  if (value === 'steady') return copy.steady;
  if (value === 'new_activity') return copy.newActivity;
  return copy.noBaseline;
}

function crossDomainLabel(value: MapPredictiveOutlook['crossDomainSignal'], copy: typeof COPY[AppLocale]) {
  if (value === 'convergent_watch') return copy.convergent;
  if (value === 'mixed') return copy.mixed;
  if (value === 'not_observed') return copy.notObserved;
  return copy.notEnough;
}

export default function MapPredictiveOutlookPanel({
  locale,
  outlook,
  onSelectItem,
}: {
  locale: AppLocale;
  outlook: MapPredictiveOutlook;
  onSelectItem: (item: SelectedMapItem) => void;
}) {
  const copy = COPY[locale === 'ar' ? 'ar' : 'en'];
  const statusLabel = outlook.status === 'ready'
    ? copy.ready
    : outlook.status === 'cached'
      ? (locale === 'ar' ? 'بيانات مخزنة مؤقتاً · ليست مباشرة' : 'Cached evidence · not live')
      : outlook.status === 'stale'
      ? copy.stale
      : outlook.status === 'unavailable'
        ? copy.unavailable
        : copy.insufficient;
  const statusTone = outlook.status === 'ready'
    ? 'border-emerald-300/25 text-emerald-200'
    : outlook.status === 'cached' || outlook.status === 'stale'
      ? 'border-amber-300/25 text-amber-200'
      : 'border-white/10 text-slate-300';
  const marketAvailable = outlook.digitalAssets.state === 'fresh' && outlook.digitalAssets.downsideBreadthPct !== null;
  // Unavailable inputs are not a measured zero: say so in words, never 0 or 0/0.
  const evidenceUnavailable = outlook.status === 'unavailable' || outlook.evidence.sourceCount === 0;

  return (
    <section
      aria-labelledby="map-predictive-outlook-title"
      data-testid="map-predictive-outlook"
      className="mx-4 my-4 overflow-hidden rounded-2xl border border-cyan-300/20 bg-[#07111E] shadow-[0_16px_48px_rgba(0,0,0,0.22)] md:mx-6"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-4 md:px-5">
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-[0.2em] text-cyan-200">{copy.eyebrow}</p>
          <h2 id="map-predictive-outlook-title" className="mt-1 text-base font-bold text-white">{copy.title}</h2>
          <p className="mt-1 text-xs leading-5 text-slate-400">{copy.subtitle}</p>
        </div>
        <span className={'inline-flex min-h-9 items-center gap-2 rounded-lg border bg-white/[0.025] px-3 py-2 text-[11px] font-semibold ' + statusTone}>
          <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />
          {statusLabel}
        </span>
      </header>

      <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4 md:p-5">
        <article className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
          <div className="flex items-center gap-2 text-[10px] text-slate-400">
            <Activity className="h-3.5 w-3.5 text-cyan-200" />{copy.records24h}
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">{evidenceUnavailable ? (locale === 'ar' ? 'غير متاح' : 'Unavailable') : outlook.evidence.records24h}</p>
          <p className="mt-1 text-[10px] text-slate-500">{evidenceUnavailable ? copy.unavailable : `${outlook.evidence.activeSourceCount}/${outlook.evidence.sourceCount} · ${copy.sourceCoverage}`}</p>
        </article>

        <article className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
          <div className="flex items-center gap-2 text-[10px] text-slate-400">
            {outlook.evidence.momentum === 'falling'
              ? <TrendingDown className="h-3.5 w-3.5 text-amber-200" />
              : <TrendingUp className="h-3.5 w-3.5 text-cyan-200" />}
            {copy.momentum}
          </div>
          <p className="mt-2 text-sm font-bold text-white">{momentumLabel(outlook.evidence.momentum, copy)}</p>
          <p className="mt-1 text-[10px] text-slate-500">{copy.recentVsPrevious}</p>
          <p className="mt-1 font-mono text-xs text-slate-300 tabular-nums">{evidenceUnavailable ? (locale === 'ar' ? 'لا مقارنة متاحة بعد' : 'No comparison available yet') : `${outlook.evidence.currentWindowRecords} / ${outlook.evidence.previousWindowRecords}`}</p>
        </article>

        <article className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
          <div className="flex items-center gap-2 text-[10px] text-slate-400">
            <TrendingDown className="h-3.5 w-3.5 text-rose-200" />{copy.digitalAssets}
          </div>
          {marketAvailable ? (
            <>
              <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">{outlook.digitalAssets.downsideBreadthPct}%</p>
              <p className="mt-1 text-[10px] text-slate-500">{outlook.digitalAssets.downsideCount} {copy.negativeOf} {outlook.digitalAssets.sampleCount}</p>
              <p className="mt-1 font-mono text-xs text-slate-300 tabular-nums">{copy.averageMove}: {outlook.digitalAssets.averageChangePct?.toFixed(2)}%</p>
            </>
          ) : (
            <p className="mt-2 text-xs leading-5 text-slate-400">{copy.marketUnavailable}</p>
          )}
        </article>

        <article className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
          <div className="flex items-center gap-2 text-[10px] text-slate-400">
            <Layers3 className="h-3.5 w-3.5 text-violet-200" />{copy.crossDomain}
          </div>
          <p className="mt-2 text-sm font-bold text-white">{crossDomainLabel(outlook.crossDomainSignal, copy)}</p>
          <p className="mt-1 text-[10px] leading-4 text-slate-500">{copy.assetsCaveat}</p>
        </article>
      </div>

      <div className="px-4 pb-4 md:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <h3 className="text-sm font-bold text-white">{copy.forecasts}</h3>
          <span className="text-[10px] text-slate-500">{copy.model}: {outlook.modelVersion}</span>
        </div>

        {outlook.forecasts.length > 0 ? (
          <div className="grid gap-3 py-4 md:grid-cols-3">
            {outlook.forecasts.map((forecast) => (
              <button
                type="button"
                key={forecast.id}
                onClick={() => onSelectItem({ kind: 'forecast', id: forecast.id })}
                aria-label={copy.select + ': ' + forecast.title}
                className="rounded-xl border border-violet-300/20 bg-violet-300/[0.035] p-3 text-start transition hover:border-violet-200/45 focus-visible:outline-2 focus-visible:outline-violet-200"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold text-violet-200">{forecast.horizonLabel}</span>
                  <span className="rounded-md border border-violet-200/20 px-2 py-1 text-[9px] text-violet-100">
                    {copy.scenarioWeight}: {forecast.scenarioWeightPct.toFixed(1)}%
                  </span>
                </div>
                <p className="mt-3 text-sm font-bold text-white">{forecast.title}</p>
                <p className="mt-2 text-[10px] leading-5 text-slate-400">{copy.trigger}: {forecast.triggerCondition}</p>
                {forecast.referenceAnchor && (
                  <p className="mt-2 text-[9px] text-amber-200/80">
                    {copy.referenceAnchor}: {forecast.referenceAnchor} · {copy.notImpact}
                  </p>
                )}
              </button>
            ))}
          </div>
        ) : (
          <p className="py-4 text-xs leading-6 text-slate-400">{copy.noForecasts}</p>
        )}

        <div className="grid gap-3 border-t border-white/10 pt-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
          <div className="flex gap-2 text-xs leading-5 text-amber-100/90">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-bold">{copy.economicProbability} · <span className="text-amber-200">{copy.notCalibrated}</span></p>
              <p className="mt-1 text-slate-400">{copy.noCollapse}</p>
              <p className="mt-1 text-[10px] text-slate-500">{copy.calibration}</p>
            </div>
          </div>
          <div className="text-start text-[10px] leading-5 text-slate-500 md:text-end">
            <p className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" />{copy.updated}: {dateLabel(outlook.asOfUtc, locale)}</p>
            <p>{outlook.evidence.sources.join(' · ') || (locale === 'ar' ? 'لا مصادر مذكورة بعد' : 'No sources listed yet')}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
