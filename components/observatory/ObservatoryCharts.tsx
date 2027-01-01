'use client';

import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';

import { useMemo, useState } from 'react';
import type { AppLocale, GlobalSensedSignal, LiveEvent, SelectedMapItem } from '@/lib/types';
import { buildObservatoryActivityBuckets, buildObservatoryCategoryMix, buildObservatoryDataQualitySummary, buildObservatorySourceMix } from '@/lib/observatory-analytics.mjs';

type Props = { locale: AppLocale; events: LiveEvent[]; signals: GlobalSensedSignal[]; onSelectItem: (item: SelectedMapItem) => void };

const COPY: Record<AppLocale, Record<string, string>> = withLocaleTreeFallback({
  ar: {
    title: 'رسوم النشاط والتوزيع', subtitle: 'تحليلات وصفية لبيانات اللقطة الحالية، وليست معدلات حوادث أو احتمالات تنبؤية.',
    activity: 'توزيع الطوابع الزمنية خلال 24 ساعة', events: 'سجلات مساحة العمل', signals: 'إشارات المصادر',
    activityNote: 'تُجمّع طوابع السجلات الزمنية الحالية في ست نوافذ UTC. لا تمثل سلسلة تاريخية مكتملة ولا معدل وقوع الحوادث.',
    source: 'توزيع الإشارات حسب المصدر', category: 'توزيع الإشارات حسب المجال', count: 'سجل', noData: 'لا توجد سجلات ضمن اللقطة الحالية.',
    integrity: 'سلامة سجلات المصادر', timestampCoverage: 'اكتمال الطوابع الزمنية', coordinateCoverage: 'اكتمال الإحداثيات', sourceFamilies: 'عائلات المصادر المعروفة', fresh24h: 'إشارات مؤرخة خلال 24 ساعة', integrityNote: 'تقيس هذه المؤشرات اكتمال الحقول والطوابع في اللقطة الحالية، ولا تقيس مصداقية المصدر أو التغطية الجغرافية العالمية.',
    gdacs: 'GDACS', usgs: 'USGS', emsc: 'EMSC', nasa: 'NASA EONET', osint: 'OSINT', seismic: 'زلازل', hazards: 'مخاطر طبيعية', cyber: 'سيبراني / بنية تحتية', maritime: 'بحري',
    sourceNote: 'عدد الإشارات المتاحة حالياً حسب مزود المصدر، وليس مقياساً لتغطية العالم أو موثوقية المصدر.',
    categoryNote: 'التصنيفات الموروثة من المصدر؛ قد تختلف مستويات التغطية والتحديث بين الفئات.',
  },
  en: {
    title: 'Activity and distribution charts', subtitle: 'Descriptive views of the current snapshot, not incident rates or forecast probabilities.',
    activity: 'Timestamp distribution over 24 hours', events: 'Workspace records', signals: 'Source signals',
    activityNote: 'Current record timestamps are grouped into six UTC windows. This is not a complete historical series or an incident rate.',
    source: 'Signals by source', category: 'Signals by domain', count: 'records', noData: 'No records in the current snapshot.',
    integrity: 'Source record integrity', timestampCoverage: 'Timestamp completeness', coordinateCoverage: 'Coordinate completeness', sourceFamilies: 'Recognized source families', fresh24h: 'Signals timestamped within 24h', integrityNote: 'Completeness checks describe fields and timestamps in the current snapshot, not source credibility or worldwide coverage.',
    gdacs: 'GDACS', usgs: 'USGS', emsc: 'EMSC', nasa: 'NASA EONET', osint: 'OSINT', seismic: 'Seismic', hazards: 'Natural hazards', cyber: 'Cyber / infrastructure', maritime: 'Maritime',
    sourceNote: 'Currently available signals by provider; this is not a measure of global coverage or source reliability.',
    categoryNote: 'Source-provided categories; update frequency and coverage may differ across domains.',
  },
  fr: {
    title: 'Graphiques d’activité et de répartition', subtitle: 'Vues descriptives de l’instantané actuel, pas des taux d’incident ni des probabilités prédictives.',
    activity: 'Répartition des horodatages sur 24 heures', events: 'Dossiers de l’espace de travail', signals: 'Signaux des sources',
    activityNote: 'Les horodatages actuels sont regroupés en six fenêtres UTC. Il ne s’agit pas d’une série historique complète ni d’un taux d’incident.',
    source: 'Signaux par source', category: 'Signaux par domaine', count: 'dossiers', noData: 'Aucun dossier dans l’instantané actuel.',
    integrity: 'Intégrité des dossiers sources', timestampCoverage: 'Complétude des horodatages', coordinateCoverage: 'Complétude des coordonnées', sourceFamilies: 'Familles de sources reconnues', fresh24h: 'Signaux horodatés sur 24 h', integrityNote: 'Ces contrôles décrivent les champs et horodatages de l’instantané, pas la crédibilité des sources ni la couverture mondiale.',
    gdacs: 'GDACS', usgs: 'USGS', emsc: 'EMSC', nasa: 'NASA EONET', osint: 'OSINT', seismic: 'Sismique', hazards: 'Risques naturels', cyber: 'Cyber / infrastructure', maritime: 'Maritime',
    sourceNote: 'Signaux actuellement disponibles par fournisseur; ce n’est pas une mesure de couverture mondiale ou de fiabilité.',
    categoryNote: 'Catégories fournies par les sources; fréquence de mise à jour et couverture variables.',
  },
  id: {
    title: 'Grafik aktivitas dan distribusi', subtitle: 'Tampilan deskriptif snapshot saat ini, bukan tingkat insiden atau probabilitas prediksi.',
    activity: 'Distribusi cap waktu selama 24 jam', events: 'Catatan ruang kerja', signals: 'Sinyal sumber',
    activityNote: 'Cap waktu catatan saat ini dikelompokkan ke enam jendela UTC. Ini bukan deret historis lengkap atau tingkat insiden.',
    source: 'Sinyal menurut sumber', category: 'Sinyal menurut domain', count: 'catatan', noData: 'Tidak ada catatan dalam snapshot saat ini.',
    integrity: 'Integritas catatan sumber', timestampCoverage: 'Kelengkapan cap waktu', coordinateCoverage: 'Kelengkapan koordinat', sourceFamilies: 'Keluarga sumber yang dikenal', fresh24h: 'Sinyal dengan cap waktu 24 jam', integrityNote: 'Pemeriksaan ini menjelaskan kelengkapan bidang dan waktu pada snapshot saat ini, bukan kredibilitas sumber atau cakupan global.',
    gdacs: 'GDACS', usgs: 'USGS', emsc: 'EMSC', nasa: 'NASA EONET', osint: 'OSINT', seismic: 'Seismik', hazards: 'Bahaya alam', cyber: 'Siber / infrastruktur', maritime: 'Maritim',
    sourceNote: 'Sinyal yang tersedia saat ini menurut penyedia; bukan ukuran cakupan global atau keandalan sumber.',
    categoryNote: 'Kategori dari sumber; frekuensi pembaruan dan cakupan dapat berbeda.',
  },
  vi: {
    title: 'Biểu đồ hoạt động và phân bố', subtitle: 'Chế độ xem mô tả ảnh chụp hiện tại, không phải tỷ lệ sự cố hay xác suất dự báo.',
    activity: 'Phân bố dấu thời gian trong 24 giờ', events: 'Bản ghi không gian làm việc', signals: 'Tín hiệu nguồn',
    activityNote: 'Dấu thời gian bản ghi hiện tại được nhóm thành sáu khoảng UTC. Đây không phải chuỗi lịch sử đầy đủ hay tỷ lệ sự cố.',
    source: 'Tín hiệu theo nguồn', category: 'Tín hiệu theo lĩnh vực', count: 'bản ghi', noData: 'Không có bản ghi trong ảnh chụp hiện tại.',
    integrity: 'Tính toàn vẹn bản ghi nguồn', timestampCoverage: 'Mức đầy đủ dấu thời gian', coordinateCoverage: 'Mức đầy đủ tọa độ', sourceFamilies: 'Nhóm nguồn được nhận diện', fresh24h: 'Tín hiệu có dấu thời gian trong 24 giờ', integrityNote: 'Các kiểm tra này mô tả tính đầy đủ của trường dữ liệu và dấu thời gian trong ảnh chụp hiện tại, không đánh giá độ tin cậy nguồn hay độ bao phủ toàn cầu.',
    gdacs: 'GDACS', usgs: 'USGS', emsc: 'EMSC', nasa: 'NASA EONET', osint: 'OSINT', seismic: 'Địa chấn', hazards: 'Thiên tai', cyber: 'Mạng / hạ tầng', maritime: 'Hàng hải',
    sourceNote: 'Tín hiệu hiện có theo nhà cung cấp; không phải thước đo độ bao phủ toàn cầu hay độ tin cậy của nguồn.',
    categoryNote: 'Danh mục do nguồn cung cấp; tần suất cập nhật và độ bao phủ có thể khác nhau.',
  },
});

const SOURCE_LABEL: Record<string, string> = { GDACS: 'gdacs', USGS_Seismic: 'usgs', EMSC_Seismic: 'emsc', NASA_EONET: 'nasa', OSINT_Relay: 'osint' };
const CATEGORY_LABEL: Record<string, string> = { seismic: 'seismic', natural_hazard: 'hazards', cyber_infra: 'cyber', maritime: 'maritime' };

function numberText(value: number, locale: AppLocale) {
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale, { maximumFractionDigits: 0 }).format(value);
}

function DistributionBars({ rows, locale, countLabel, emptyLabel, onSelect, selectedKey }: { rows: Array<{ key: string; label: string; count: number }>; locale: AppLocale; countLabel: string; emptyLabel: string; onSelect: (key: string) => void; selectedKey: string | null }) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  if (total === 0) return <p className="py-5 text-center text-xs text-slate-500">{emptyLabel}</p>;
  return <div className="mt-4 space-y-2">
    {rows.map((row) => (
      <button
        key={row.key}
        type="button"
        onClick={() => onSelect(row.key)}
        aria-pressed={selectedKey === row.key}
        className={`block w-full rounded-lg p-2 text-start transition focus-visible:outline-2 focus-visible:outline-cyan-300 ${selectedKey === row.key ? 'bg-cyan-300/10 ring-1 ring-cyan-200/35' : 'hover:bg-white/[0.04]'}`}
      >
        <span className="mb-1 flex items-center justify-between gap-3 text-xs">
          <span className="min-w-0 truncate font-medium text-slate-200">{row.label}</span>
          <span className="shrink-0 font-bold tabular-nums text-white">{numberText(row.count, locale)} <span className="font-normal text-slate-500">{countLabel}</span></span>
        </span>
        <span className="block h-2 overflow-hidden rounded-full bg-white/10">
          <span className="block h-full rounded-full bg-cyan-300 transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.max(0, Math.min(100, row.count / max * 100))}%` }} />
        </span>
      </button>
    ))}
  </div>;
}

export default function ObservatoryCharts({ locale, events, signals, onSelectItem }: Props) {
  const copy = COPY[locale] ?? COPY.en;
  const [windowHours, setWindowHours] = useState<6 | 24 | 168>(24);
  const [selectedSource, setSelectedSource] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const buckets = useMemo(() => buildObservatoryActivityBuckets({
    events, signals, windowHours, bucketCount: windowHours === 168 ? 7 : 6,
  }), [events, signals, windowHours]);
  const integrity = useMemo(() => buildObservatoryDataQualitySummary({ signals }), [signals]);
  const sources = useMemo(() => buildObservatorySourceMix(signals).map((item) => ({
    key: item.key, label: copy[SOURCE_LABEL[item.key] ?? item.key] ?? item.label, count: item.count,
  })), [signals, copy]);
  const categories = useMemo(() => buildObservatoryCategoryMix(signals).map((item) => ({
    key: item.key, label: copy[CATEGORY_LABEL[item.key] ?? item.key] ?? item.label, count: item.count,
  })), [signals, copy]);
  const maximum = Math.max(1, ...buckets.flatMap((bucket) => [bucket.workspaceEvents, bucket.externalSignals]));
  const chartHeight = 124;
  const chartTop = 18;
  const chartBottom = chartTop + chartHeight;
  const groupWidth = 580 / buckets.length;
  const barWidth = 20;
  const formatHour = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale, { hour: '2-digit', timeZone: 'UTC', hourCycle: 'h23' }).format(new Date(iso));
  const hasActivity = buckets.some((bucket) => bucket.workspaceEvents > 0 || bucket.externalSignals > 0);
  const chooseSignal = (predicate: (signal: GlobalSensedSignal) => boolean) => {
    const match = [...signals]
      .filter(predicate)
      .sort((a, b) => Date.parse(b.occurredAtIso || b.publishedAtIso) - Date.parse(a.occurredAtIso || a.publishedAtIso))[0];
    if (match) onSelectItem({ kind: 'global_signal', id: match.id });
  };

  return (
    <section aria-label={copy.title} className="space-y-3">
      <header>
        <h3 className="text-sm font-bold text-white">{copy.title}</h3>
        <p className="mt-1 text-xs leading-5 text-slate-400">{copy.subtitle}</p>
      </header>
      <div className="rounded-xl border border-white/10 bg-white/[0.025] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-slate-100">{copy.integrity}</h4>
          <p className="text-[10px] text-slate-500">{copy.integrityNote}</p>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
          {[
            { label: copy.timestampCoverage, value: integrity.timestampCoveragePct === null ? (locale === 'ar' ? 'غير متاح' : 'Unavailable') : numberText(integrity.timestampCoveragePct, locale) + '%' },
            { label: copy.coordinateCoverage, value: integrity.coordinateCompletenessPct === null ? (locale === 'ar' ? 'غير متاح' : 'Unavailable') : numberText(integrity.coordinateCompletenessPct, locale) + '%' },
            { label: copy.sourceFamilies, value: numberText(integrity.recognizedSourceCount, locale) + '/5' },
            { label: copy.fresh24h, value: numberText(integrity.signalsWithin24h, locale) + '/' + numberText(integrity.signalCount, locale) },
          ].map((item) => (
            <div key={item.label} className="rounded-lg border border-white/10 bg-black/20 p-3">
              <p className="text-[10px] leading-4 text-slate-400">{item.label}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-white">{item.value}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <article className="rounded-xl border border-white/10 bg-white/[0.025] p-4 sm:p-5 xl:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h4 className="text-sm font-bold text-slate-100">{copy.activity}</h4><p className="mt-1 text-[11px] text-slate-400">{copy.activityNote}</p></div>
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/20 p-1" role="group" aria-label={locale === 'ar' ? 'الفترة الزمنية للرسم' : 'Chart time range'}>
              {([6, 24, 168] as const).map((hours) => (
                <button key={hours} type="button" onClick={() => setWindowHours(hours)} aria-pressed={windowHours === hours}
                  className={`rounded-md px-2 py-1 text-[10px] font-semibold transition ${windowHours === hours ? 'bg-cyan-300/15 text-cyan-100' : 'text-slate-400 hover:text-white'}`}>
                  {hours === 168 ? '7D' : `${hours}H`}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-3 text-[10px] text-slate-300">
              <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-cyan-300" />{copy.events}</span>
              <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-violet-300" />{copy.signals}</span>
            </div>
          </div>
          {hasActivity ? (
            <div className="mt-3 overflow-x-auto">
              <svg viewBox="0 0 640 190" role="img" aria-label={copy.activity} className="h-auto min-w-[520px] w-full">
                <title>{copy.activity}</title><desc>{copy.activityNote}</desc>
                {[0, 1, 2, 3].map((tick) => {
                  const value = maximum * (3 - tick) / 3;
                  const y = chartTop + chartHeight * tick / 3;
                  return <g key={tick}><line x1="32" x2="626" y1={y} y2={y} stroke="#334155" strokeOpacity="0.55" strokeDasharray="3 4" /><text x="26" y={y + 3} textAnchor="end" fill="#94A3B8" fontSize="9">{numberText(Math.round(value), locale)}</text></g>;
                })}
                {buckets.map((bucket, index) => {
                  const center = 42 + groupWidth * (index + 0.5);
                  const eventH = bucket.workspaceEvents / maximum * chartHeight;
                  const signalH = bucket.externalSignals / maximum * chartHeight;
                  const bucketSignal = [...signals]
                    .filter((signal) => {
                      const time = Date.parse(signal.observedAtIso || signal.occurredAtIso || signal.publishedAtIso);
                      return Number.isFinite(time) && time >= Date.parse(bucket.startUtc) && time <= Date.parse(bucket.endUtc);
                    })
                    .sort((a, b) => Date.parse(b.occurredAtIso || b.publishedAtIso) - Date.parse(a.occurredAtIso || a.publishedAtIso))[0];
                  const bucketEvent = [...events]
                    .filter((event) => {
                      const time = Date.parse(event.timestamp);
                      return Number.isFinite(time) && time >= Date.parse(bucket.startUtc) && time <= Date.parse(bucket.endUtc);
                    })
                    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
                  const selectable = Boolean(bucketSignal || bucketEvent);
                  const activateBucket = () => {
                    if (bucketSignal) onSelectItem({ kind: 'global_signal', id: bucketSignal.id });
                    else if (bucketEvent) onSelectItem({ kind: 'event', id: bucketEvent.id });
                  };
                  return <g key={bucket.startUtc} role="button" tabIndex={selectable ? 0 : -1}
                    aria-label={locale === 'ar' ? `اختيار سجلات الفترة ${windowHours === 168 ? new Date(bucket.startUtc).toLocaleDateString(locale, { weekday: 'short', day: '2-digit' }) : formatHour(bucket.startUtc)}` : `Select records in bucket ${formatHour(bucket.startUtc)} UTC`}
                    aria-disabled={!selectable} onClick={activateBucket}
                    onKeyDown={(event) => { if (selectable && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); activateBucket(); } }}
                    className={selectable ? 'cursor-pointer outline-none focus-visible:opacity-75' : undefined}>
                    <rect x={center - barWidth - 2} y={chartBottom - eventH} width={barWidth} height={Math.max(1, eventH)} rx="3" fill="#67E8F9" opacity={0.85} />
                    <rect x={center + 2} y={chartBottom - signalH} width={barWidth} height={Math.max(1, signalH)} rx="3" fill="#C4B5FD" opacity={0.9} />
                    {selectable && <rect x={center - barWidth - 5} y={chartTop} width={barWidth * 2 + 10} height={chartHeight + 25} rx="5" fill="transparent" stroke="#67E8F9" strokeOpacity="0.0" />}
                    <text x={center} y="164" textAnchor="middle" fill="#CBD5E1" fontSize="10">{formatHour(bucket.startUtc)}</text>
                  </g>;
                })}
                <line x1="32" x2="626" y1={chartBottom} y2={chartBottom} stroke="#64748B" strokeOpacity="0.65" />
                <text x="626" y="183" textAnchor="end" fill="#64748B" fontSize="8">UTC</text>
              </svg>
            </div>
          ) : <p className="py-8 text-center text-xs text-slate-500">{copy.noData}</p>}
        </article>
        <article className="rounded-xl border border-white/10 bg-white/[0.025] p-4 sm:p-5">
          <h4 className="text-sm font-bold text-slate-100">{copy.source}</h4>
          <p className="mt-1 text-[11px] leading-5 text-slate-400">{copy.sourceNote}</p>
          <DistributionBars rows={sources} locale={locale} countLabel={copy.count} emptyLabel={copy.noData} selectedKey={selectedSource} onSelect={(key) => { setSelectedSource(key); chooseSignal((signal) => signal.source === key); }} />
        </article>
        <article className="rounded-xl border border-white/10 bg-white/[0.025] p-4 sm:p-5">
          <h4 className="text-sm font-bold text-slate-100">{copy.category}</h4>
          <p className="mt-1 text-[11px] leading-5 text-slate-400">{copy.categoryNote}</p>
          <DistributionBars rows={categories} locale={locale} countLabel={copy.count} emptyLabel={copy.noData} selectedKey={selectedCategory} onSelect={(key) => { setSelectedCategory(key); chooseSignal((signal) => signal.category === key); }} />
        </article>
      </div>
    </section>
  );
}