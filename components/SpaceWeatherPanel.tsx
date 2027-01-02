'use client';

import { useCallback, useState } from 'react';
import { Satellite, RefreshCw } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import { useVisibilityPolling } from '@/lib/use-visibility-polling';

type Freshness = 'live' | 'stale' | 'expired';

type Snapshot = {
  status: 'disabled' | 'connected' | 'partial' | 'stale' | 'unavailable';
  fetchedAtUtc?: string | null;
  freshness?: Freshness | null;
  kp?: {
    kp: number;
    observedAtUtc: string;
    freshness: Freshness;
    ageMinutes?: number;
  } | null;
  scales?: {
    G: { level: number; text: string | null };
    R: { level: number; text: string | null };
    S: { level: number; text: string | null };
    observedAtUtc: string;
    freshness: Freshness;
    ageMinutes?: number;
  } | null;
  alerts?: Array<{
    productId: string;
    serial: number | null;
    kind: string;
    headline: string;
    scale: string | null;
    issuedAtUtc: string;
    validUntilUtc: string | null;
    freshness: Freshness;
  }>;
  provenance?: { source: string; sourcePage: string; attribution: string; processing?: string };
};

const COPY = {
  en: {
    eyebrow: 'SPACE WEATHER · PLANETARY SIGNAL',
    title: 'Space weather (global)',
    description:
      'Planetary Kp index and official space-weather alerts/watches for the whole Earth. This is a global signal, separate from local map events — it has no location pin.',
    loading: 'Loading space weather…',
    refresh: 'Refresh',
    kp: 'Planetary Kp',
    officialScales: 'Official NOAA scales now',
    age: 'age',
    minutes: 'min',
    observed: 'Observed',
    issued: 'Issued',
    validUntil: 'Valid until',
    fetched: 'Fetched',
    noAlerts: 'No active space-weather alerts or watches right now.',
    partial: 'Partial data: one source did not respond; what is shown is labelled with its own times.',
    stale: 'Stale — shown with its original issue time, not as live data.',
    freshness: { live: 'Live', stale: 'Stale', expired: 'Expired' } as Record<Freshness, string>,
    source: 'Source',
  },
  ar: {
    eyebrow: 'طقس الفضاء · إشارة كوكبية',
    title: 'طقس الفضاء (عالمي)',
    description:
      'مؤشر Kp الكوكبي وتنبيهات ومراقبات طقس الفضاء الرسمية للأرض كلها. هذه إشارة عالمية منفصلة عن أحداث الخريطة المحلية — وليس لها دبوس موقع.',
    loading: 'جارٍ تحميل طقس الفضاء…',
    refresh: 'تحديث',
    kp: 'مؤشر Kp الكوكبي',
    officialScales: 'مقاييس NOAA الرسمية الآن',
    age: 'العمر',
    minutes: 'دقيقة',
    observed: 'رُصد في',
    issued: 'صدر في',
    validUntil: 'صالح حتى',
    fetched: 'جُلب في',
    noAlerts: 'لا تنبيهات أو مراقبات طقس فضاء نشطة حالياً.',
    partial: 'بيانات جزئية: مصدر لم يستجب؛ والمعروض موسوم بأوقاته الأصلية.',
    stale: 'قديم — يُعرض بوقت إصداره الأصلي، لا كبيانات حية.',
    freshness: { live: 'حي', stale: 'قديم', expired: 'منتهٍ' } as Record<Freshness, string>,
    source: 'المصدر',
  },
} as const;

async function fetchSpaceWeatherSnapshot(): Promise<Snapshot | null> {
  try {
    const response = await fetch('/api/space-weather', {
      credentials: 'same-origin',
      cache: 'default',
      signal: AbortSignal.timeout(9000),
    });
    const data = (await response.json().catch(() => null)) as Snapshot | null;
    if (!data) return null;
    // Disabled or unavailable renders nothing: no false signal, and no
    // developer/configuration detail is shown to users.
    if (data.status === 'disabled' || data.status === 'unavailable') return null;
    return data;
  } catch {
    return null;
  }
}

export default function SpaceWeatherPanel({ locale }: { locale: AppLocale }) {
  const copy = COPY[locale === 'ar' ? 'ar' : 'en'];
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [hidden, setHidden] = useState(false);

  const refresh = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    const data = await fetchSpaceWeatherSnapshot();
    if (data) {
      setSnapshot(data);
      setHidden(false);
    } else if (!snapshot) {
      setHidden(true);
    }
    setLoading(false);
    return data !== null;
  }, [snapshot]);

  // Alerts refresh upstream on a minutes scale and Kp is 3-hourly;
  // 15-minute visible-only polling behind the shared server cache is
  // far below the source's appropriate-use limits.
  useVisibilityPolling(refresh, 15 * 60_000);

  if (hidden && !snapshot) return null;

  const formatUtc = (value: string | null | undefined) =>
    value && Number.isFinite(Date.parse(value))
      ? new Intl.DateTimeFormat(locale === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'UTC',
        }).format(new Date(value)) + ' UTC'
      : null;

  const kp = snapshot?.kp ?? null;
  const alerts = snapshot?.alerts ?? [];

  return (
    <section
      id="space-weather"
      className="scroll-mt-24 rounded-2xl border border-cyan-300/15 bg-slate-950/70 p-4 sm:p-5"
      aria-labelledby="space-weather-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-[0.22em] text-cyan-200/80">{copy.eyebrow}</p>
          <h2 id="space-weather-title" className="mt-1 flex items-center gap-2 text-lg font-bold text-white">
            <Satellite className="h-5 w-5 text-cyan-200" aria-hidden="true" />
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

      {!snapshot ? (
        <p role="status" className="mt-4 text-sm text-slate-300">{copy.loading}</p>
      ) : (
        <>
          {snapshot.status === 'partial' && (
            <p role="status" className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11px] text-amber-100">
              {copy.partial}
            </p>
          )}
          {(snapshot.status === 'stale' || snapshot.freshness === 'stale') && (
            <p role="status" className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11px] text-amber-100">
              {copy.stale}
            </p>
          )}

          {kp && (
            <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
              <p className="text-5xl font-bold tabular-nums text-cyan-100">
                {kp.kp.toFixed(2)}
                <span className="text-base font-semibold text-slate-500"> Kp</span>
              </p>
              <div className="pb-1 text-xs text-slate-400">
                {snapshot.scales && (
                  <p className="text-sm font-bold text-slate-100">
                    {copy.officialScales}: G{snapshot.scales.G.level} · R{snapshot.scales.R.level} · S{snapshot.scales.S.level}
                    {' · '}{copy.freshness[snapshot.scales.freshness]}
                  </p>
                )}
                <p className="mt-1">
                  {copy.observed}: {formatUtc(kp.observedAtUtc)} · {copy.freshness[kp.freshness]}
                  {typeof kp.ageMinutes === 'number' ? ' · ' + copy.age + ' ' + kp.ageMinutes + ' ' + copy.minutes : ''}
                  {snapshot.fetchedAtUtc ? ' · ' + copy.fetched + ': ' + formatUtc(snapshot.fetchedAtUtc) : ''}
                </p>
              </div>
            </div>
          )}

          {alerts.length === 0 ? (
            <p className="mt-4 text-xs text-slate-400">{copy.noAlerts}</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {alerts.map((alert) => (
                <li
                  key={alert.productId + ':' + String(alert.serial) + ':' + alert.issuedAtUtc}
                  className="rounded-xl border border-white/10 bg-white/[0.025] p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="min-w-0 text-xs font-bold leading-5 text-slate-100">{alert.headline}</h3>
                    <span className="shrink-0 rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-slate-300">
                      {alert.scale ? alert.scale + ' · ' : ''}{copy.freshness[alert.freshness]}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {copy.issued}: {formatUtc(alert.issuedAtUtc)}
                    {alert.validUntilUtc ? ' · ' + copy.validUntil + ': ' + formatUtc(alert.validUntilUtc) : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}

          {snapshot.provenance && (
            <p className="mt-4 border-t border-white/10 pt-3 text-[10px] leading-4 text-slate-500">
              {copy.source}:{' '}
              <a
                href={snapshot.provenance.sourcePage}
                target="_blank"
                rel="noreferrer"
                className="underline decoration-slate-600 underline-offset-2 hover:text-slate-300"
              >
                {snapshot.provenance.source}
              </a>
              {' · '}{snapshot.provenance.attribution}
              {snapshot.provenance.processing ? ' ' + snapshot.provenance.processing : ''}
            </p>
          )}
        </>
      )}
    </section>
  );
}
