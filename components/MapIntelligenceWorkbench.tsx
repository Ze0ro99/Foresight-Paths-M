'use client';

import { isRtlLocale } from '@/lib/i18n';

import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';

import { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, Clock3, Globe2, Radio, TrendingUp } from 'lucide-react';
import type { AppLocale, ForecastBranch, GlobalSensedSignal, MapPredictiveOutlook, SelectedMapItem } from '@/lib/types';
import { buildMapIntelligenceSnapshot } from '@/lib/map-intelligence-workbench.mjs';
import {
  buildConvergence, buildScenarioSeed, eventAgeBucket, filterSignals,
  nearbyContext, safeHttpsUrl, CONVERGENCE_CELL_DEGREES, CONVERGENCE_WINDOW_HOURS,
} from '@/lib/map-convergence.mjs';
import MapPredictiveOutlookPanel from './MapPredictiveOutlookPanel';

type DeskTab = 'observations' | 'convergence' | 'forecasts' | 'risk';
type Props = {
  locale: AppLocale;
  signals: GlobalSensedSignal[];
  forecasts: ForecastBranch[];
  lastSenseUtc: string | null;
  sourceStatus?: Record<string, string> | null;
  coverageNote?: string | null;
  outlook: MapPredictiveOutlook;
  onSelectItem: (item: SelectedMapItem) => void;
};

const COPY: Record<AppLocale, {
  eyebrow: string; title: string; subtitle: string; observations: string; forecasts: string; risk: string;
  fresh: string; stale: string; cached: string; unavailable: string; refreshed: string; poll: string;
  emptySignals: string; emptyForecasts: string; source: string; observed: string; severity: string;
  horizon: string; modelWeight: string; complement: string; disclaimer: string;
  categories: Record<string, string>; sources: Record<string, string>;
  noFearIndex: string; healthCaveat: string; sourceCoverage: string; partial: string; connected: string; observationCountLabel: string;
}> = withLocaleTreeFallback({
  en: {
    eyebrow: 'LIVE MAP INTELLIGENCE', title: 'Map signal desk',
    subtitle: 'Source-attributed observations, scenario branches and coverage controls linked to the map.',
    observations: 'Observations', forecasts: 'Forecasts', risk: 'Risk families',
    fresh: 'Sources updated just now', stale: 'Source data is getting old', cached: 'Saved copy (not live)', unavailable: 'No successful update recorded yet',
    refreshed: 'Last fetch (UTC)', poll: 'Refresh target: 90 seconds · upstream timing varies',
    emptySignals: 'No located observations are available from the connected sources yet. This is an honest empty state — nothing is invented to fill it.',
    emptyForecasts: 'No forecast scenarios for the current sources yet, because there is not enough comparison history. No invented forecasts are shown.',
    source: 'Source', observed: 'Observed', severity: 'Source severity',
    horizon: 'Horizon', modelWeight: 'Model weight', complement: 'Complementary weight',
    disclaimer: 'Scenario weights are heuristic and uncalibrated. The complementary value is the remainder of the model weight, not a calibrated real-world probability.',
    categories: { seismic: 'Seismic', natural_hazard: 'Natural hazards', cyber_infra: 'Cyber / infrastructure', maritime: 'Maritime' },
    sources: { USGS_Seismic: 'USGS', EMSC_Seismic: 'EMSC', NASA_EONET: 'NASA EONET', GDACS: 'GDACS', NOAA_NWS: 'NOAA NWS', GeoNet_Seismic: 'GeoNet', INGV_Seismic: 'INGV', BMKG_Seismic: 'BMKG', JMA_Seismic: 'JMA', AFAD_Seismic: 'AFAD', GA_Seismic: 'Geoscience Australia', IMO_Seismic: 'IMO Iceland', NOA_Seismic: 'NOA Greece', OSINT_Relay: 'OSINT relay' },
    noFearIndex: 'No verified global fear/sentiment index is connected. This desk shows observed signal counts, not an invented fear score.',
    healthCaveat: 'Public-health coverage currently comes through categorized news; no dedicated, validated outbreak-alert source is represented in this map snapshot.',
    sourceCoverage: 'Source coverage', partial: 'Partial', connected: 'Connected', observationCountLabel: 'observations',
  },
  ar: {
    eyebrow: 'استخبارات الخريطة المباشرة', title: 'مركز إشارات الخريطة',
    subtitle: 'رصد منسوب إلى مصادره، وفروع سيناريوهات، ومتابعة التغطية المرتبطة بالخريطة.',
    observations: 'الرصد', forecasts: 'التنبؤات', risk: 'عائلات المخاطر',
    fresh: 'استجابة المصادر حديثة', stale: 'استجابة المصادر قديمة', cached: 'بيانات مخزنة (ليست مباشرة)', unavailable: 'لا يوجد تحديث ناجح مسجل',
    refreshed: 'آخر جلب (UTC)', poll: 'التحديث المستهدف: 90 ثانية · توقيت المصادر يختلف',
    emptySignals: 'لا توجد حاليًا إشارات محددة الموقع من المصادر المتصلة. هذه حالة فارغة صادقة — لا يُختلق شيء لملئها.',
    emptyForecasts: 'لا توجد سيناريوهات توقعات لمجموعة المصادر الحالية بعد، لأن قاعدة المقارنة غير كافية. لن تظهر توقعات مختلقة.',
    source: 'المصدر', observed: 'وقت الرصد', severity: 'شدة المصدر',
    horizon: 'الأفق الزمني', modelWeight: 'وزن النموذج', complement: 'الوزن المكمل',
    disclaimer: 'أوزان السيناريوهات استدلالية وغير معايرة. القيمة المكملة هي بقية وزن النموذج وليست احتمالًا واقعيًا معايرًا.',
    categories: { seismic: 'زلازل', natural_hazard: 'كوارث طبيعية', cyber_infra: 'سيبراني / بنية تحتية', maritime: 'ملاحة وبحار' },
    sources: { USGS_Seismic: 'هيئة المسح الجيولوجي الأمريكية', EMSC_Seismic: 'مركز الزلازل الأوروبي المتوسطي', NASA_EONET: 'أحداث NASA الطبيعية', GDACS: 'تنبيهات الكوارث العالمية', NOAA_NWS: 'الأرصاد الأمريكية', GeoNet_Seismic: 'زلازل نيوزيلندا', INGV_Seismic: 'زلازل إيطاليا', BMKG_Seismic: 'زلازل إندونيسيا', JMA_Seismic: 'زلازل اليابان', AFAD_Seismic: 'زلازل تركيا', GA_Seismic: 'زلازل أستراليا', IMO_Seismic: 'زلازل آيسلندا', NOA_Seismic: 'زلازل اليونان', OSINT_Relay: 'مصادر مفتوحة' },
    noFearIndex: 'لا يوجد مؤشر خوف أو معنويات عالمي موثق متصل حاليًا. يعرض المركز أعداد الإشارات المرصودة ولا يخترع مؤشر خوف.',
    healthCaveat: 'تغطية الصحة العامة تأتي حاليًا عبر تصنيفات الأخبار؛ لا يمثل هذا العرض مصدرًا متخصصًا ومتحققًا لتنبيهات تفشي الأمراض.',
    sourceCoverage: 'تغطية المصادر', partial: 'جزئية', connected: 'متصل', observationCountLabel: 'إشارات مرصودة',
  },
  fr: {
    eyebrow: 'INTELLIGENCE CARTOGRAPHIQUE', title: 'Centre des signaux',
    subtitle: 'Observations attribuées aux sources, scénarios et état de couverture liés à la carte.',
    observations: 'Observations', forecasts: 'Prévisions', risk: 'Familles de risques',
    fresh: 'Flux récent', stale: 'Flux obsolète', cached: 'Observation en cache (non directe)', unavailable: 'Aucune actualisation réussie',
    refreshed: 'Dernière lecture (UTC)', poll: 'Actualisation cible : 90 s · délais amont variables',
    emptySignals: 'Aucune observation géolocalisée valide provenant des flux connectés.',
    emptyForecasts: 'Aucun scénario disponible pour les sources actuelles.',
    source: 'Source', observed: 'Observé', severity: 'Gravité source',
    horizon: 'Horizon', modelWeight: 'Poids du modèle', complement: 'Poids complémentaire',
    disclaimer: 'Les poids sont heuristiques et non calibrés. Le complément est le reste du poids du modèle, pas une probabilité réelle calibrée.',
    categories: { seismic: 'Sismique', natural_hazard: 'Aléas naturels', cyber_infra: 'Cyber / infrastructure', maritime: 'Maritime' },
    sources: { USGS_Seismic: 'USGS', EMSC_Seismic: 'EMSC', NASA_EONET: 'NASA EONET', GDACS: 'GDACS', NOAA_NWS: 'NOAA NWS', GeoNet_Seismic: 'GeoNet', INGV_Seismic: 'INGV', BMKG_Seismic: 'BMKG', JMA_Seismic: 'JMA', AFAD_Seismic: 'AFAD', GA_Seismic: 'Geoscience Australia', IMO_Seismic: 'IMO Iceland', NOA_Seismic: 'NOA Greece', OSINT_Relay: 'Relais OSINT' },
    noFearIndex: 'Aucun indice mondial vérifié de peur/sentiment n’est connecté. Seuls les nombres de signaux observés sont affichés.',
    healthCaveat: 'La santé publique est actuellement couverte par les catégories de nouvelles ; aucun flux dédié et validé d’alertes épidémiques n’est représenté ici.',
    sourceCoverage: 'Couverture des sources', partial: 'Partielle', connected: 'Connecté', observationCountLabel: 'observations',
  },
  id: {
    eyebrow: 'INTELIJEN PETA LANGSUNG', title: 'Pusat sinyal peta',
    subtitle: 'Observasi bersumber, cabang skenario, dan cakupan data yang terhubung ke peta.',
    observations: 'Observasi', forecasts: 'Prakiraan', risk: 'Kelompok risiko',
    fresh: 'Umpan terbaru', stale: 'Umpan kedaluwarsa', cached: 'Observasi cache (bukan langsung)', unavailable: 'Belum ada pembaruan berhasil',
    refreshed: 'Pengambilan terakhir (UTC)', poll: 'Target pembaruan: 90 detik · waktu sumber bervariasi',
    emptySignals: 'Tidak ada observasi berkoordinat valid dari umpan yang terhubung.',
    emptyForecasts: 'Tidak ada cabang skenario untuk kumpulan sumber saat ini.',
    source: 'Sumber', observed: 'Diamati', severity: 'Tingkat sumber',
    horizon: 'Horizon', modelWeight: 'Bobot model', complement: 'Bobot pelengkap',
    disclaimer: 'Bobot skenario bersifat heuristik dan belum terkalibrasi. Nilai pelengkap adalah sisa bobot model, bukan probabilitas dunia nyata yang terkalibrasi.',
    categories: { seismic: 'Seismik', natural_hazard: 'Bahaya alam', cyber_infra: 'Siber / infrastruktur', maritime: 'Maritim' },
    sources: { USGS_Seismic: 'USGS', EMSC_Seismic: 'EMSC', NASA_EONET: 'NASA EONET', GDACS: 'GDACS', NOAA_NWS: 'NOAA NWS', GeoNet_Seismic: 'GeoNet', INGV_Seismic: 'INGV', BMKG_Seismic: 'BMKG', JMA_Seismic: 'JMA', AFAD_Seismic: 'AFAD', GA_Seismic: 'Geoscience Australia', IMO_Seismic: 'IMO Iceland', NOA_Seismic: 'NOA Greece', OSINT_Relay: 'Relay OSINT' },
    noFearIndex: 'Belum ada indeks ketakutan/sentimen global terverifikasi yang terhubung. Panel menampilkan jumlah sinyal, bukan skor rekaan.',
    healthCaveat: 'Cakupan kesehatan publik saat ini berasal dari kategori berita; belum ada umpan peringatan wabah khusus yang tervalidasi.',
    sourceCoverage: 'Cakupan sumber', partial: 'Parsial', connected: 'Terhubung', observationCountLabel: 'observasi',
  },
  vi: {
    eyebrow: 'TRÍ TUỆ BẢN ĐỒ TRỰC TIẾP', title: 'Trung tâm tín hiệu bản đồ',
    subtitle: 'Quan sát có nguồn, nhánh kịch bản và tình trạng bao phủ dữ liệu liên kết với bản đồ.',
    observations: 'Quan sát', forecasts: 'Dự báo', risk: 'Nhóm rủi ro',
    fresh: 'Nguồn dữ liệu mới', stale: 'Nguồn dữ liệu đã cũ', cached: 'Quan sát đã lưu đệm (không trực tiếp)', unavailable: 'Chưa ghi nhận lần cập nhật thành công',
    refreshed: 'Lần lấy dữ liệu cuối (UTC)', poll: 'Mục tiêu làm mới: 90 giây · thời gian nguồn thay đổi',
    emptySignals: 'Không có quan sát địa lý hợp lệ từ các nguồn đã kết nối.',
    emptyForecasts: 'Không có nhánh kịch bản cho tập nguồn hiện tại.',
    source: 'Nguồn', observed: 'Thời điểm quan sát', severity: 'Mức độ từ nguồn',
    horizon: 'Khung thời gian', modelWeight: 'Trọng số mô hình', complement: 'Trọng số bổ sung',
    disclaimer: 'Trọng số kịch bản mang tính heuristic và chưa được hiệu chỉnh. Giá trị bổ sung là phần còn lại của trọng số mô hình, không phải xác suất thực tế đã hiệu chỉnh.',
    categories: { seismic: 'Địa chấn', natural_hazard: 'Thiên tai', cyber_infra: 'An ninh mạng / hạ tầng', maritime: 'Hàng hải' },
    sources: { USGS_Seismic: 'USGS', EMSC_Seismic: 'EMSC', NASA_EONET: 'NASA EONET', GDACS: 'GDACS', NOAA_NWS: 'NOAA NWS', GeoNet_Seismic: 'GeoNet', INGV_Seismic: 'INGV', BMKG_Seismic: 'BMKG', JMA_Seismic: 'JMA', AFAD_Seismic: 'AFAD', GA_Seismic: 'Geoscience Australia', IMO_Seismic: 'IMO Iceland', NOA_Seismic: 'NOA Greece', OSINT_Relay: 'OSINT relay' },
    noFearIndex: 'Chưa có chỉ số sợ hãi/tâm lý toàn cầu đã xác minh được kết nối. Bảng chỉ hiển thị số tín hiệu quan sát.',
    healthCaveat: 'Y tế công cộng hiện được bao phủ qua danh mục tin tức; bản đồ chưa có nguồn cảnh báo bùng phát dịch chuyên biệt đã xác thực.',
    sourceCoverage: 'Độ bao phủ nguồn', partial: 'Một phần', connected: 'Đã kết nối', observationCountLabel: 'tín hiệu quan sát',
  },
});


// Phase29b convergence desk copy. English/Arabic authored; other locales
// intentionally fall back to English here rather than shipping unreviewed
// machine translation for method/limits wording.
const COPY29 = {
  en: {
    convergence: 'Convergence', search: 'Search place, title, source…',
    allAges: 'Any event age', last24: 'Event ≤ 24 h', last72: 'Event ≤ 72 h',
    showing: (n: number, total: number) => `Showing ${n} of ${total} sensed signals`,
    details: 'Details', hideDetails: 'Hide details', openOnMap: 'Open on map',
    eventTime: 'Event time (UTC)', fetchedTime: 'Fetched (UTC)', eventAge: 'Event age',
    recent: 'recent (≤24 h)', aging: 'aging (24–72 h)', older: 'older (>72 h)', unknownAge: 'age unknown',
    sourceLink: 'Source record', nearby: (n: number) => `${n} other signal(s) within 500 km / 72 h`,
    methodTitle: 'How convergence is grouped — and its limits',
    method: `Signals are grouped in ~${CONVERGENCE_CELL_DEGREES}° map cells split after ${CONVERGENCE_WINDOW_HOURS} h gaps. A group counts as convergence only with ≥2 independent source families or ≥2 categories; seismic catalogues are one family, so related shaking is activity, not independent confirmation. The attention index (families ≤40 + categories ≤25 + recency ≤20 + count ≤15) only orders reading — it is uncalibrated and is not a probability or a forecast. Coverage is partial: no signal here does not mean nothing happened.`,
    gate: 'No explosion/conflict-event layer is shown: no licensed, official, free feed for that is connected, so events keep the honest category their own source assigned and news is never relabelled as explosions.',
    convergentTitle: 'Convergent groups', activityTitle: 'Activity only (single source family)',
    emptyConvergent: 'No convergent group in the current sensed signals. That is a coverage statement, not an all-clear.',
    emptyActivity: 'No multi-signal single-family activity group right now.',
    signalsWord: 'signals', familiesWord: 'source families', categoriesWord: 'categories',
    spanWord: 'span', hoursWord: 'h', radiusWord: 'radius ≈', kmWord: 'km',
    attention: 'Attention index (uncalibrated)', components: { families: 'families', categories: 'categories', recency: 'recency', signals: 'signals' } as Record<string, string>,
    members: 'Member signals', seed: 'Build scenario seed', copySeed: 'Copy seed', copied: 'Copied',
    seedHint: 'Editable draft with declared assumptions. Nothing is saved or sent.',
  },
  ar: {
    convergence: 'التقارب', search: 'ابحث عن مكان أو عنوان أو مصدر…',
    allAges: 'أي عمر للحدث', last24: 'حدث ≤ 24 ساعة', last72: 'حدث ≤ 72 ساعة',
    showing: (n: number, total: number) => `عرض ${n} من ${total} إشارة مرصودة`,
    details: 'التفاصيل', hideDetails: 'إخفاء التفاصيل', openOnMap: 'افتح على الخريطة',
    eventTime: 'وقت الحدث (UTC)', fetchedTime: 'وقت الجلب (UTC)', eventAge: 'عمر الحدث',
    recent: 'حديث (≤24 ساعة)', aging: 'يتقادم (24–72 ساعة)', older: 'أقدم (>72 ساعة)', unknownAge: 'العمر غير معروف',
    sourceLink: 'سجل المصدر', nearby: (n: number) => `${n} إشارة أخرى ضمن 500 كم / 72 ساعة`,
    methodTitle: 'كيف يُجمَّع التقارب — وحدوده',
    method: `تُجمَّع الإشارات في خلايا خريطة ~${CONVERGENCE_CELL_DEGREES}° وتُفصل بعد فجوات ${CONVERGENCE_WINDOW_HOURS} ساعة. لا تُعد المجموعة تقارباً إلا بعائلتي مصادر مستقلتين على الأقل أو فئتين على الأقل؛ كتالوجات الزلازل عائلة واحدة، فالهزات المتقاربة نشاط لا تأكيد مستقل. مؤشر الانتباه (عائلات ≤40 + فئات ≤25 + حداثة ≤20 + عدد ≤15) يرتّب القراءة فقط — غير معاير وليس احتمالاً ولا تنبؤاً. التغطية جزئية: غياب إشارة هنا لا يعني أن شيئاً لم يحدث.`,
    gate: 'لا تُعرض طبقة أحداث تفجير/نزاع: لا مصدر رسمي مجاني مرخّص لذلك متصل حالياً، فتبقى الأحداث بتصنيف مصدرها الصادق ولا تُسمّى الأخبار تفجيرات أبداً.',
    convergentTitle: 'مجموعات متقاربة', activityTitle: 'نشاط فقط (عائلة مصادر واحدة)',
    emptyConvergent: 'لا مجموعة متقاربة في الإشارات المرصودة حالياً. هذا بيان تغطية، لا إعلان أمان.',
    emptyActivity: 'لا مجموعة نشاط متعددة الإشارات من عائلة واحدة الآن.',
    signalsWord: 'إشارة', familiesWord: 'عائلات مصادر', categoriesWord: 'فئات',
    spanWord: 'الامتداد', hoursWord: 'ساعة', radiusWord: 'نصف القطر ≈', kmWord: 'كم',
    attention: 'مؤشر الانتباه (غير معاير)', components: { families: 'العائلات', categories: 'الفئات', recency: 'الحداثة', signals: 'الإشارات' } as Record<string, string>,
    members: 'إشارات المجموعة', seed: 'ابنِ بذرة سيناريو', copySeed: 'انسخ البذرة', copied: 'تم النسخ',
    seedHint: 'مسودة قابلة للتحرير بافتراضات معلنة. لا يُحفظ ولا يُرسل شيء.',
  },
};

const CATEGORY_ICONS = {
  seismic: Activity,
  natural_hazard: AlertTriangle,
  cyber_infra: Globe2,
  maritime: Radio,
} as const;

function dateLabel(value: string | null, locale: AppLocale) {
  const missing = locale === 'ar' ? 'الوقت غير متاح بعد' : 'Time not available yet';
  if (!value) return missing;
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })
    : missing;
}

function numberLabel(value: number, locale: AppLocale, digits = 0) {
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale, {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

function sourceStateLabel(value: string, copy: typeof COPY[AppLocale]) {
  if (value === 'ok') return copy.connected;
  if (value === 'cached') return copy.cached;
  if (value === 'unavailable') return copy.unavailable;
  return copy.unavailable;
}

export default function MapIntelligenceWorkbench({
  locale, signals, forecasts, lastSenseUtc, sourceStatus, coverageNote, outlook, onSelectItem,
}: Props) {
  const [tab, setTab] = useState<DeskTab>('forecasts');
  const [query, setQuery] = useState('');
  const [activeCategories, setActiveCategories] = useState<string[]>([]);
  const [maxAgeHours, setMaxAgeHours] = useState<number | null>(null);
  const [expandedSignalId, setExpandedSignalId] = useState<string | null>(null);
  const [expandedClusterId, setExpandedClusterId] = useState<string | null>(null);
  const [seedText, setSeedText] = useState<string | null>(null);
  const [seedCopied, setSeedCopied] = useState(false);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const copy = COPY[locale];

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
  const snapshot = useMemo(() => buildMapIntelligenceSnapshot({
    signals, forecasts, sourceStatus: sourceStatus ?? {}, lastSenseUtc, now: clockNow,
  }), [signals, forecasts, sourceStatus, lastSenseUtc, clockNow]);
  const copy29 = locale === 'ar' ? COPY29.ar : COPY29.en;
  const filteredSignals = useMemo(() => filterSignals(snapshot.signals, {
    query, categories: activeCategories, maxAgeHours, now: clockNow,
  }), [snapshot.signals, query, activeCategories, maxAgeHours, clockNow]);
  const convergence = useMemo(
    () => buildConvergence(filteredSignals, { now: clockNow }),
    [filteredSignals, clockNow],
  );
  const toggleCategory = (category: string) => setActiveCategories((prev) =>
    prev.includes(category) ? prev.filter((c) => c !== category) : [...prev, category]);
  const dir = isRtlLocale(locale) ? 'rtl' : 'ltr';
  const freshnessText = snapshot.freshness === 'fresh'
    ? copy.fresh
    : snapshot.freshness === 'cached'
      ? copy.cached
      : snapshot.freshness === 'stale'
        ? copy.stale
        : copy.unavailable;
  const freshnessTone = snapshot.freshness === 'fresh'
    ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100'
    : snapshot.freshness === 'cached' || snapshot.freshness === 'stale'
      ? 'border-amber-300/30 bg-amber-300/10 text-amber-100'
      : 'border-slate-300/20 bg-slate-300/[0.06] text-slate-300';

  return (
    <section dir={dir} aria-labelledby="map-intelligence-title" className="mx-4 my-4 overflow-hidden rounded-2xl border border-violet-300/20 bg-[#0B0B14] shadow-[0_16px_48px_rgba(0,0,0,0.18)] md:mx-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-4 md:px-5">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold tracking-[0.18em] text-violet-200/80">{copy.eyebrow}</p>
          <h2 id="map-intelligence-title" className="mt-1 text-base font-bold text-white">{copy.title}</h2>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-400">{copy.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-2 text-[11px] font-semibold ${freshnessTone}`}>
            <span className="h-2 w-2 rounded-full bg-current motion-safe:animate-pulse motion-reduce:animate-none" aria-hidden="true" />
            {freshnessText}
          </span>
          <span className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] text-slate-300">
            <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
            {snapshot.lastSenseUtc ? dateLabel(snapshot.lastSenseUtc, locale) : (locale === 'ar' ? 'لا تحديث ناجح بعد' : 'No successful update yet')}
          </span>
        </div>
      </header>

      <MapPredictiveOutlookPanel locale={locale} outlook={outlook} onSelectItem={onSelectItem} />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={copy.title}>
          {([
            ['observations', copy.observations, Activity],
            ['convergence', copy29.convergence, Radio],
            ['forecasts', copy.forecasts, TrendingUp],
            ['risk', copy.risk, AlertTriangle],
          ] as const).map(([key, label, Icon]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300 ${tab === key ? 'border-violet-300/40 bg-violet-300/15 text-white' : 'border-white/10 bg-white/[0.02] text-slate-300 hover:border-violet-300/30'}`}>
              <Icon className="h-4 w-4" aria-hidden="true" />{label}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-slate-500">{copy.poll}</p>
      </div>

      <div className="p-4 md:p-5" role="tabpanel">
        {(tab === 'observations' || tab === 'convergence') && (
          <div className="mb-4 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                placeholder={copy29.search} aria-label={copy29.search}
                className="min-h-11 w-full rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
              />
              <select
                value={maxAgeHours === null ? '' : String(maxAgeHours)}
                onChange={(e) => setMaxAgeHours(e.target.value ? Number(e.target.value) : null)}
                aria-label={copy29.allAges}
                className="min-h-11 rounded-lg border border-white/10 bg-[#12121F] px-3 py-2 text-sm text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
              >
                <option value="">{copy29.allAges}</option>
                <option value="24">{copy29.last24}</option>
                <option value="72">{copy29.last72}</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {Object.keys(copy.categories).map((category) => {
                const active = activeCategories.length === 0 || activeCategories.includes(category);
                return (
                  <button key={category} type="button" aria-pressed={activeCategories.includes(category)}
                    onClick={() => toggleCategory(category)}
                    className={`inline-flex min-h-11 items-center rounded-full border px-3 py-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${active ? 'border-cyan-300/40 bg-cyan-300/10 text-white' : 'border-white/10 bg-white/[0.02] text-slate-500'}`}>
                    {copy.categories[category]} · {numberLabel(snapshot.categoryCounts[category] ?? 0, locale)}
                  </button>
                );
              })}
              <span className="text-[11px] text-slate-400" aria-live="polite">
                {copy29.showing(filteredSignals.length, snapshot.signals.length)}
              </span>
            </div>
          </div>
        )}

        {tab === 'observations' && (
          filteredSignals.length === 0 ? (
            <p className="rounded-xl border border-white/10 bg-white/[0.02] p-5 text-sm text-slate-400">{copy.emptySignals}</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredSignals.slice(0, 12).map((signal) => {
                const age = eventAgeBucket(signal, clockNow);
                const expanded = expandedSignalId === signal.id;
                const link = safeHttpsUrl(signal.url);
                const nearby = expanded ? nearbyContext(signal, snapshot.signals) : null;
                return (
                  <article key={signal.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                      <span>{copy.sources[signal.source] || signal.source} · {copy.categories[signal.category] || signal.category}</span>
                      <span className="shrink-0">{age.bucket === 'recent' ? copy29.recent : age.bucket === 'aging' ? copy29.aging : age.bucket === 'older' ? copy29.older : copy29.unknownAge}</span>
                    </div>
                    <p className="mt-2 line-clamp-2 text-sm font-semibold text-white">{signal.title}</p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                      <span>{signal.locationName}</span>
                      <span>{copy.severity}: {signal.severityLabel || (locale === 'ar' ? 'غير مذكورة من المصدر' : 'Not reported by source')}</span>
                    </div>
                    {expanded && (
                      <dl className="mt-3 space-y-1 border-t border-white/10 pt-3 text-[11px] leading-5 text-slate-300">
                        <div className="flex justify-between gap-2"><dt className="text-slate-500">{copy29.eventTime}</dt><dd>{dateLabel(signal.occurredAtIso || signal.publishedAtIso, locale)}</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-slate-500">{copy29.fetchedTime}</dt><dd>{dateLabel(signal.observedAtIso || null, locale)}</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-slate-500">{copy29.eventAge}</dt><dd>{age.ageHours === null ? copy29.unknownAge : `${numberLabel(age.ageHours, locale, 1)} ${copy29.hoursWord}`}</dd></div>
                        {nearby && <p className="text-slate-400">{copy29.nearby(nearby.count)}{nearby.categories.length > 0 ? ` · ${nearby.categories.map((c) => copy.categories[c] || c).join(', ')}` : ''}</p>}
                        {link && (
                          <a href={link} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-cyan-200 underline-offset-2 hover:underline">
                            {copy29.sourceLink}
                          </a>
                        )}
                      </dl>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" onClick={() => onSelectItem({ kind: 'global_signal', id: signal.id })}
                        className="inline-flex min-h-11 items-center rounded-lg border border-cyan-300/30 bg-cyan-300/10 px-3 py-2 text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300">
                        {copy29.openOnMap}
                      </button>
                      <button type="button" aria-expanded={expanded}
                        onClick={() => setExpandedSignalId(expanded ? null : signal.id)}
                        className="inline-flex min-h-11 items-center rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2 text-xs font-semibold text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300">
                        {expanded ? copy29.hideDetails : copy29.details}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        )}

        {tab === 'convergence' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-cyan-300/15 bg-cyan-300/[0.035] p-3 text-xs leading-5 text-slate-200">
              <p className="font-semibold text-white">{copy29.methodTitle}</p>
              <p className="mt-1">{copy29.method}</p>
              <p className="mt-2 text-amber-100">{copy29.gate}</p>
            </div>
            {([
              [copy29.convergentTitle, convergence.convergent, copy29.emptyConvergent],
              [copy29.activityTitle, convergence.activityOnly, copy29.emptyActivity],
            ] as const).map(([title, groups, empty]) => (
              <div key={title}>
                <h3 className="text-sm font-bold text-white">{title}</h3>
                {groups.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-sm text-slate-400">{empty}</p>
                ) : (
                  <div className="mt-2 grid gap-3 md:grid-cols-2">
                    {groups.slice(0, 8).map((group) => {
                      const expanded = expandedClusterId === group.id;
                      return (
                        <article key={group.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                          <p className="text-sm font-semibold text-white">{group.placeLabel || `${group.centroidLat}, ${group.centroidLng}`}</p>
                          <p className="mt-1 text-[11px] leading-5 text-slate-400">
                            {numberLabel(group.count, locale)} {copy29.signalsWord} · {numberLabel(group.families.length, locale)} {copy29.familiesWord} · {group.categories.map((c) => copy.categories[c] || c).join(', ')}
                            <br />
                            {copy29.spanWord} {numberLabel(group.spanHours, locale, 1)} {copy29.hoursWord} · {copy29.radiusWord} {numberLabel(group.radiusKm, locale)} {copy29.kmWord} · {dateLabel(group.latestIso, locale)}
                          </p>
                          <p className="mt-2 text-[11px] text-slate-300">
                            {copy29.attention}: <span className="font-mono font-bold text-white">{numberLabel(group.attention.score, locale)}</span>
                            {' '}({group.attention.components.map((c) => `${copy29.components[c.key] || c.key} ${numberLabel(c.points, locale, 1)}/${c.maxPoints}`).join(' · ')})
                          </p>
                          {expanded && (
                            <ul className="mt-3 space-y-2 border-t border-white/10 pt-3">
                              {group.members.slice(0, 8).map((member) => (
                                <li key={member.id}>
                                  <button type="button" onClick={() => onSelectItem({ kind: 'global_signal', id: member.id })}
                                    className="min-h-11 w-full rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2 text-start text-xs text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300">
                                    <span className="text-slate-500">{copy.sources[member.source] || member.source} · {dateLabel(member.occurredAtIso || member.publishedAtIso, locale)}</span>
                                    <span className="mt-0.5 block font-semibold text-white">{member.title}</span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button type="button" aria-expanded={expanded}
                              onClick={() => setExpandedClusterId(expanded ? null : group.id)}
                              className="inline-flex min-h-11 items-center rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2 text-xs font-semibold text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300">
                              {expanded ? copy29.hideDetails : copy29.members}
                            </button>
                            <button type="button"
                              onClick={() => { const seed = buildScenarioSeed(group, locale); setSeedText(seed?.text ?? null); setSeedCopied(false); }}
                              className="inline-flex min-h-11 items-center rounded-lg border border-violet-300/30 bg-violet-300/10 px-3 py-2 text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300">
                              {copy29.seed}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
            {seedText && (
              <div className="rounded-xl border border-violet-300/20 bg-violet-300/[0.04] p-3">
                <p className="text-[11px] text-slate-400">{copy29.seedHint}</p>
                <textarea readOnly value={seedText} rows={10} aria-label={copy29.seed}
                  className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 p-3 text-xs leading-5 text-slate-100" />
                <button type="button"
                  onClick={() => { void navigator.clipboard?.writeText(seedText).then(() => setSeedCopied(true)).catch(() => setSeedCopied(false)); }}
                  className="mt-2 inline-flex min-h-11 items-center rounded-lg border border-violet-300/30 bg-violet-300/10 px-3 py-2 text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300">
                  {seedCopied ? copy29.copied : copy29.copySeed}
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'forecasts' && (
          outlook.forecasts.length === 0 ? (
            <p className="rounded-xl border border-white/10 bg-white/[0.02] p-5 text-sm text-slate-400">{copy.emptyForecasts}</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {outlook.forecasts.slice(0, 6).map((forecast) => (
                <button key={forecast.id} type="button" onClick={() => onSelectItem({ kind: 'forecast', id: forecast.id })}
                  className="min-h-28 rounded-xl border border-violet-300/15 bg-violet-300/[0.035] p-3 text-start transition hover:border-violet-300/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-violet-200">{forecast.horizonLabel || (locale === 'ar' ? 'الأفق غير محدد' : 'Horizon not specified')}</span>
                    <span className="text-[10px] text-slate-400">{copy.modelWeight}: {numberLabel(forecast.scenarioWeightPct, locale, 1)}%</span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-white">{forecast.title}</p>
                  {forecast.triggerCondition && <p className="mt-2 line-clamp-2 text-[10px] leading-4 text-slate-400">{forecast.triggerCondition}</p>}
                  {forecast.referenceAnchor && <p className="mt-2 text-[9px] leading-4 text-amber-200/80">{locale === 'ar' ? 'نقطة مرجعية توضيحية فقط: ' : 'Illustrative reference point only: '}{forecast.referenceAnchor}{locale === 'ar' ? ' — تُستخدم للشرح والمقارنة البصرية، وليست قاعدة قياس مؤكدة ولا وعداً بنتيجة.' : ' — used for explanation and visual comparison, not a confirmed measurement base or a promised outcome.'}</p>}
                </button>
              ))}
            </div>
          )
        )}

        {tab === 'risk' && (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {Object.entries(snapshot.categoryCounts).map(([category, count]) => {
              const Icon = CATEGORY_ICONS[category as keyof typeof CATEGORY_ICONS];
              return (
                <div key={category} className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{copy.categories[category] || category}</span>
                    <Icon className="h-4 w-4 text-violet-200" aria-hidden="true" />
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-white">{numberLabel(count, locale)}</p>
                  <p className="mt-1 text-[10px] text-slate-500">{copy.observationCountLabel}</p>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'risk' && (
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <div className="rounded-xl border border-amber-300/15 bg-amber-300/[0.035] p-3 text-xs leading-5 text-amber-100">{copy.noFearIndex}</div>
            <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3 text-xs leading-5 text-slate-300">{copy.healthCaveat}</div>
          </div>
        )}

        <div className="mt-4 border-t border-white/10 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {Object.entries(snapshot.sourceStatus).map(([source, status]) => (
              <span key={source} className="rounded-md border border-white/10 bg-white/[0.025] px-2 py-1 text-[10px] text-slate-300">
                {copy.sources[source] || source}: {sourceStateLabel(status, copy)}
              </span>
            ))}
          </div>
          {coverageNote && <p className="mt-2 text-[10px] leading-5 text-slate-500">{coverageNote}</p>}
          <p className="mt-2 flex items-start gap-2 text-[10px] leading-5 text-slate-500">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {copy.disclaimer}
          </p>
        </div>
      </div>
    </section>
  );
}
