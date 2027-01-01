'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Archive, Download, ExternalLink, LocateFixed, ShieldAlert, Timer } from 'lucide-react';
import type { AppLocale, GlobalSensedSignal } from '@/lib/types';
import { isRtlLocale } from '@/lib/i18n';
import {
  DISASTER_ARCHIVE_MAX_RECORDS,
  loadDisasterArchive,
  mergeDisasterArchive,
  rankArchiveRecords,
  saveDisasterArchive,
  serializeDisasterArchive,
} from '@/lib/disaster-archive.mjs';
import { buildAftershockClocks, SEISMIC_OUTLOOK_DISCLAIMER } from '@/lib/seismic-outlook.mjs';
import { assessNearbyDanger } from '@/lib/nearby-danger.mjs';
import { useVisibilityPolling } from '@/lib/use-visibility-polling';

type ArchiveRecord = {
  key: string;
  id: string;
  source: string;
  sourceLabel: string;
  category: string;
  title: string;
  locationName: string;
  lat: number;
  lng: number;
  magnitude: number | null;
  severityLabel: string;
  occurredAtIso: string;
  firstArchivedAtIso: string;
  lastSeenAtIso: string;
  url: string | null;
};

type Props = {
  locale: AppLocale;
  signals: GlobalSensedSignal[];
};

function formatUtc(value: string, locale: AppLocale) {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '—';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale, {
    timeZone: 'UTC', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(timestamp) + ' UTC';
}

function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

/**
 * Disaster archive + probabilistic aftershock clock + nearby-danger signals.
 *
 * - Archive: every provider-confirmed event this device witnesses is kept in
 *   localStorage with source, time and magnitude/severity, so it does not
 *   vanish when the live feed window (USGS week / EMSC 72h / GDACS current)
 *   moves on. It is this device's witnessed record, not a global catalogue.
 * - Clock: Reasenberg–Jones / modified-Omori aftershock rate anchored only
 *   to a real recent mainshock; probability windows with uncertainty bands,
 *   explicitly not a certain prediction.
 * - Nearby danger: location is requested only on explicit tap, held in
 *   memory only, never stored or sent anywhere.
 */
// One shared device archive for every mounted panel (desktop inspector +
// mobile sheet): an external store over localStorage, so both instances
// always show the same record and merging stays idempotent.
const EMPTY_ARCHIVE: ArchiveRecord[] = [];
let cachedArchive: ArchiveRecord[] | null = null;
const archiveListeners = new Set<() => void>();

function archiveSnapshot(): ArchiveRecord[] {
  if (cachedArchive === null) {
    cachedArchive = loadDisasterArchive(window.localStorage) as ArchiveRecord[];
  }
  return cachedArchive;
}

function subscribeArchive(listener: () => void) {
  archiveListeners.add(listener);
  return () => { archiveListeners.delete(listener); };
}

function ingestSignals(signals: GlobalSensedSignal[]) {
  if (!signals.length) return;
  const current = archiveSnapshot();
  const merged = mergeDisasterArchive(current, signals) as ArchiveRecord[];
  if (serializeDisasterArchive(merged) === serializeDisasterArchive(current)) return;
  cachedArchive = merged;
  saveDisasterArchive(window.localStorage, merged);
  archiveListeners.forEach((listener) => listener());
}

export default function DisasterArchivePanel({ locale, signals }: Props) {
  const ar = locale === 'ar';
  const archive = useSyncExternalStore(subscribeArchive, archiveSnapshot, () => EMPTY_ARCHIVE);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [locationState, setLocationState] = useState<'idle' | 'requesting' | 'denied' | 'unavailable'>('idle');

  useEffect(() => { ingestSignals(signals); }, [signals]);

  // Aftershock/danger clock: pauses while hidden and refreshes the
  // moment the tab returns, so ages are never shown stale; a local
  // clock keeps ticking offline.
  useVisibilityPolling(
    () => { setNowMs(Date.now()); },
    60000,
    { runImmediately: false, pauseWhenOffline: false },
  );

  const clocks = useMemo(() => buildAftershockClocks(archive, nowMs, 2), [archive, nowMs]);
  const danger = useMemo(
    () => (position ? assessNearbyDanger(archive, position, nowMs) : []),
    [archive, position, nowMs],
  );
  const topDanger = danger[0];

  const enableLocation = () => {
    if (!('geolocation' in navigator)) {
      setLocationState('unavailable');
      return;
    }
    setLocationState('requesting');
    navigator.geolocation.getCurrentPosition(
      (result) => {
        // Memory only: never written to storage, never sent to a server.
        setPosition({ lat: result.coords.latitude, lng: result.coords.longitude });
        setLocationState('idle');
      },
      () => setLocationState('denied'),
      { timeout: 10000, maximumAge: 300000 },
    );
  };

  const exportArchive = () => {
    const blob = new Blob([serializeDisasterArchive(archive)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'foresight-disaster-archive.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div dir={isRtlLocale(locale) ? 'rtl' : 'ltr'} data-testid="disaster-archive-panel" className="space-y-3">
      {/* Nearby danger */}
      <section aria-label={ar ? 'إشارات الخطر للقريبين' : 'Nearby danger signals'}>
        <div className="mb-1.5 flex items-center gap-2">
          <ShieldAlert className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
          <h3 className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-300">
            {ar ? 'خطر قريب منك' : 'Danger near you'}
          </h3>
        </div>
        {topDanger ? (
          <div
            role="alert"
            className={`rounded-xl border p-2.5 text-[10px] leading-5 ${
              topDanger.level === 'critical'
                ? 'border-rose-400/60 bg-rose-500/[0.14] text-rose-100 motion-safe:animate-pulse'
                : topDanger.level === 'warning'
                  ? 'border-amber-300/50 bg-amber-400/[0.10] text-amber-100'
                  : 'border-cyan-300/30 bg-cyan-300/[0.06] text-cyan-100'
            }`}
          >
            <p className="font-bold">
              {topDanger.level === 'critical'
                ? (ar ? 'تنبيه خطر قريب' : 'Nearby danger alert')
                : topDanger.level === 'warning'
                  ? (ar ? 'تحذير: حدث قريب' : 'Warning: nearby event')
                  : (ar ? 'مراقبة: حدث في نطاقك' : 'Watch: event in your range')}
              {' · '}{topDanger.distanceKm} {ar ? 'كم' : 'km'}
            </p>
            <p>{topDanger.title} · {topDanger.severityLabel} · {formatUtc(topDanger.occurredAtIso, locale)}</p>
            <p className="opacity-80">
              {ar
                ? 'قربٌ من حدث مؤكد وقع فعلاً، لا تنبؤ بإصابتك. اتبع تحذيرات الجهات المحلية الرسمية أولاً.'
                : 'Proximity to a confirmed event that already occurred, not a prediction you will be hit. Follow official local warnings first.'}
              {danger.length > 1 ? ` (+${danger.length - 1})` : ''}
            </p>
          </div>
        ) : position ? (
          <p className="rounded-lg border border-emerald-300/25 bg-emerald-300/[0.06] p-2.5 text-[10px] leading-5 text-emerald-100">
            {ar
              ? 'لا حدث مؤكد حديث ضمن نطاق التنبيه حول موقعك الآن.'
              : 'No recent confirmed event inside the alert radius around you right now.'}
          </p>
        ) : (
          <p className="text-[10px] leading-5 text-slate-500">
            {ar
              ? 'فعّل الموقع ليصلك تنبيه بصري إذا وقع حدث مؤكد قريب منك. موقعك يُستخدم في ذاكرة جهازك فقط: لا يُخزَّن ولا يُرسَل لأي خادم.'
              : 'Enable location for a visual alert if a confirmed event occurs near you. Your position is used only in this device’s memory: never stored, never sent to any server.'}
          </p>
        )}
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {!position ? (
            <button type="button" onClick={enableLocation} disabled={locationState === 'requesting'}
              className="inline-flex items-center gap-1.5 rounded-md border border-rose-300/30 bg-rose-300/[0.07] px-2.5 py-1.5 text-[10px] font-semibold text-rose-100 hover:bg-rose-300/[0.13] disabled:opacity-50">
              <LocateFixed className="h-3 w-3" aria-hidden="true" />
              {locationState === 'requesting'
                ? (ar ? 'جارٍ طلب الموقع…' : 'Requesting location…')
                : (ar ? 'تفعيل تنبيه القرب' : 'Enable nearby alerts')}
            </button>
          ) : (
            <button type="button" onClick={() => { setPosition(null); setLocationState('idle'); }}
              className="rounded-md border border-white/15 px-2.5 py-1.5 text-[10px] font-semibold text-slate-300 hover:bg-white/[0.06]">
              {ar ? 'إيقاف وحذف موقعي من الذاكرة' : 'Stop and clear my position'}
            </button>
          )}
          {locationState === 'denied' && (
            <span className="text-[10px] text-amber-200/90">
              {ar ? 'رُفض إذن الموقع؛ التنبيه متوقف.' : 'Location permission denied; alerts are off.'}
            </span>
          )}
          {locationState === 'unavailable' && (
            <span className="text-[10px] text-amber-200/90">
              {ar ? 'الموقع غير متاح على هذا الجهاز.' : 'Geolocation is unavailable on this device.'}
            </span>
          )}
        </div>
      </section>

      {/* Probabilistic aftershock clock */}
      <section aria-label={ar ? 'ساعة الهزات الارتدادية المحتملة' : 'Probabilistic aftershock clock'}>
        <div className="mb-1.5 flex items-center gap-2">
          <Timer className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
          <h3 className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-300">
            {ar ? 'ساعة زلزال محتمل (احتمالية)' : 'Possible-quake clock (probabilistic)'}
          </h3>
        </div>
        {clocks.length ? clocks.map((clock) => (
          <div key={clock.mainshock.id} className="mb-2 rounded-xl border border-amber-300/25 bg-amber-300/[0.05] p-2.5 text-[10px] leading-5 text-slate-200">
            <p className="font-bold text-amber-100">
              {ar ? 'بعد' : 'After'} M{clock.mainshock.magnitude.toFixed(1)} · {clock.mainshock.locationName}
            </p>
            <p className="text-slate-400">
              {clock.mainshock.sourceLabel} · {formatUtc(clock.mainshock.occurredAtIso, locale)}
              {' · '}{ar ? `قبل ${clock.mainshock.ageDays} يوم` : `${clock.mainshock.ageDays} days ago`}
            </p>
            {clock.targets.map((target) => (
              <div key={target.minMagnitude} className="mt-1.5 border-t border-white/[0.07] pt-1.5">
                <p className="font-semibold">
                  {ar ? `هزة ارتدادية ≥ M${target.minMagnitude.toFixed(1)}` : `Aftershock ≥ M${target.minMagnitude.toFixed(1)}`}
                  {target.isBathThreshold ? (ar ? ' (عتبة باث)' : ' (Båth threshold)') : ''}
                </p>
                <p className="tabular-nums text-slate-300">
                  {target.windows.map((w) => (
                    <span key={w.horizonDays} className="me-2">
                      {w.horizonDays === 1 ? (ar ? '24 ساعة' : '24h') : `${w.horizonDays}${ar ? ' يوم' : 'd'}`}
                      {': '}<strong className="text-amber-100">{percent(w.probability)}</strong>
                      {' '}({percent(w.probabilityLow)}–{percent(w.probabilityHigh)})
                    </span>
                  ))}
                </p>
                <p className="text-slate-400">
                  {ar ? 'نافذة الساعة (احتمال متراكم 25% ← 50% ← 75%): ' : 'Clock window (cumulative chance 25% → 50% → 75%): '}
                  {[target.clockWindow.chance25AtIso, target.clockWindow.chance50AtIso, target.clockWindow.chance75AtIso]
                    .map((value) => (value ? formatUtc(value, locale) : (ar ? 'قد لا يبلغها خلال 30 يوماً' : 'may not reach it within 30 days')))
                    .join(' ← ')}
                </p>
              </div>
            ))}
          </div>
        )) : (
          <p className="rounded-lg border border-dashed border-white/10 p-2.5 text-[10px] leading-5 text-slate-500">
            {ar
              ? 'لا ساعة الآن: لا زلزال رئيسي مؤكد ≥ M5.5 خلال آخر 30 يوماً في السجل. لا نخترع زلزالاً قادماً بلا مرساة حقيقية.'
              : 'No clock right now: no confirmed M5.5+ mainshock in the past 30 days on record. We do not invent a pending quake without a real anchor.'}
          </p>
        )}
        <p className="text-[9px] leading-4 text-amber-200/80">
          {ar ? SEISMIC_OUTLOOK_DISCLAIMER.ar : SEISMIC_OUTLOOK_DISCLAIMER.en}
        </p>
      </section>

      {/* Disaster archive */}
      <section aria-label={ar ? 'أرشيف الكوارث الموثق' : 'Documented disaster archive'}>
        <div className="mb-1.5 flex items-center gap-2">
          <Archive className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
          <h3 className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-300">
            {ar ? 'أرشيف الكوارث — لا تختفي' : 'Disaster archive — never disappears'}
          </h3>
          <span className="ms-auto font-mono text-[10px] tabular-nums text-slate-400">{archive.length}</span>
          {archive.length > 0 && (
            <button type="button" onClick={exportArchive}
              className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2 py-1 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06]">
              <Download className="h-3 w-3" aria-hidden="true" />{ar ? 'تصدير' : 'Export'}
            </button>
          )}
        </div>
        <p className="mb-2 text-[9px] leading-4 text-slate-500">
          {ar
            ? `كل حدث مؤكد يرصده جهازك يُحفظ هنا بمصدره ووقته وقدره/خطره، ويبقى بعد انتهاء نافذة البث الحي. سجل هذا الجهاز (حتى ${DISASTER_ARCHIVE_MAX_RECORDS} حدثاً، الأبرز لا يُحذف أولاً)، لا كتالوج عالمي كامل.`
            : `Every confirmed event this device witnesses is kept here with its source, time and magnitude/severity, surviving the live feed window. This device’s record (up to ${DISASTER_ARCHIVE_MAX_RECORDS} events, prominent ones evicted last), not a complete global catalogue.`}
        </p>
        {archive.length ? (
          <div className="max-h-64 space-y-1.5 overflow-y-auto pe-1">
            {rankArchiveRecords(archive, nowMs).slice(0, 40).map((record) => (
              <div key={record.key} className="rounded-lg border border-white/[0.07] bg-black/20 p-2 text-[10px] leading-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 font-semibold text-slate-100">{record.title}</p>
                  <span className="shrink-0 font-mono font-bold text-amber-200/90">
                    {record.magnitude !== null ? `M${record.magnitude.toFixed(1)}` : record.severityLabel}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-400">
                  {record.sourceLabel} · {formatUtc(record.occurredAtIso, locale)} · {record.locationName}
                </p>
                {record.url && (
                  <a href={record.url} target="_blank" rel="noreferrer"
                    className="mt-1 inline-flex min-h-11 items-center gap-1 rounded-md px-2 -ms-2 font-semibold text-cyan-200 hover:underline">
                    {ar ? 'سجل المصدر' : 'Source record'}<ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-white/10 p-2.5 text-[10px] leading-5 text-slate-500">
            {ar
              ? 'الأرشيف فارغ بعد؛ سيُملأ تلقائياً من أول إشارات مؤكدة تصل.'
              : 'Archive is empty yet; it fills automatically from the first confirmed signals.'}
          </p>
        )}
      </section>
    </div>
  );
}
