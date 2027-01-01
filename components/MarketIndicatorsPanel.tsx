'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppLocale } from '@/lib/types';
import {
  getMarketIndicatorBarWidth,
  getMarketIndicatorDirection,
  isMarketIndicatorSnapshotStale,
  normalizeMarketIndicatorsSnapshot,
} from '@/lib/market-indicator-presentation.mjs';
import { useVisibilityPolling } from '@/lib/use-visibility-polling';

export type MarketIndicatorItem = {
  symbol: string;
  changePercent: number;
  closeTimeUtc?: string;
  observedAtUtc?: string;
};

export type MarketIndicatorsSnapshot = {
  status?: 'connected' | 'partial' | 'unavailable';
  source?: string;
  fetchedAtUtc?: string;
  updatedAtUtc?: string;
  coverage?: { availableSymbols?: number; requestedSymbols?: number; partial?: boolean; missingSymbols?: string[] };
  markets?: MarketIndicatorItem[];
};

type MarketPayload = MarketIndicatorsSnapshot;
type Props = {
  locale: AppLocale;
  onSnapshotChange?: (snapshot: MarketIndicatorsSnapshot | null) => void;
};

const COPY = {
  en: {
    eyebrow: 'MARKET PULSE',
    title: 'Global market indicators',
    description: '24-hour spot-market movement (percentage only) for selected global digital assets; no currency-denominated quote is displayed.',
    updated: 'Market data updated',
    refreshing: 'Refreshing…',
    unavailable: 'Live market feed is temporarily unavailable.',
    retry: 'Retry',
    source: 'Source: external public market-movement feed',
    disclaimer: 'Directional indicators only; not calibrated forecasts or PI/PFO prices, PFOs balances, or platform revenue.',
    stale: 'Showing the last valid snapshot because its source data is older than 20 minutes.',
    partial: 'Partial coverage: some symbols did not respond from any source and are missing below.',
    refreshFailed: 'The refresh failed; the last successful snapshot is retained.',
    flat: 'No change',
  },
  ar: {
    eyebrow: 'مؤشرات الأسواق',
    title: 'نبض الأسواق العالمية',
    description: 'تغيرات سوق التداول الفوري خلال 24 ساعة (نسب مئوية فقط) لأصول رقمية مختارة، دون عرض أسعار مسعّرة بعملات أخرى.',
    updated: 'آخر تحديث لبيانات السوق',
    refreshing: 'جارٍ التحديث…',
    unavailable: 'مصدر مؤشرات السوق غير متاح مؤقتاً.',
    retry: 'إعادة المحاولة',
    source: 'المصدر: موجز عام لحركة الأسواق',
    disclaimer: 'مؤشرات اتجاهية فقط؛ وليست توقعات معايرة أو أسعاراً لـ PI/PFO أو أرصدة PFOs أو إيرادات للمنصة.',
    stale: 'نعرض آخر لقطة صالحة لأن بيانات المصدر أقدم من 20 دقيقة.',
    partial: 'تغطية جزئية: بعض الرموز لم تستجب من أي مصدر وهي غائبة أدناه.',
    refreshFailed: 'تعذّر التحديث؛ ما زلنا نعرض آخر لقطة ناجحة.',
    flat: 'دون تغير',
  },
} as const;

export default function MarketIndicatorsPanel({ locale, onSnapshotChange }: Props) {
  const copy = COPY[locale === 'ar' ? 'ar' : 'en'];
  const [payload, setPayload] = useState<MarketPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const refreshInFlightRef = useRef(false);
  const refresh = useCallback(async (): Promise<boolean> => {
    if (refreshInFlightRef.current) return true;
    refreshInFlightRef.current = true;
    try {
      const response = await fetch('/api/market-indicators', {
        credentials: 'same-origin',
        cache: 'default',
        signal: AbortSignal.timeout(9000),
      });
      const raw = await response.json().catch(() => null) as unknown;
      const data = normalizeMarketIndicatorsSnapshot(raw);
      if (!response.ok || !data) {
        setFailed(true);
        return false;
      }
      setPayload(data);
      onSnapshotChange?.(data);
      setFailed(false);
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setLoading(false);
      setNow(Date.now());
      refreshInFlightRef.current = false;
    }
  }, [onSnapshotChange]);

  // 5-minute cadence while visible/online, paused (no requests, no
  // timer) while hidden/offline, immediate catch-up when due on return.
  const { refreshIfDue } = useVisibilityPolling(refresh, 300_000);
  useEffect(() => {
    // Window focus used to refetch unconditionally; now it only
    // refreshes when the 5-minute interval is actually due.
    const onFocus = () => refreshIfDue();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshIfDue]);

  const retry = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/market-indicators', {
        credentials: 'same-origin',
        cache: 'default',
        signal: AbortSignal.timeout(9000),
      });
      const raw = await response.json().catch(() => null) as unknown;
      const data = normalizeMarketIndicatorsSnapshot(raw);
      if (!response.ok || !data) {
        setFailed(true);
        onSnapshotChange?.(payload);
        return;
      }
      setPayload(data);
      onSnapshotChange?.(data);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
      setNow(Date.now());
    }
  };

  const number = (value: number) =>
    new Intl.NumberFormat(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      signDisplay: 'always',
    }).format(value);

  const updated = payload?.updatedAtUtc && Number.isFinite(Date.parse(payload.updatedAtUtc))
    ? new Intl.DateTimeFormat(locale === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(new Date(payload.updatedAtUtc)) + ' UTC'
    : null;
  const staleSnapshot = Boolean(payload && (
    failed || isMarketIndicatorSnapshotStale(payload.updatedAtUtc, now)
  ));

  return (
    <section className="rounded-2xl border border-cyan-400/15 bg-slate-950/70 p-4 sm:p-5" aria-labelledby="market-indicators-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold tracking-[0.22em] text-cyan-300">{copy.eyebrow}</p>
          <h2 id="market-indicators-title" className="mt-1 text-lg font-bold text-white">{copy.title}</h2>
          <p className="mt-1 text-xs text-slate-400">{copy.description}</p>
        </div>
        <div className="text-end text-[10px] text-slate-500">
          {updated ? <span>{copy.updated}: {updated}</span> : loading ? copy.refreshing : copy.unavailable}
        </div>
      </div>

      {payload?.status === 'partial' && payload?.markets?.length ? (
        <div role="status" className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11px] text-amber-100">
          {copy.partial}
          {payload.coverage?.availableSymbols !== undefined && payload.coverage?.requestedSymbols !== undefined
            ? ' (' + payload.coverage.availableSymbols + '/' + payload.coverage.requestedSymbols + ')'
            : ''}
          {payload.coverage?.missingSymbols?.length
            ? ': ' + payload.coverage.missingSymbols.join(', ')
            : ''}
        </div>
      ) : null}

      {staleSnapshot && payload?.markets?.length ? (
        <div role="status" className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11px] text-amber-100">
          {failed ? copy.refreshFailed : copy.stale}
        </div>
      ) : null}

      {failed && (!payload?.markets?.length) ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-100">
          <span>{copy.unavailable}</span>
          <button type="button" onClick={retry} className="rounded-lg border border-amber-300/30 px-3 py-1.5 font-semibold hover:bg-amber-300/10">
            {copy.retry}
          </button>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-7">
          {(payload?.markets ?? []).map((item) => {
            const direction = getMarketIndicatorDirection(item.changePercent);
            const positive = direction === 'positive';
            const negative = direction === 'negative';
            const trendClass = positive
              ? 'text-emerald-300'
              : negative
                ? 'text-rose-300'
                : 'text-slate-300';
            const barClass = positive
              ? 'bg-emerald-400'
              : negative
                ? 'bg-rose-400'
                : 'bg-slate-400';
            const indicator = positive ? '▲' : negative ? '▼' : '—';
            const barWidth = getMarketIndicatorBarWidth(item.changePercent);
            return (
              <div key={item.symbol} className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold tracking-wide text-slate-100">{item.symbol}</span>
                  <span className={'text-[10px] font-bold ' + trendClass} aria-hidden="true">
                    {indicator}
                  </span>
                </div>
                <div className={'mt-2 text-lg font-bold tabular-nums ' + trendClass}>
                  {number(item.changePercent)}%
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                  <div className={'h-full rounded-full ' + barClass} style={{ width: barWidth + '%' }} />
                </div>
                <div className="mt-2 text-[9px] text-slate-500">
                  {direction === 'neutral' ? copy.flat : locale === 'ar' ? 'آخر 24 ساعة' : 'Last 24 hours'}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-[10px] text-slate-500">
        <span>{copy.source}</span>
        <span>{copy.disclaimer}</span>
      </div>
    </section>
  );
}
