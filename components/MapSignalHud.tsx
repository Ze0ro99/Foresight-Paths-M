'use client';

import { isRtlLocale } from '@/lib/i18n';

import { useState } from 'react';
import { Activity, ChevronDown, Clock3, Radio, ShieldCheck } from 'lucide-react';
import type { AppLocale, GlobalSensedSignal, SelectedMapItem } from '@/lib/types';
import { rankDisasterSignals } from '@/lib/global-sense-normalization.mjs';
import { formatAgeLabel, freshnessState } from '@/lib/data-freshness.mjs';
import { useVisibilityPolling } from '@/lib/use-visibility-polling';

type Props = {
  locale: AppLocale;
  signals: GlobalSensedSignal[];
  lastSenseUtc: string | null;
  sourceStatus?: Record<string, string> | null;
  onSelectItem: (item: SelectedMapItem) => void;
};

// All thirteen official disaster sources the sensing route reports; the
// HUD previously listed only twelve, hiding NOA Greece (phase 28a), so a
// NOA outage was invisible here while the route reported it unavailable.
const SOURCE_ROWS = [
  { key: 'usgs', label: 'USGS', color: '#67E8F9' },
  { key: 'emsc', label: 'EMSC', color: '#A78BFA' },
  { key: 'nasaEonet', label: 'NASA EONET', color: '#FBBF24' },
  { key: 'gdacs', label: 'GDACS', color: '#FB7185' },
  { key: 'noaa', label: 'NOAA NWS', color: '#38BDF8' },
  { key: 'geonet', label: 'GeoNet NZ', color: '#34D399' },
  { key: 'ingv', label: 'INGV Italy', color: '#F472B6' },
  { key: 'bmkg', label: 'BMKG Indonesia', color: '#FACC15' },
  { key: 'jma', label: 'JMA Japan', color: '#FB923C' },
  { key: 'afad', label: 'AFAD Türkiye', color: '#2DD4BF' },
  { key: 'ga', label: 'Geoscience AU', color: '#A3E635' },
  { key: 'imo', label: 'IMO Iceland', color: '#93C5FD' },
  { key: 'noa', label: 'NOA Greece', color: '#F9A8D4' },
] as const;

function timeLabel(value: string | null, locale: AppLocale) {
  if (!value || !Number.isFinite(Date.parse(value))) return locale === 'ar' ? 'غير متاح' : 'Not available';
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', hourCycle: 'h23' }).format(new Date(value)) + ' UTC';
}

export default function MapSignalHud({ locale, signals, lastSenseUtc, sourceStatus, onSelectItem }: Props) {
  const [open, setOpen] = useState(false);
  const ar = locale === 'ar';
  const rtl = isRtlLocale(locale);
  const latest = rankDisasterSignals(signals)
    .map((signal) => {
      const occurredAtIso = signal.occurredAtIso;
      const timestamp = typeof occurredAtIso === 'string' && Number.isFinite(Date.parse(occurredAtIso))
        ? occurredAtIso
        : Number.isFinite(Date.parse(signal.publishedAtIso))
          ? signal.publishedAtIso
          : null;
      return { signal, timestamp };
    })
    .filter((entry): entry is { signal: GlobalSensedSignal; timestamp: string } => entry.timestamp !== null)
    .slice(0, 3);
  const [nowMs, setNowMs] = useState(() => Date.now());
  // Freshness-age clock: paused while hidden, refreshed immediately on
  // return so the age label is never stale; ticks offline (local only).
  useVisibilityPolling(
    () => { setNowMs(Date.now()); },
    15_000,
    { runImmediately: false, pauseWhenOffline: false },
  );
  const freshness = freshnessState(lastSenseUtc, nowMs);
  const ageLabel = formatAgeLabel(lastSenseUtc, ar, nowMs);
  // Before the first sensing snapshot lands there is no count to report:
  // showing 0 presented "no disasters" while data was still loading.
  const hasSnapshot = Boolean(lastSenseUtc && Number.isFinite(Date.parse(lastSenseUtc)));
  const total = signals.length;
  const seismic = signals.filter((signal) => signal.category === 'seismic').length;
  const natural = signals.filter((signal) => signal.category === 'natural_hazard').length;
  const metricValue = (value: number) => (hasSnapshot ? value : '—');

  return (
    <aside
      dir={rtl ? 'rtl' : 'ltr'}
      aria-label={ar ? 'مؤشرات استخبارات الخريطة' : 'Map intelligence indicators'}
      className={`pointer-events-auto absolute right-3 top-[10.75rem] z-[12] rounded-xl border border-cyan-200/15 bg-[#06101D]/90 text-slate-100 shadow-[0_16px_52px_rgba(2,8,23,0.52)] backdrop-blur-xl sm:right-14 sm:top-3 sm:max-h-[min(72vh,560px)] sm:w-[min(28vw,292px)] sm:overflow-y-auto sm:p-3 ${
        open
          ? 'max-h-[26dvh] w-[min(74vw,280px)] overflow-y-auto p-2.5'
          : 'w-auto p-1'
      }`}
      data-testid="map-intelligence-hud"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2" title={ageLabel ?? undefined}>
            {freshness.state === 'fresh' && (
              <span className="absolute inline-flex h-full w-full rounded-full bg-cyan-300 opacity-50 motion-safe:animate-ping" />
            )}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${freshness.state === 'fresh' ? 'bg-cyan-300' : freshness.state === 'aging' ? 'bg-amber-300' : 'bg-slate-500'}`} />
          </span>
          <p className={`text-[10px] font-bold tracking-[0.16em] text-cyan-100 ${open ? '' : 'max-sm:hidden'}`}>{ar ? 'لوحة الاستخبارات' : 'INTELLIGENCE OVERLAY'}</p>
          <span className={`text-[11px] font-bold tabular-nums text-cyan-50 sm:hidden ${open ? 'hidden' : ''}`} aria-label={hasSnapshot ? (ar ? `${total} إشارة` : `${total} signals`) : (ar ? 'الإشارات غير متاحة بعد' : 'Signals not loaded yet')}>{metricValue(total)}</span>
        </div>
        <span className={`inline-flex items-center gap-1 text-[9px] ${freshness.state === 'stale' || freshness.state === 'unknown' ? 'text-amber-300' : 'text-slate-400'} ${open ? '' : 'max-sm:hidden'}`}><Clock3 className="h-3 w-3" />{timeLabel(lastSenseUtc, locale)}{ageLabel ? <span className="tabular-nums">· {ageLabel}</span> : null}</span>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
          aria-label={ar ? 'طي أو فتح مؤشرات الخريطة' : 'Collapse or expand map indicators'}
          className="fp-map-touch inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-white/10 text-cyan-100 sm:hidden">
          <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      <div className={open ? '' : 'max-sm:hidden'}>

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {[
          { label: ar ? 'الإشارات' : 'Signals', value: total, icon: Radio },
          { label: ar ? 'زلازل' : 'Seismic', value: seismic, icon: Activity },
          { label: ar ? 'كوارث' : 'Hazards', value: natural, icon: ShieldCheck },
        ].map((metric) => (
          <div key={metric.label} className="rounded-lg border border-white/10 bg-white/[0.045] p-2">
            <div className="flex items-center justify-between gap-1 text-slate-400">
              <span className="text-[9px]">{metric.label}</span>
              <metric.icon className="h-3 w-3" />
            </div>
            <p key={String(metricValue(metric.value))} className="mt-1 text-lg font-semibold tabular-nums text-white motion-safe:animate-[fp-metric-pop_0.45s_ease]">{metricValue(metric.value)}</p>
          </div>
        ))}
      </div>

      <div className="mt-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[10px] font-semibold text-slate-200">{ar ? 'حالة المصادر' : 'SOURCE STATUS'}</p>
          <span className="text-[9px] text-slate-500">{ar ? 'تحديث مستقل' : 'Provider health'}</span>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          {SOURCE_ROWS.map((source) => {
            const status = sourceStatus?.[source.key] ?? 'unknown';
            const online = status === 'ok' || status === 'live';
            const cached = status === 'cached';
            const stale = status === 'stale' || status === 'delayed';
            const unavailable = status === 'unavailable' || status === 'error' || status === 'failed';
            return (
              <div key={source.key} className="flex min-w-0 items-center gap-1.5">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${online ? 'motion-safe:animate-pulse' : 'opacity-40'}`} style={{ backgroundColor: source.color }} />
                <span className="truncate text-[10px] text-slate-300">{source.label}</span>
                <span className={`ms-auto text-[9px] ${online ? 'text-emerald-300' : cached || stale ? 'text-amber-300' : 'text-slate-500'}`}>
                  {online ? (ar ? 'مباشر' : 'LIVE') : cached ? (ar ? 'مخزن' : 'CACHE') : stale ? (ar ? 'قديم' : 'STALE') : unavailable ? (ar ? 'غير متاح' : 'OFFLINE') : '—'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-3 border-t border-white/10 pt-2.5 max-sm:hidden">
        <p className="mb-2 text-[10px] font-semibold text-slate-200">{ar ? 'أبرز الوقائع الجغرافية' : 'TOP GEOLOCATED SIGNALS'}</p>
        {latest.length ? (
          <div className="space-y-1.5">
            {latest.map(({ signal, timestamp }) => (
              <button
                key={signal.id}
                type="button"
                onClick={() => onSelectItem({ kind: 'global_signal', id: signal.id })}
                className="group w-full rounded-lg border border-white/[0.07] bg-black/20 p-2 text-start transition hover:border-cyan-200/35 hover:bg-cyan-300/[0.07] focus-visible:outline-2 focus-visible:outline-cyan-300"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-[10px] font-semibold text-white">{signal.title}</span>
                  <span className="shrink-0 text-[9px] text-cyan-200">{signal.source === 'EMSC_Seismic' ? 'EMSC' : signal.source === 'USGS_Seismic' ? 'USGS' : signal.source === 'NASA_EONET' ? 'NASA' : signal.source === 'NOAA_NWS' ? 'NOAA' : signal.source.replace('_Seismic', '')}</span>
                </span>
                <span className="mt-1 block truncate text-[9px] text-slate-400">{signal.locationName} · {timeLabel(timestamp, locale)}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-white/10 px-2 py-3 text-center text-[10px] text-slate-500">
            {ar ? 'لا توجد إشارات جغرافية حالية.' : 'No geolocated observations in this snapshot.'}
          </p>
        )}
      </div>
      <p className="mt-2 text-[9px] leading-4 text-slate-500 max-sm:hidden">
        {ar ? 'المؤشرات تصف البيانات المتاحة الآن؛ لا تمثل تغطية عالمية كاملة أو تنبؤًا معايرًا.' : 'Snapshot indicators only; not complete global coverage or calibrated forecasts.'}
      </p>
      </div>
    </aside>
  );
}
