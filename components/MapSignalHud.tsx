'use client';

import { useEffect, useState } from 'react';
import { Activity, Clock3, ExternalLink, Radio, ShieldCheck } from 'lucide-react';
import type { AppLocale, GlobalSensedSignal, SelectedMapItem } from '@/lib/types';
import { compareMapSignalRecency, formatMapFeedAge, getMapFeedAgeSeconds, getMapSignalTimeline } from '@/lib/map-intelligence-workbench.mjs';

type Props = {
  locale: AppLocale;
  signals: GlobalSensedSignal[];
  lastSenseUtc: string | null;
  sourceStatus?: Record<string, string> | null;
  onSelectItem: (item: SelectedMapItem) => void;
};

const SOURCE_ROWS = [
  { key: 'usgs', label: 'USGS', color: '#67E8F9' },
  { key: 'emsc', label: 'EMSC', color: '#A78BFA' },
  { key: 'nasaEonet', label: 'NASA EONET', color: '#FBBF24' },
  { key: 'gdacs', label: 'GDACS', color: '#FB7185' },
] as const;

const COPY: Record<AppLocale, {
  title: string;
  signals: string;
  seismic: string;
  hazards: string;
  sourceStatus: string;
  independent: string;
  refreshed: string;
  feedAge: string;
  ageUnavailable: string;
  healthy: string;
  cached: string;
  partial: string;
  unavailable: string;
  unknown: string;
  latest: string;
  sourceTime: string;
  recordedByPlatform: string;
  updatedBySource: string;
  notReported: string;
  sourceLink: string;
  empty: string;
  caveat: string;
}> = {
  en: {
    title: 'INTELLIGENCE OVERLAY',
    signals: 'Signals', seismic: 'Seismic', hazards: 'Hazards',
    sourceStatus: 'SOURCE STATUS', independent: 'Provider health',
    refreshed: 'Last source check', feedAge: 'Age of source check',
    ageUnavailable: 'Age unavailable', healthy: 'Healthy', cached: 'Cached',
    partial: 'Partial', unavailable: 'Unavailable', unknown: 'Unknown',
    latest: 'LATEST GEOLOCATED SIGNALS',
    sourceTime: 'Source timestamp', recordedByPlatform: 'Observed by this platform', updatedBySource: 'Updated by source', notReported: 'Not provided', sourceLink: 'Open source record',
    empty: 'No geolocated observations in this snapshot.',
    caveat: 'Snapshot indicators only; not complete global coverage or calibrated forecasts.',
  },
  ar: {
    title: 'لوحة الاستخبارات', signals: 'الإشارات', seismic: 'زلازل', hazards: 'كوارث',
    sourceStatus: 'حالة المصادر', independent: 'صحة كل مصدر',
    refreshed: 'آخر فحص للمصادر', feedAge: 'عمر آخر فحص للمصادر',
    ageUnavailable: 'العمر غير متاح', healthy: 'سليم', cached: 'مخزن',
    partial: 'جزئي', unavailable: 'غير متاح', unknown: 'غير معروف',
    latest: 'أحدث الوقائع الجغرافية',
    sourceTime: 'وقت المصدر', recordedByPlatform: 'وقت رصد المنظومة', updatedBySource: 'آخر تحديث لدى المصدر', notReported: 'غير متوفر', sourceLink: 'فتح سجل المصدر',
    empty: 'لا توجد إشارات جغرافية في هذه اللقطة.',
    caveat: 'هذه مؤشرات للبيانات المتاحة فقط؛ ولا تمثل تغطية عالمية كاملة أو تنبؤات معايرة.',
  },
  fr: {
    title: 'SUPERPOSITION INTELLIGENCE',
    signals: 'Signaux', seismic: 'Sismique', hazards: 'Risques',
    sourceStatus: 'ÉTAT DES SOURCES', independent: 'État des fournisseurs',
    refreshed: 'Dernier contrôle des sources', feedAge: 'Âge du dernier contrôle',
    ageUnavailable: 'Âge indisponible', healthy: 'Opérationnel', cached: 'En cache',
    partial: 'Partiel', unavailable: 'Indisponible', unknown: 'Inconnu',
    latest: 'DERNIERS SIGNAUX GÉOLOCALISÉS',
    sourceTime: 'Horodatage source', recordedByPlatform: 'Observé par la plateforme', updatedBySource: 'Mis à jour par la source', notReported: 'Non fourni', sourceLink: 'Ouvrir la source',
    empty: 'Aucune observation géolocalisée dans cet instantané.',
    caveat: 'Indicateurs instantanés uniquement ; couverture mondiale non exhaustive et prévisions non calibrées.',
  },
  id: {
    title: 'LAPISAN INTELIJEN',
    signals: 'Sinyal', seismic: 'Seismik', hazards: 'Bahaya',
    sourceStatus: 'STATUS SUMBER', independent: 'Kesehatan penyedia',
    refreshed: 'Pemeriksaan sumber terakhir', feedAge: 'Usia pemeriksaan sumber',
    ageUnavailable: 'Usia tidak tersedia', healthy: 'Sehat', cached: 'Tersimpan',
    partial: 'Parsial', unavailable: 'Tidak tersedia', unknown: 'Tidak diketahui',
    latest: 'SINYAL GEOLOKASI TERBARU',
    sourceTime: 'Waktu sumber', recordedByPlatform: 'Diamati oleh platform', updatedBySource: 'Diperbarui oleh sumber', notReported: 'Tidak tersedia', sourceLink: 'Buka sumber',
    empty: 'Tidak ada observasi geolokasi dalam snapshot ini.',
    caveat: 'Hanya indikator snapshot; bukan cakupan global lengkap atau prakiraan terkalibrasi.',
  },
  vi: {
    title: 'LỚP PHỦ TRÍ TUỆ',
    signals: 'Tín hiệu', seismic: 'Địa chấn', hazards: 'Thiên tai',
    sourceStatus: 'TRẠNG THÁI NGUỒN', independent: 'Tình trạng nhà cung cấp',
    refreshed: 'Lần kiểm tra nguồn cuối', feedAge: 'Thời gian từ lần kiểm tra',
    ageUnavailable: 'Không có thông tin tuổi', healthy: 'Hoạt động', cached: 'Đã lưu đệm',
    partial: 'Một phần', unavailable: 'Không khả dụng', unknown: 'Không xác định',
    latest: 'TÍN HIỆU ĐỊA LÝ MỚI NHẤT',
    sourceTime: 'Thời điểm từ nguồn', recordedByPlatform: 'Được nền tảng ghi nhận', updatedBySource: 'Nguồn cập nhật lúc', notReported: 'Không được cung cấp', sourceLink: 'Mở bản ghi nguồn',
    empty: 'Không có quan sát địa lý trong ảnh chụp dữ liệu này.',
    caveat: 'Chỉ là chỉ báo tại thời điểm chụp; không phải độ bao phủ toàn cầu đầy đủ hay dự báo đã hiệu chỉnh.',
  },
};

function timeLabel(value: string | null, locale: AppLocale) {
  if (!value || !Number.isFinite(Date.parse(value))) return COPY[locale].ageUnavailable;
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-JO' : locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(new Date(value)) + ' UTC';
}

function safeSourceUrl(value: string | undefined) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function statusPresentation(status: string | undefined, copy: typeof COPY[AppLocale]) {
  if (status === 'ok' || status === 'live') {
    return { label: copy.healthy, tone: 'text-emerald-300' };
  }
  if (status === 'cached') {
    return { label: copy.cached, tone: 'text-amber-300' };
  }
  if (status === 'partial') {
    return { label: copy.partial, tone: 'text-amber-300' };
  }
  if (status === 'unavailable') {
    return { label: copy.unavailable, tone: 'text-slate-400' };
  }
  return { label: copy.unknown, tone: 'text-slate-500' };
}

export default function MapSignalHud({ locale, signals, lastSenseUtc, sourceStatus, onSelectItem }: Props) {
  const copy = COPY[locale];
  const [clockNow, setClockNow] = useState(() => Date.now());

  useEffect(() => {
    const refreshClock = () => setClockNow(Date.now());
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshClock();
    }, 30_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshClock();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', refreshClock);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', refreshClock);
    };
  }, []);

  const ageSeconds = getMapFeedAgeSeconds(lastSenseUtc, clockNow);
  const feedAge = ageSeconds === null
    ? copy.ageUnavailable
    : formatMapFeedAge(ageSeconds, locale === 'ar' ? 'ar-JO' : locale) ?? copy.ageUnavailable;

  const latest = [...signals]
    .filter((signal) => getMapSignalTimeline(signal).sortTimestamp !== null)
    .sort(compareMapSignalRecency)
    .slice(0, 3);
  const total = signals.length;
  const seismic = signals.filter((signal) => signal.category === 'seismic').length;
  const natural = signals.filter((signal) => signal.category === 'natural_hazard').length;

  return (
    <aside
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      aria-label={copy.title}
      className="pointer-events-auto absolute right-3 top-12 z-[12] w-[min(52vw,292px)] min-w-[156px] max-h-[min(42vh,350px)] overflow-y-auto rounded-xl border border-cyan-200/15 bg-[#06101D]/90 p-2.5 text-slate-100 shadow-[0_16px_52px_rgba(2,8,23,0.52)] backdrop-blur-xl sm:top-3 sm:w-[min(28vw,292px)] sm:p-3"
      data-testid="map-intelligence-hud"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="absolute inline-flex h-full w-full rounded-full bg-cyan-300 opacity-50 motion-safe:animate-ping motion-reduce:animate-none" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-300" />
          </span>
          <p className="truncate text-[10px] font-bold tracking-[0.12em] text-cyan-100">{copy.title}</p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-[9px] text-slate-400">
          <Radio className="h-3 w-3" aria-hidden="true" />
          {total}
        </span>
      </div>

      <div className="mt-2 rounded-lg border border-white/10 bg-white/[0.035] px-2 py-2">
        <div className="flex items-center gap-1.5 text-[9px] text-slate-300">
          <Clock3 className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{copy.refreshed}: {timeLabel(lastSenseUtc, locale)}</span>
        </div>
        <p className="mt-1 ps-[18px] text-[9px] text-cyan-100">
          {copy.feedAge}: {feedAge}
        </p>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {[
          { label: copy.signals, value: total, icon: Radio },
          { label: copy.seismic, value: seismic, icon: Activity },
          { label: copy.hazards, value: natural, icon: ShieldCheck },
        ].map((metric) => (
          <div key={metric.label} className="rounded-lg border border-white/10 bg-white/[0.045] p-2">
            <div className="flex items-center justify-between gap-1 text-slate-400">
              <span className="text-[9px]">{metric.label}</span>
              <metric.icon className="h-3 w-3" aria-hidden="true" />
            </div>
            <p className="mt-1 text-lg font-semibold tabular-nums text-white">{metric.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[10px] font-semibold text-slate-200">{copy.sourceStatus}</p>
          <span className="text-[9px] text-slate-500">{copy.independent}</span>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          {SOURCE_ROWS.map((source) => {
            const state = statusPresentation(sourceStatus?.[source.key], copy);
            return (
              <div key={source.key} className="flex min-w-0 items-center gap-1.5" aria-label={source.label + ': ' + state.label}>
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: source.color }} />
                <span className="truncate text-[10px] text-slate-300">{source.label}</span>
                <span className={`ms-auto truncate text-[9px] ${state.tone}`}>
                  {state.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-3 border-t border-white/10 pt-2.5 max-sm:hidden">
        <p className="mb-2 text-[10px] font-semibold text-slate-200">{copy.latest}</p>
        {latest.length ? (
          <div className="space-y-1.5">
            {latest.map((signal) => {
              const timeline = getMapSignalTimeline(signal);
              const sourceUrl = safeSourceUrl(signal.url);
              const sourceLabel = signal.source === 'EMSC_Seismic' ? 'EMSC'
                : signal.source === 'USGS_Seismic' ? 'USGS'
                  : signal.source === 'NASA_EONET' ? 'NASA EONET' : signal.source;
              return (
                <div key={signal.id} className="rounded-lg border border-white/[0.07] bg-black/20 p-2">
                  <button
                    type="button"
                    onClick={() => onSelectItem({ kind: 'global_signal', id: signal.id })}
                    className="group w-full text-start focus-visible:outline-2 focus-visible:outline-cyan-300"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-[10px] font-semibold text-white">{signal.title}</span>
                      <span className="shrink-0 text-[9px] text-cyan-200">{sourceLabel}</span>
                    </span>
                    <span className="mt-1 block truncate text-[9px] text-slate-400">{signal.locationName}</span>
                    <span className="mt-1 block text-[9px] text-slate-400">
                      {copy.sourceTime}: {timeline.sourceTimestamp ? timeLabel(timeline.sourceTimestamp, locale) : copy.notReported}
                    </span>
                    <span className="mt-0.5 block text-[9px] text-slate-400">
                      {copy.recordedByPlatform}: {timeline.observationTimestamp ? timeLabel(timeline.observationTimestamp, locale) : copy.notReported}
                    </span>
                    <span className="mt-0.5 block text-[9px] text-slate-400">
                      {copy.updatedBySource}: {timeline.providerUpdatedTimestamp ? timeLabel(timeline.providerUpdatedTimestamp, locale) : copy.notReported}
                    </span>
                  </button>
                  {sourceUrl && (
                    <a
                      href={sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={copy.sourceLink + ': ' + sourceLabel}
                      className="mt-1 inline-flex min-h-7 items-center gap-1 rounded px-1 text-[9px] font-semibold text-cyan-200 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-cyan-300"
                    >
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      {copy.sourceLink}
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-white/10 px-2 py-3 text-center text-[10px] text-slate-500">
            {copy.empty}
          </p>
        )}
      </div>
      <p className="mt-2 text-[9px] leading-4 text-slate-500 max-sm:hidden">
        {copy.caveat}
      </p>
    </aside>
  );
}
