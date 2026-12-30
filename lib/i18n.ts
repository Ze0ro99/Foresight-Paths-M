
import { withLocaleTreeFallback } from './locale-fallback.mjs';
import {
  AppLocale,
  EncryptedMapNode,
  EpistemicTier,
  GovernanceProposal,
  HypothesisId,
  LiveEvent,
  PlatformLayerId,
  QKeyDomainId,
  RegionViewKey,
  ReliabilityGrade,
  ResearchTrack,
  ScenarioId,
  SectorType,
  SemioticMarker,
  ThreatMechanismId,
} from './types';
import {
  ENCRYPTED_NODES_I18N,
  EPISTEMIC_I18N,
  GOVERNANCE_PROPOSALS_I18N,
  HYPOTHESIS_I18N,
  PLATFORM_I18N,
  QKEY_I18N,
  REGION_LABELS_I18N,
  RELIABILITY_I18N,
  SCENARIO_I18N,
  SECTOR_I18N,
  SEED_EVENTS_I18N,
  SEMIOTIC_I18N,
  THREAT_I18N,
  TRACK_I18N,
} from './i18n-data';

const LOCALE_STORAGE_KEY = 'foresight-paths.locale';
const SUPPORTED_LOCALES: readonly AppLocale[] = ['en', 'ar', 'fr', 'id', 'vi', 'es', 'zh', 'hi', 'pt', 'ru', 'de', 'ja', 'ko', 'tr', 'it', 'bn', 'fa', 'ur', 'sw', 'th', 'nl', 'pl', 'uk', 'ms', 'tl', 'sv', 'ro', 'el', 'cs', 'hu'];
const RTL_LOCALES: ReadonlySet<AppLocale> = new Set(['ar', 'fa', 'ur']);

export function isRtlLocale(locale: AppLocale): boolean {
  return RTL_LOCALES.has(locale);
}

const localeListeners = new Set<() => void>();
let inMemoryLocale: AppLocale = 'en';

export function getStoredLocaleSnapshot(): AppLocale {
  if (typeof window === 'undefined') return 'en';
  try {
    const savedLocale = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return SUPPORTED_LOCALES.includes(savedLocale as AppLocale)
      ? (savedLocale as AppLocale)
      : inMemoryLocale;
  } catch {
    return inMemoryLocale;
  }
}

export function getServerLocaleSnapshot(): AppLocale {
  return 'en';
}

function getBrowserPreferredLocale(preferences: readonly string[]): AppLocale {
  for (const preference of preferences) {
    const language = preference.trim().toLowerCase().replace(/_/g, '-').split('-')[0];
    if (SUPPORTED_LOCALES.includes(language as AppLocale)) {
      return language as AppLocale;
    }
  }
  return 'en';
}

/**
 * Resolve the first-visit locale after hydration. A saved user choice always wins.
 * Device detection is intentionally not persisted: the browser may change languages
 * later, while an explicit selection is persisted by setStoredLocale().
 */
export function initializeLocaleFromDevice(): AppLocale {
  if (typeof window === 'undefined') return 'en';

  let savedLocale: string | null = null;
  try {
    savedLocale = window.localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    // Browser storage may be restricted; fall back to the device language.
  }

  const preferences = [
    ...(Array.isArray(window.navigator.languages) ? window.navigator.languages : []),
    window.navigator.language,
  ].filter((value): value is string => typeof value === 'string' && value.trim().length > 0);

  const nextLocale = SUPPORTED_LOCALES.includes(savedLocale as AppLocale)
    ? (savedLocale as AppLocale)
    : getBrowserPreferredLocale(preferences);

  if (nextLocale !== inMemoryLocale) {
    inMemoryLocale = nextLocale;
    localeListeners.forEach((listener) => listener());
  }
  return nextLocale;
}

export function subscribeToLocale(listener: () => void) {
  localeListeners.add(listener);
  if (typeof window !== 'undefined') window.addEventListener('storage', listener);
  return () => {
    localeListeners.delete(listener);
    if (typeof window !== 'undefined') window.removeEventListener('storage', listener);
  };
}

export function setStoredLocale(locale: AppLocale) {
  inMemoryLocale = locale;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Preserve the selection in memory when browser storage is restricted.
    }
  }
  localeListeners.forEach((listener) => listener());
}

export const LOCALE_OPTIONS: {
  code: AppLocale;
  nativeLabel: string;
  dir: 'rtl' | 'ltr';
}[] = [
  { code: 'en', nativeLabel: 'English', dir: 'ltr' },
  { code: 'ar', nativeLabel: 'العربية', dir: 'rtl' },
  { code: 'fr', nativeLabel: 'Français', dir: 'ltr' },
  { code: 'id', nativeLabel: 'Bahasa Indonesia', dir: 'ltr' },
  { code: 'vi', nativeLabel: 'Tiếng Việt', dir: 'ltr' },
  { code: 'es', nativeLabel: 'Español', dir: 'ltr' },
  { code: 'zh', nativeLabel: '简体中文', dir: 'ltr' },
  { code: 'hi', nativeLabel: 'हिन्दी', dir: 'ltr' },
  { code: 'pt', nativeLabel: 'Português', dir: 'ltr' },
  { code: 'ru', nativeLabel: 'Русский', dir: 'ltr' },
  { code: 'de', nativeLabel: 'Deutsch', dir: 'ltr' },
  { code: 'ja', nativeLabel: '日本語', dir: 'ltr' },
  { code: 'ko', nativeLabel: '한국어', dir: 'ltr' },
  { code: 'tr', nativeLabel: 'Türkçe', dir: 'ltr' },
  { code: 'it', nativeLabel: 'Italiano', dir: 'ltr' },
  { code: 'bn', nativeLabel: 'বাংলা', dir: 'ltr' },
  { code: 'fa', nativeLabel: 'فارسی', dir: 'rtl' },
  { code: 'ur', nativeLabel: 'اردو', dir: 'rtl' },
  { code: 'sw', nativeLabel: 'Kiswahili', dir: 'ltr' },
  { code: 'th', nativeLabel: 'ไทย', dir: 'ltr' },
  { code: 'nl', nativeLabel: 'Nederlands', dir: 'ltr' },
  { code: 'pl', nativeLabel: 'Polski', dir: 'ltr' },
  { code: 'uk', nativeLabel: 'Українська', dir: 'ltr' },
  { code: 'ms', nativeLabel: 'Bahasa Melayu', dir: 'ltr' },
  { code: 'tl', nativeLabel: 'Tagalog', dir: 'ltr' },
  { code: 'sv', nativeLabel: 'Svenska', dir: 'ltr' },
  { code: 'ro', nativeLabel: 'Română', dir: 'ltr' },
  { code: 'el', nativeLabel: 'Ελληνικά', dir: 'ltr' },
  { code: 'cs', nativeLabel: 'Čeština', dir: 'ltr' },
  { code: 'hu', nativeLabel: 'Magyar', dir: 'ltr' },
];

export interface FullUiCopy {
  brandTitle: string;
  dominantLabel: string;
  backendBtn: string;
  addEventBtnShort: string;
  addEventBtnTail: string;
  filterAll: string;
  filterEvents: string;
  filterForecasts: string;
  streamStart: string;
  streamPause: string;
  nextEvent: string;
  simulateGemini: string;
  simulatingGemini: string;
  resetMap: string;
  mapHintPre: string;
  mapHintEvents: string;
  mapHintOr: string;
  mapHintForecasts: string;
  mapHintPost: string;
  forecastModelNote: string;
  feedHeader: string;
  feedLegend: string;
  backToMap: string;
  backendModalTitle: string;
  tabSemiotics: string;
  tabAch: string;
  tabRiskGen: string;
  tabProtocol: string;
  tabCloudAgent: string;
  tabFilm: string;
  cloudAgentShort: string;
  autoSenseOn: string;
  autoSenseOff: string;
  scanNow: string;
  layerEvents: string;
  layerGlobal: string;
  layerCables: string;
  layerEncrypted: string;
  liveShort: string;
  pausedShort: string;
  cloudShort: string;
  layersShort: string;
  forecastTag: string;
  languageLabel: string;
  simpleMode: string;
  advancedMode: string;
  closeLabel: string;
  scenarioPrefix: string;
  drawerSummaryHeading: string;
  drawerPlatformLabel: string;
  drawerThreatLabel: string;
  drawerStagesHeading: string;
  drawerVerifyHeading: string;
  drawerMainTrigger: string;
  drawerEarlyWarning: string;
  drawerDualMapLink: string;
  drawerEpistemicTierLabel: string;
  drawerShaButton: string;
  drawerFilmHeading: string;
  drawerActPrefix: string;
  drawerBackendSummary: string;
  drawerOpenBackendBtn: string;
  drawerDeepenGemini: string;
  drawerUpdatingGemini: string;
  drawerPredictGemini: string;
  drawerPredictingGemini: string;
  addModalTitle: string;
  addTitleLabel: string;
  addTitlePh: string;
  addSummaryLabel: string;
  addSummaryPh: string;
  addSectorLabel: string;
  addTrackLabel: string;
  addThreatLabel: string;
  addPlatformLabel: string;
  addCityLabel: string;
  addLatLabel: string;
  addLngLabel: string;
  addSourceLabel: string;
  addSourcePh: string;
  addGradeLabel: string;
  addSpofLabel: string;
  addSpofPh: string;
  addParentLabel: string;
  addParentIndependent: string;
  addLatencyLabel: string;
  addBpsLabel: string;
  addDisinfoLabel: string;
  addEpistemicLabel: string;
  addQKeyLabel: string;
  addAiCheckbox: string;
  addCancelBtn: string;
  addSubmitBtn: string;
  addSubmittingBtn: string;
  geminiErrTitle: string;
  geminiErrConnect: string;
}

const CORE_UI_COPY: Record<AppLocale, FullUiCopy> = withLocaleTreeFallback({
  pt: { brandTitle:'Observatório Foresight Paths', dominantLabel:'Trajetória principal:', filterAll:'Todos', filterEvents:'Notícias observadas', filterForecasts:'Previsões', streamStart:'Iniciar fluxo', streamPause:'Pausar fluxo', nextEvent:'Próxima notícia', resetMap:'Redefinir', backToMap:'Voltar ao mapa', scanNow:'Analisar o mundo agora', layerEvents:'Notícias e previsões', layerGlobal:'Sensores globais ao vivo', layerCables:'Cabos e pontos críticos', layerEncrypted:'Mapas criptografados (π / Q)', liveShort:'Ao vivo', pausedShort:'Pausado', cloudShort:'Agentes', layersShort:'Camadas', forecastTag:'Previsão', languageLabel:'Idioma do aplicativo', simpleMode:'Modo simples', advancedMode:'Modo avançado', closeLabel:'Fechar' },
  ru: { brandTitle:'Обсерватория Foresight Paths', dominantLabel:'Ведущий сценарий:', filterAll:'Все', filterEvents:'Наблюдаемые новости', filterForecasts:'Прогнозы', streamStart:'Запустить поток', streamPause:'Приостановить поток', nextEvent:'Следующая новость', resetMap:'Сбросить', backToMap:'Назад к карте', scanNow:'Анализировать мир', layerEvents:'Новости и прогнозы', layerGlobal:'Глобальные датчики в реальном времени', layerCables:'Кабели и узкие места', layerEncrypted:'Зашифрованные карты (π / Q)', liveShort:'В эфире', pausedShort:'Пауза', cloudShort:'Агенты', layersShort:'Слои', forecastTag:'Прогноз', languageLabel:'Язык приложения', simpleMode:'Простой режим', advancedMode:'Расширенный режим', closeLabel:'Закрыть' },
  de: { brandTitle:'Foresight-Paths-Observatorium', dominantLabel:'Führender Verlauf:', filterAll:'Alle', filterEvents:'Beobachtete Nachrichten', filterForecasts:'Prognosen', streamStart:'Datenstrom starten', streamPause:'Datenstrom pausieren', nextEvent:'Nächste Meldung', resetMap:'Zurücksetzen', backToMap:'Zurück zur Karte', scanNow:'Weltweite Signale erfassen', layerEvents:'Nachrichten und Prognosen', layerGlobal:'Globale Live-Sensoren', layerCables:'Kabel und Engpässe', layerEncrypted:'Verschlüsselte Karten (π / Q)', liveShort:'Live', pausedShort:'Pausiert', cloudShort:'Agenten', layersShort:'Ebenen', forecastTag:'Prognose', languageLabel:'Anwendungssprache', simpleMode:'Einfacher Modus', advancedMode:'Erweiterter Modus', closeLabel:'Schließen' },
  ja: { brandTitle:'Foresight Paths 観測所', dominantLabel:'主要なシナリオ:', filterAll:'すべて', filterEvents:'観測されたニュース', filterForecasts:'予測', streamStart:'ストリームを開始', streamPause:'ストリームを一時停止', nextEvent:'次のニュース', resetMap:'リセット', backToMap:'地図に戻る', scanNow:'世界の情報を分析', layerEvents:'ニュースと予測', layerGlobal:'リアルタイム全球センサー', layerCables:'海底ケーブルと要衝', layerEncrypted:'暗号化マップ (π / Q)', liveShort:'ライブ', pausedShort:'一時停止', cloudShort:'エージェント', layersShort:'レイヤー', forecastTag:'予測', languageLabel:'アプリの言語', simpleMode:'シンプルモード', advancedMode:'詳細モード', closeLabel:'閉じる' },
  ko: { brandTitle:'Foresight Paths 관측소', dominantLabel:'주요 경로:', filterAll:'전체', filterEvents:'관측된 뉴스', filterForecasts:'예측', streamStart:'스트림 시작', streamPause:'스트림 일시 중지', nextEvent:'다음 뉴스', resetMap:'초기화', backToMap:'지도로 돌아가기', scanNow:'전 세계 신호 분석', layerEvents:'뉴스 및 예측', layerGlobal:'실시간 글로벌 센서', layerCables:'케이블 및 주요 병목', layerEncrypted:'암호화된 지도 (π / Q)', liveShort:'실시간', pausedShort:'일시 중지', cloudShort:'에이전트', layersShort:'레이어', forecastTag:'예측', languageLabel:'앱 언어', simpleMode:'간편 모드', advancedMode:'고급 모드', closeLabel:'닫기' },
  tr: { brandTitle:'Foresight Paths Gözlemevi', dominantLabel:'Öne çıkan senaryo:', filterAll:'Tümü', filterEvents:'Gözlemlenen haberler', filterForecasts:'Tahminler', streamStart:'Akışı başlat', streamPause:'Akışı duraklat', nextEvent:'Sonraki haber', resetMap:'Sıfırla', backToMap:'Haritaya dön', scanNow:'Dünyayı şimdi tara', layerEvents:'Haberler ve tahminler', layerGlobal:'Canlı küresel sensörler', layerCables:'Kablolar ve geçiş noktaları', layerEncrypted:'Şifreli haritalar (π / Q)', liveShort:'Canlı', pausedShort:'Duraklatıldı', cloudShort:'Ajanlar', layersShort:'Katmanlar', forecastTag:'Tahmin', languageLabel:'Uygulama dili', simpleMode:'Basit mod', advancedMode:'Gelişmiş mod', closeLabel:'Kapat' },
  it: { brandTitle:'Osservatorio Foresight Paths', dominantLabel:'Traiettoria principale:', filterAll:'Tutti', filterEvents:'Notizie osservate', filterForecasts:'Previsioni', streamStart:'Avvia flusso', streamPause:'Metti in pausa', nextEvent:'Notizia successiva', resetMap:'Reimposta', backToMap:'Torna alla mappa', scanNow:'Analizza il mondo ora', layerEvents:'Notizie e previsioni', layerGlobal:'Sensori globali in tempo reale', layerCables:'Cavi e punti strategici', layerEncrypted:'Mappe cifrate (π / Q)', liveShort:'In diretta', pausedShort:'In pausa', cloudShort:'Agenti', layersShort:'Livelli', forecastTag:'Previsione', languageLabel:'Lingua dell’applicazione', simpleMode:'Modalità semplice', advancedMode:'Modalità avanzata', closeLabel:'Chiudi' },
  bn: { brandTitle:'ফোরসাইট পাথস পর্যবেক্ষণ কেন্দ্র', dominantLabel:'প্রধান গতিপথ:', filterAll:'সব', filterEvents:'পর্যবেক্ষিত খবর', filterForecasts:'পূর্বাভাস', streamStart:'স্ট্রিম চালু করুন', streamPause:'স্ট্রিম বিরতি দিন', nextEvent:'পরবর্তী খবর', resetMap:'রিসেট', backToMap:'মানচিত্রে ফিরুন', scanNow:'এখন বিশ্ব বিশ্লেষণ করুন', layerEvents:'খবর ও পূর্বাভাস', layerGlobal:'সরাসরি বৈশ্বিক সেন্সর', layerCables:'কেবল ও গুরুত্বপূর্ণ পথ', layerEncrypted:'এনক্রিপ্ট করা মানচিত্র (π / Q)', liveShort:'সরাসরি', pausedShort:'বিরত', cloudShort:'এজেন্ট', layersShort:'স্তর', forecastTag:'পূর্বাভাস', languageLabel:'অ্যাপের ভাষা', simpleMode:'সহজ মোড', advancedMode:'উন্নত মোড', closeLabel:'বন্ধ করুন' },
  fa: { brandTitle:'رصدخانه مسیرهای آینده‌نگری', dominantLabel:'مسیر پیشرو:', filterAll:'همه', filterEvents:'اخبار مشاهده‌شده', filterForecasts:'پیش‌بینی‌ها', streamStart:'شروع جریان', streamPause:'توقف موقت جریان', nextEvent:'خبر بعدی', resetMap:'بازنشانی', backToMap:'بازگشت به نقشه', scanNow:'اکنون جهان را بررسی کن', layerEvents:'اخبار و پیش‌بینی‌ها', layerGlobal:'حسگرهای زنده جهانی', layerCables:'کابل‌ها و گذرگاه‌ها', layerEncrypted:'نقشه‌های رمزگذاری‌شده (π / Q)', liveShort:'زنده', pausedShort:'متوقف', cloudShort:'عامل‌ها', layersShort:'لایه‌ها', forecastTag:'پیش‌بینی', languageLabel:'زبان برنامه', simpleMode:'حالت ساده', advancedMode:'حالت پیشرفته', closeLabel:'بستن' },
  ur: { brandTitle:'فور سائٹ پاتھس آبزرویٹری', dominantLabel:'نمایاں راستہ:', filterAll:'تمام', filterEvents:'مشاہدہ شدہ خبریں', filterForecasts:'پیش گوئیاں', streamStart:'اسٹریم شروع کریں', streamPause:'اسٹریم روکیں', nextEvent:'اگلی خبر', resetMap:'دوبارہ ترتیب دیں', backToMap:'نقشے پر واپس جائیں', scanNow:'دنیا کا ابھی جائزہ لیں', layerEvents:'خبریں اور پیش گوئیاں', layerGlobal:'براہ راست عالمی سینسرز', layerCables:'کیبلز اور اہم راستے', layerEncrypted:'خفیہ نقشے (π / Q)', liveShort:'براہ راست', pausedShort:'رکا ہوا', cloudShort:'ایجنٹس', layersShort:'تہیں', forecastTag:'پیش گوئی', languageLabel:'ایپ کی زبان', simpleMode:'آسان موڈ', advancedMode:'جدید موڈ', closeLabel:'بند کریں' },
  sw: { brandTitle:'Kituo cha Uangalizi cha Foresight Paths', dominantLabel:'Mwelekeo mkuu:', filterAll:'Zote', filterEvents:'Habari zilizochunguzwa', filterForecasts:'Utabiri', streamStart:'Anza mtiririko', streamPause:'Sitisha mtiririko', nextEvent:'Habari inayofuata', resetMap:'Weka upya', backToMap:'Rudi kwenye ramani', scanNow:'Changanua dunia sasa', layerEvents:'Habari na utabiri', layerGlobal:'Vihisi vya dunia vya moja kwa moja', layerCables:'Kebo na njia muhimu', layerEncrypted:'Ramani zilizosimbwa (π / Q)', liveShort:'Moja kwa moja', pausedShort:'Imesitishwa', cloudShort:'Mawakala', layersShort:'Tabaka', forecastTag:'Utabiri', languageLabel:'Lugha ya programu', simpleMode:'Hali rahisi', advancedMode:'Hali ya juu', closeLabel:'Funga' },
  th: { brandTitle:'หอสังเกตการณ์ Foresight Paths', dominantLabel:'แนวโน้มหลัก:', filterAll:'ทั้งหมด', filterEvents:'ข่าวที่ตรวจพบ', filterForecasts:'การคาดการณ์', streamStart:'เริ่มสตรีม', streamPause:'หยุดสตรีมชั่วคราว', nextEvent:'ข่าวถัดไป', resetMap:'รีเซ็ต', backToMap:'กลับไปยังแผนที่', scanNow:'วิเคราะห์สถานการณ์โลก', layerEvents:'ข่าวและการคาดการณ์', layerGlobal:'เซนเซอร์ทั่วโลกแบบเรียลไทม์', layerCables:'สายเคเบิลและจุดยุทธศาสตร์', layerEncrypted:'แผนที่เข้ารหัส (π / Q)', liveShort:'สด', pausedShort:'หยุดชั่วคราว', cloudShort:'เอเจนต์', layersShort:'เลเยอร์', forecastTag:'คาดการณ์', languageLabel:'ภาษาของแอป', simpleMode:'โหมดง่าย', advancedMode:'โหมดขั้นสูง', closeLabel:'ปิด' },
  ar: {
    brandTitle: 'مرصد مسارات الاستشراف',
    dominantLabel: 'المسار المرجّح الآن:',
    backendBtn: 'الآليات الخلفية',
    addEventBtnShort: 'إضافة خبر',
    addEventBtnTail: 'أو حدث',
    filterAll: 'الكل',
    filterEvents: 'الأخبار المرصودة',
    filterForecasts: 'التوقعات القادمة',
    streamStart: 'تشغيل التدفق',
    streamPause: 'إيقاف التحديث',
    nextEvent: 'الخبر التالي',
    simulateGemini: 'توقع المسار القادم (Gemini)',
    simulatingGemini: 'جارٍ التوقع...',
    resetMap: 'إعادة',
    mapHintPre: 'اضغط على أي',
    mapHintEvents: 'خبر مرصود',
    mapHintOr: 'أو',
    mapHintForecasts: 'توقع قادم',
    mapHintPost: 'أو إحداثي عالمي/مشفر لعرض السيناريو الكامل بالتفصيل',
    forecastModelNote: 'النسب المعروضة أوزان سيناريوهات استدلالية وليست احتمالات واقعية معايرة.',
    feedHeader: 'التدفق العالمي الموحّد والخرائط المشفرة والتوقعات (اضغط لعرض السيناريو الكامل)',
    feedLegend: 'خطوط متصلة: أخبار فعلية · متقطعة: مسارات متوقعة · ماسية: خرائط مشفرة',
    backToMap: 'عودة للخريطة',
    backendModalTitle: 'الآليات الخلفية للتحليل والشفرات ومنظومة Pi / x402 والسحابة',
    tabSemiotics: 'الخريطتان والشفرات (π)',
    tabAch: 'مصفوفة ACH ومقياس الأدلة',
    tabRiskGen: 'توليد الوكلاء والعقود والمخاطر',
    tabProtocol: 'بوابة Pi / x402 وخطط Pi Next',
    tabCloudAgent: 'SoloHost & Hermes السحابي (بدون حاسوب)',
    tabFilm: 'نص سيناريو الفيلم',
    cloudAgentShort: 'تشغيل سحابي (SoloHost/Hermes)',
    autoSenseOn: 'تحديث تلقائي (كل 90 ثانية): مفعّل',
    autoSenseOff: 'التحديث التلقائي: متوقف',
    scanNow: 'فحص عالمي الآن',
    layerEvents: 'الأخبار والتوقعات',
    layerGlobal: 'أحداث عالمية حية',
    layerCables: 'الكابلات والممرات',
    layerEncrypted: 'الخرائط المشفرة (π / Q)',
    liveShort: 'رصد حي',
    pausedShort: 'متوقف',
    cloudShort: 'سحابي',
    layersShort: 'الطبقات',
    forecastTag: 'توقع',
    languageLabel: 'اختيار لغة التطبيق',
    simpleMode: 'الوضع البسيط',
    advancedMode: 'الوضع المتقدم',
    closeLabel: 'إغلاق',
    scenarioPrefix: 'مسار',
    drawerSummaryHeading: 'ملخص السيناريو الكامل',
    drawerPlatformLabel: 'القطاع والمنصة: ',
    drawerThreatLabel: 'آلية التهديد: ',
    drawerStagesHeading: 'تطور السيناريو خطوة بخطوة',
    drawerVerifyHeading: 'شرط التحقق ومقياس الأدلة والتوثيق التشفيري',
    drawerMainTrigger: 'المُحرّك الرئيسي: ',
    drawerEarlyWarning: 'مؤشر الإنذار المبكر: ',
    drawerDualMapLink: 'ربط الخريطتين: ',
    drawerEpistemicTierLabel: 'التصنيف المعرفي',
    drawerShaButton: 'توثيق البصمة التشفيرية للإحداثي والحدث (SHA-256)',
    drawerFilmHeading: 'المشهد السينمائي المتكامل',
    drawerActPrefix: 'الفصل',
    drawerBackendSummary: 'تفاصيل الحسابات الخلفية والتحقق العلمي (π و ACH و Pi/x402)',
    drawerOpenBackendBtn: 'فتح وحدة الآليات الخلفية ومختبر الشفرات',
    drawerDeepenGemini: 'تعميق وتحديث هذا السيناريو عبر Gemini',
    drawerUpdatingGemini: 'جارٍ تحديث السيناريو...',
    drawerPredictGemini: 'توليد المسار القادم المتوقع عبر Gemini',
    drawerPredictingGemini: 'جارٍ استنتاج المسار القادم...',
    addModalTitle: 'إدخال حدث لحظي جديد في خريطة المسارات والتهديدات',
    addTitleLabel: 'عنوان الحدث اللحظي *',
    addTitlePh: 'مثال: تعثر تسوية عقود الطاقة الآجلة في بورصة إقليمية',
    addSummaryLabel: 'الوصف التفصيلي والمعطيات الأولية *',
    addSummaryPh: 'صف المؤشرات التقنية أو المالية أو السردية المرصودة...',
    addSectorLabel: 'القطاع المتأثر',
    addTrackLabel: 'المسار البحثي',
    addThreatLabel: 'آلية التهديد',
    addPlatformLabel: 'طبقة المنصة المستهدفة',
    addCityLabel: 'المدينة',
    addLatLabel: 'خط العرض',
    addLngLabel: 'خط الطول',
    addSourceLabel: 'المصدر المبلّغ *',
    addSourcePh: 'مثال: سجل RIPE BGP أو بيان المصرف المركزي',
    addGradeLabel: 'درجة موثوقية المصدر (OSINT)',
    addSpofLabel: 'نقطة الفشل / العقدة المرتبطة (SPOF) *',
    addSpofPh: 'مثال: عقدة التوجيه السحابي Core-IAM-EU',
    addParentLabel: 'الحدث المسبِّب (الربط السببي على الخريطة)',
    addParentIndependent: 'حدث مستقل (بداية مسار جديد)',
    addLatencyLabel: 'زمن الاستجابة (+ms)',
    addBpsLabel: 'الأثر المالي (bps)',
    addDisinfoLabel: 'ضغط التضليل (%)',
    addEpistemicLabel: 'تصنيف الأدلة المنهجي (5 مستويات)',
    addQKeyLabel: 'تصنيف المجال السردي (Q-KEY)',
    addAiCheckbox: 'توليد تحليل معمق مجاني عبر Gemini (ربط الخريطتين + معادلات π + مشهد الفيلم)',
    addCancelBtn: 'إلغاء',
    addSubmitBtn: 'إدراج ورسم المسار اللحظي',
    addSubmittingBtn: 'جارٍ التحليل والإدراج...',
    geminiErrTitle: 'تعذر إتمام التحليل عبر Gemini، أعد المحاولة.',
    geminiErrConnect: 'فشل الاتصال بخدمة التحليل.',
  },
  en: {
    brandTitle: 'Foresight Paths',
    dominantLabel: 'Leading Trajectory:',
    backendBtn: 'Backend Mechanics',
    addEventBtnShort: 'Add News',
    addEventBtnTail: '/ Event',
    filterAll: 'All',
    filterEvents: 'Observed News',
    filterForecasts: 'Forecasts',
    streamStart: 'Start Stream',
    streamPause: 'Pause Stream',
    nextEvent: 'Next Event',
    simulateGemini: 'Forecast Next (Gemini)',
    simulatingGemini: 'Forecasting...',
    resetMap: 'Reset',
    mapHintPre: 'Click any',
    mapHintEvents: 'observed news event',
    mapHintOr: 'or',
    mapHintForecasts: 'upcoming forecast',
    mapHintPost: 'or global/encrypted node on the map to inspect the full scenario',
    forecastModelNote: 'Displayed percentages are heuristic scenario weights, not calibrated real-world probabilities.',
    feedHeader: 'Unified Global Feed, Encrypted Nodes & Forecasts (Click for Full Scenario)',
    feedLegend: 'Solid arcs: live events · Dashed arcs: forecasts · Diamonds: encrypted map',
    backToMap: 'Back to Map',
    backendModalTitle: 'Backend Mechanics, Decoder Lab, Cloud Agents & Pi Next Studio',
    tabSemiotics: 'Dual Maps & Decoders (π)',
    tabAch: 'ACH & Epistemic Matrix',
    tabRiskGen: 'Risk, Agents & Soroban',
    tabProtocol: 'Pi / x402 & Pi Next Plan',
    tabCloudAgent: 'Cloud SoloHost & Hermes (No PC)',
    tabFilm: 'Film Script',
    cloudAgentShort: 'Agent workspace',
    autoSenseOn: 'Auto-refresh (90s): ON',
    autoSenseOff: 'Auto-refresh: PAUSED',
    scanNow: 'Sense Global Now',
    layerEvents: 'News & Forecasts',
    layerGlobal: 'Live Global Sensors',
    layerCables: 'Cables & Chokepoints',
    layerEncrypted: 'Encrypted Maps (π / Q)',
    liveShort: 'Live',
    pausedShort: 'Paused',
    cloudShort: 'Agents',
    layersShort: 'Layers',
    forecastTag: 'Forecast',
    languageLabel: 'Application language',
    simpleMode: 'Simple Mode',
    advancedMode: 'Advanced Mode',
    closeLabel: 'Close',
    scenarioPrefix: 'Trajectory:',
    drawerSummaryHeading: 'Complete Scenario Brief',
    drawerPlatformLabel: 'Sector & Platform: ',
    drawerThreatLabel: 'Threat Mechanism: ',
    drawerStagesHeading: 'Step-by-Step Scenario Progression',
    drawerVerifyHeading: 'Verification, Epistemic Tier & SHA-256 Digest',
    drawerMainTrigger: 'Primary Driver: ',
    drawerEarlyWarning: 'Early Warning Indicator: ',
    drawerDualMapLink: 'Dual-Map Link: ',
    drawerEpistemicTierLabel: 'Epistemic Tier',
    drawerShaButton: 'Compute Cryptographic Digest (SHA-256)',
    drawerFilmHeading: 'Synchronized Film Scene',
    drawerActPrefix: 'Act',
    drawerBackendSummary: 'Backend Mathematics & Verification Details (π, ACH, Pi/x402)',
    drawerOpenBackendBtn: 'Open Backend Mechanics & Decoder Lab',
    drawerDeepenGemini: 'Deepen & Update Scenario via Gemini',
    drawerUpdatingGemini: 'Updating Scenario...',
    drawerPredictGemini: 'Generate Next Trajectory via Gemini',
    drawerPredictingGemini: 'Forecasting Next...',
    addModalTitle: 'Ingest Live News / Event into Trajectory & Threat Map',
    addTitleLabel: 'Event Headline *',
    addTitlePh: 'e.g. Clearing halt across regional energy futures exchange',
    addSummaryLabel: 'Detailed Summary & Initial Telemetry *',
    addSummaryPh: 'Describe observed technical, financial, or narrative signals...',
    addSectorLabel: 'Affected Sector',
    addTrackLabel: 'Research Track',
    addThreatLabel: 'Threat Mechanism',
    addPlatformLabel: 'Target Platform Layer',
    addCityLabel: 'City',
    addLatLabel: 'Latitude',
    addLngLabel: 'Longitude',
    addSourceLabel: 'Reporting Source *',
    addSourcePh: 'e.g. RIPE BGP Telemetry or Central Bank Filing',
    addGradeLabel: 'OSINT Source Reliability Grade',
    addSpofLabel: 'Single Point of Failure / Node (SPOF) *',
    addSpofPh: 'e.g. Core-IAM-EU Cloud Node',
    addParentLabel: 'Causal Parent Event (Arc Link)',
    addParentIndependent: 'Independent Event (New Trajectory Origin)',
    addLatencyLabel: 'Latency Spike (+ms)',
    addBpsLabel: 'Market Impact (bps)',
    addDisinfoLabel: 'Disinfo Velocity (%)',
    addEpistemicLabel: 'Epistemic Evidence Tier (5-Level)',
    addQKeyLabel: 'Narrative Domain (Q-KEY)',
    addAiCheckbox: 'Generate free deep Gemini analysis (Dual-Map + Pi math + Film scene)',
    addCancelBtn: 'Cancel',
    addSubmitBtn: 'Ingest & Plot Trajectory',
    addSubmittingBtn: 'Analyzing & Plotting...',
    geminiErrTitle: 'Unable to complete Gemini analysis. Please retry.',
    geminiErrConnect: 'Failed to reach analysis backend.',
  },
  fr: {
    brandTitle: 'Foresight Paths Observatory',
    dominantLabel: 'Trajectoire Dominante :',
    backendBtn: 'Moteurs & Protocoles',
    addEventBtnShort: 'Ajouter',
    addEventBtnTail: 'un événement',
    filterAll: 'Tout',
    filterEvents: 'Faits observés',
    filterForecasts: 'Prévisions',
    streamStart: 'Démarrer le flux',
    streamPause: 'Pause du flux',
    nextEvent: 'Événement suivant',
    simulateGemini: 'Prédire la suite (Gemini)',
    simulatingGemini: 'Prédiction...',
    resetMap: 'Réinit.',
    mapHintPre: 'Cliquez sur un',
    mapHintEvents: 'fait observé',
    mapHintOr: 'ou',
    mapHintForecasts: 'scénario prévu',
    mapHintPost: 'ou nœud mondial/chiffré pour inspecter l’analyse complète',
    forecastModelNote: 'Les pourcentages affichés sont des pondérations heuristiques de scénarios, pas des probabilités réelles calibrées.',
    feedHeader: 'Flux Mondial Unifié, Nœuds Chiffrés & Prévisions (Cliquer pour détails)',
    feedLegend: 'Lignes pleines : faits réels · Pointillés : prévisions · Losanges : cartes chiffrées',
    backToMap: 'Retour à la carte',
    backendModalTitle: 'Moteurs Arrière-Plan, Décodeur π, Cloud Agents & Pi Next',
    tabSemiotics: 'Cartes & Décodeur (π)',
    tabAch: 'Matrice ACH & Preuves',
    tabRiskGen: 'Risques, Agents & Soroban',
    tabProtocol: 'Passerelle Pi / x402 & Pi Next',
    tabCloudAgent: 'SoloHost & Hermes Cloud (Sans PC)',
    tabFilm: 'Scénario du Film',
    cloudAgentShort: 'Agent workspace',
    autoSenseOn: 'Actualisation automatique (90 s) : ACTIVE',
    autoSenseOff: 'Actualisation automatique : PAUSE',
    scanNow: 'Scanner maintenant',
    layerEvents: 'Faits & Prévisions',
    layerGlobal: 'Capteurs Mondiaux',
    layerCables: 'Câbles & Détroits',
    layerEncrypted: 'Cartes Chiffrées (π / Q)',
    liveShort: 'Direct',
    pausedShort: 'Pause',
    cloudShort: 'Agents',
    layersShort: 'Couches',
    forecastTag: 'Prévision',
    languageLabel: 'Langue de l’application',
    simpleMode: 'Mode simple',
    advancedMode: 'Mode avancé',
    closeLabel: 'Fermer',
    scenarioPrefix: 'Trajectoire :',
    drawerSummaryHeading: 'Synthèse Complète du Scénario',
    drawerPlatformLabel: 'Secteur & Plateforme : ',
    drawerThreatLabel: 'Mécanisme de Menace : ',
    drawerStagesHeading: 'Progression Étape par Étape',
    drawerVerifyHeading: 'Vérification, Rang Épistémique & Empreinte SHA-256',
    drawerMainTrigger: 'Facteur Principal : ',
    drawerEarlyWarning: 'Signal d’Alerte Précoce : ',
    drawerDualMapLink: 'Corrélation des 2 Cartes : ',
    drawerEpistemicTierLabel: 'Niveau de Preuve',
    drawerShaButton: 'Certifier Empreinte Cryptographique (SHA-256)',
    drawerFilmHeading: 'Séquence Cinématographique',
    drawerActPrefix: 'Acte',
    drawerBackendSummary: 'Détails Mathématiques & Protocoles (π, ACH, Pi/x402)',
    drawerOpenBackendBtn: 'Ouvrir les Moteurs & le Laboratoire de Décodage',
    drawerDeepenGemini: 'Approfondir ce Scénario avec Gemini',
    drawerUpdatingGemini: 'Mise à jour...',
    drawerPredictGemini: 'Générer la Prochaine Trajectoire via Gemini',
    drawerPredictingGemini: 'Calcul en cours...',
    addModalTitle: 'Injecter un Nouvel Événement dans la Carte des Trajectoires',
    addTitleLabel: 'Titre de l’événement *',
    addTitlePh: 'ex. Blocage des compensations énergétiques régionales',
    addSummaryLabel: 'Description détaillée et mesures initiales *',
    addSummaryPh: 'Décrivez les signaux techniques, financiers ou narratifs...',
    addSectorLabel: 'Secteur concerné',
    addTrackLabel: 'Voie analytique',
    addThreatLabel: 'Mécanisme de menace',
    addPlatformLabel: 'Couche plateforme ciblée',
    addCityLabel: 'Ville',
    addLatLabel: 'Latitude',
    addLngLabel: 'Longitude',
    addSourceLabel: 'Source signalante *',
    addSourcePh: 'ex. Télémétrie RIPE BGP ou communiqué officiel',
    addGradeLabel: 'Fiabilité OSINT de la source',
    addSpofLabel: 'Point de défaillance (SPOF) *',
    addSpofPh: 'ex. Nœud Cloud Core-IAM-EU',
    addParentLabel: 'Événement parent causal',
    addParentIndependent: 'Événement indépendant (nouvelle trajectoire)',
    addLatencyLabel: 'Pic de latence (+ms)',
    addBpsLabel: 'Impact marché (bps)',
    addDisinfoLabel: 'Vélocité désinfo (%)',
    addEpistemicLabel: 'Échelle de preuve (5 niveaux)',
    addQKeyLabel: 'Domaine narratif (Q-KEY)',
    addAiCheckbox: 'Générer une analyse Gemini gratuite (2 cartes + maths π + scène)',
    addCancelBtn: 'Annuler',
    addSubmitBtn: 'Ajouter et Tracer',
    addSubmittingBtn: 'Analyse en cours...',
    geminiErrTitle: 'Impossible de terminer l’analyse Gemini.',
    geminiErrConnect: 'Échec de connexion au serveur d’analyse.',
  },
  id: {
    brandTitle: 'Foresight Paths Observatory',
    dominantLabel: 'Lintasan Dominan:',
    backendBtn: 'Mekanisme Latar',
    addEventBtnShort: 'Tambah',
    addEventBtnTail: 'Berita / Kejadian',
    filterAll: 'Semua',
    filterEvents: 'Berita Terpantau',
    filterForecasts: 'Proyeksi',
    streamStart: 'Putar Aliran',
    streamPause: 'Jeda Aliran',
    nextEvent: 'Kejadian Berikutnya',
    simulateGemini: 'Prediksi Berikutnya (Gemini)',
    simulatingGemini: 'Memprediksi...',
    resetMap: 'Ulang',
    mapHintPre: 'Klik',
    mapHintEvents: 'berita terpantau',
    mapHintOr: 'atau',
    mapHintForecasts: 'proyeksi mendatang',
    mapHintPost: 'atau simpul global/terenkripsi di peta untuk melihat skenario lengkap',
    forecastModelNote: 'Persentase yang ditampilkan adalah bobot skenario heuristik, bukan probabilitas dunia nyata yang terkalibrasi.',
    feedHeader: 'Aliran Global Terpadu, Simpul Terenkripsi & Proyeksi (Klik untuk Detail)',
    feedLegend: 'Garis utuh: kejadian nyata · Putus-putus: proyeksi · Berlian: peta sandi',
    backToMap: 'Kembali ke Peta',
    backendModalTitle: 'Mekanisme Latar, Dekoder π, Agen Cloud & Studio Pi Next',
    tabSemiotics: 'Peta Ganda & Dekoder (π)',
    tabAch: 'Matriks ACH & Skala Bukti',
    tabRiskGen: 'Risiko, Agen & Soroban',
    tabProtocol: 'Gateway Pi / x402 & Pi Next',
    tabCloudAgent: 'SoloHost & Hermes Cloud (Tanpa PC)',
    tabFilm: 'Naskah Film',
    cloudAgentShort: 'Agent workspace',
    autoSenseOn: 'Pembaruan otomatis (90 dtk): AKTIF',
    autoSenseOff: 'Pembaruan otomatis: JEDA',
    scanNow: 'Pindai Global Sekarang',
    layerEvents: 'Berita & Proyeksi',
    layerGlobal: 'Sensor Global Langsung',
    layerCables: 'Kabel Laut & Selat',
    layerEncrypted: 'Peta Sandi (π / Q)',
    liveShort: 'Langsung',
    pausedShort: 'Jeda',
    cloudShort: 'Agents',
    layersShort: 'Lapisan',
    forecastTag: 'Proyeksi',
    languageLabel: 'Bahasa aplikasi',
    simpleMode: 'Mode Sederhana',
    advancedMode: 'Mode Lanjutan',
    closeLabel: 'Tutup',
    scenarioPrefix: 'Jalur:',
    drawerSummaryHeading: 'Ringkasan Lengkap Skenario',
    drawerPlatformLabel: 'Sektor & Platform: ',
    drawerThreatLabel: 'Mekanisme Ancaman: ',
    drawerStagesHeading: 'Perkembangan Skenario Tahap demi Tahap',
    drawerVerifyHeading: 'Verifikasi, Tingkat Epistemik & Hash SHA-256',
    drawerMainTrigger: 'Pemicu Utama: ',
    drawerEarlyWarning: 'Indikator Peringatan Dini: ',
    drawerDualMapLink: 'Korelasi Peta Ganda: ',
    drawerEpistemicTierLabel: 'Tingkat Bukti',
    drawerShaButton: 'Buat Sidik Kriptografi (SHA-256)',
    drawerFilmHeading: 'Adegan Film Tersinkronisasi',
    drawerActPrefix: 'Babak',
    drawerBackendSummary: 'Rincian Matematika & Protokol (π, ACH, Pi/x402)',
    drawerOpenBackendBtn: 'Buka Mekanisme Latar & Lab Dekoder',
    drawerDeepenGemini: 'Perdalam & Perbarui Skenario via Gemini',
    drawerUpdatingGemini: 'Memperbarui...',
    drawerPredictGemini: 'Buat Lintasan Berikutnya via Gemini',
    drawerPredictingGemini: 'Membuat Proyeksi...',
    addModalTitle: 'Masukkan Berita / Kejadian Baru ke Peta Ancaman',
    addTitleLabel: 'Judul Kejadian *',
    addTitlePh: 'cth. Gangguan kliring kontrak energi berjangka regional',
    addSummaryLabel: 'Ringkasan Terperinci & Data Awal *',
    addSummaryPh: 'Jelaskan indikator teknis, finansial, atau naratif...',
    addSectorLabel: 'Sektor Terdampak',
    addTrackLabel: 'Jalur Riset',
    addThreatLabel: 'Mekanisme Ancaman',
    addPlatformLabel: 'Lapisan Platform Target',
    addCityLabel: 'Kota',
    addLatLabel: 'Lintang (Lat)',
    addLngLabel: 'Bujur (Lng)',
    addSourceLabel: 'Sumber Pelapor *',
    addSourcePh: 'cth. Telemetri RIPE BGP atau Rilis Bank Sentral',
    addGradeLabel: 'Peringkat Keandalan Sumber OSINT',
    addSpofLabel: 'Titik Kegagalan / Simpul Terkait (SPOF) *',
    addSpofPh: 'cth. Node Cloud Core-IAM-EU',
    addParentLabel: 'Kejadian Induk Penyebab (Tautan Kausal)',
    addParentIndependent: 'Kejadian Mandiri (Awal Lintasan Baru)',
    addLatencyLabel: 'Lonjakan Latensi (+ms)',
    addBpsLabel: 'Dampak Pasar (bps)',
    addDisinfoLabel: 'Tekanan Disinformasi (%)',
    addEpistemicLabel: 'Klasifikasi Bukti 5 Tingkat',
    addQKeyLabel: 'Domain Narasi (Q-KEY)',
    addAiCheckbox: 'Hasilkan analisis mendalam Gemini gratis (Peta Ganda + π + Adegan Film)',
    addCancelBtn: 'Batal',
    addSubmitBtn: 'Masukkan & Gambar Lintasan',
    addSubmittingBtn: 'Menganalisis...',
    geminiErrTitle: 'Gagal menyelesaikan analisis Gemini. Coba lagi.',
    geminiErrConnect: 'Gagal terhubung ke layanan analisis.',
  },
  vi: {
    brandTitle: 'Foresight Paths Observatory',
    dominantLabel: 'Quỹ Đạo Chủ Đạo:',
    backendBtn: 'Cơ Chế Hệ Thống',
    addEventBtnShort: 'Thêm Tin',
    addEventBtnTail: '/ Sự Kiện',
    filterAll: 'Tất Cả',
    filterEvents: 'Tin Đã Ghi Nhận',
    filterForecasts: 'Dự Báo Sắp Tới',
    streamStart: 'Chạy Dòng Tin',
    streamPause: 'Tạm Dừng',
    nextEvent: 'Sự Kiện Tiếp',
    simulateGemini: 'Dự Báo Tiếp (Gemini)',
    simulatingGemini: 'Đang dự báo...',
    resetMap: 'Đặt Lại',
    mapHintPre: 'Nhấn vào bất kỳ',
    mapHintEvents: 'sự kiện thực tế',
    mapHintOr: 'hoặc',
    mapHintForecasts: 'dự báo sắp tới',
    mapHintPost: 'hoặc nút toàn cầu/mã hóa trên bản đồ để xem trọn kịch bản',
    forecastModelNote: 'Các tỷ lệ hiển thị là trọng số kịch bản theo heuristic, không phải xác suất thực tế đã được hiệu chỉnh.',
    feedHeader: 'Luồng Toàn Cầu Hợp Nhất, Nút Mã Hóa & Dự Báo (Nhấn Để Xem Kịch Bản)',
    feedLegend: 'Đường liền: sự kiện thật · Nét đứt: dự báo · Hình thoi: bản đồ mã hóa',
    backToMap: 'Quay Lại Bản Đồ',
    backendModalTitle: 'Cơ Chế Phân Tích, Phòng Giải Mã π, Tác Nhân Cloud & Pi Next',
    tabSemiotics: 'Bản Đồ Kép & Giải Mã (π)',
    tabAch: 'Ma Trận ACH & Bằng Chứng',
    tabRiskGen: 'Rủi Ro, Tác Nhân & Soroban',
    tabProtocol: 'Cổng Pi / x402 & Pi Next',
    tabCloudAgent: 'SoloHost & Hermes Cloud (Không Cần PC)',
    tabFilm: 'Kịch Bản Phim',
    cloudAgentShort: 'Agent workspace',
    autoSenseOn: 'Tự động cập nhật (90 giây): BẬT',
    autoSenseOff: 'Tự động cập nhật: TẠM DỪNG',
    scanNow: 'Quét Toàn Cầu Ngay',
    layerEvents: 'Tin Tức & Dự Báo',
    layerGlobal: 'Cảm Biến Toàn Cầu',
    layerCables: 'Cáp Biển & Eo Biển',
    layerEncrypted: 'Bản Đồ Mã Hóa (π / Q)',
    liveShort: 'Trực tiếp',
    pausedShort: 'Tạm dừng',
    cloudShort: 'Đám mây',
    layersShort: 'Lớp',
    forecastTag: 'Dự báo',
    languageLabel: 'Ngôn ngữ ứng dụng',
    simpleMode: 'Chế độ đơn giản',
    advancedMode: 'Chế độ nâng cao',
    closeLabel: 'Đóng',
    scenarioPrefix: 'Hướng:',
    drawerSummaryHeading: 'Tóm Tắt Kịch Bản Toàn Diện',
    drawerPlatformLabel: 'Lĩnh Vực & Nền Tảng: ',
    drawerThreatLabel: 'Cơ Chế Đe Dọa: ',
    drawerStagesHeading: 'Diễn Biến Kịch Bản Từng Bước',
    drawerVerifyHeading: 'Xác Minh, Cấp Bằng Chứng & Dấu Vân Tay SHA-256',
    drawerMainTrigger: 'Tác Nhân Chính: ',
    drawerEarlyWarning: 'Chỉ Báo Cảnh Báo Sớm: ',
    drawerDualMapLink: 'Liên Kết Bản Đồ Kép: ',
    drawerEpistemicTierLabel: 'Cấp Bằng Chứng',
    drawerShaButton: 'Tạo Dấu Vân Tay Mật Mã (SHA-256)',
    drawerFilmHeading: 'Phân Cảnh Phim Đồng Bộ',
    drawerActPrefix: 'Hồi',
    drawerBackendSummary: 'Chi Tiết Toán Học & Giao Thức (π, ACH, Pi/x402)',
    drawerOpenBackendBtn: 'Mở Cơ Chế Hệ Thống & Phòng Giải Mã',
    drawerDeepenGemini: 'Phân Tích Sâu & Cập Nhật Qua Gemini',
    drawerUpdatingGemini: 'Đang cập nhật...',
    drawerPredictGemini: 'Tạo Quỹ Đạo Tiếp Theo Qua Gemini',
    drawerPredictingGemini: 'Đang suy luận...',
    addModalTitle: 'Nhập Sự Kiện Mới Vào Bản Đồ Quỹ Đạo & Mối Đe Dọa',
    addTitleLabel: 'Tiêu Đề Sự Kiện *',
    addTitlePh: 'vd. Gián đoạn thanh toán hợp đồng năng lượng khu vực',
    addSummaryLabel: 'Mô Tả Chi Tiết & Dữ Liệu Ban Đầu *',
    addSummaryPh: 'Mô tả các tín hiệu kỹ thuật, tài chính hoặc dư luận...',
    addSectorLabel: 'Lĩnh Vực Ảnh Hưởng',
    addTrackLabel: 'Luồng Nghiên Cứu',
    addThreatLabel: 'Cơ Chế Đe Dọa',
    addPlatformLabel: 'Tầng Nền Tảng Mục Tiêu',
    addCityLabel: 'Thành Phố',
    addLatLabel: 'Vĩ Độ',
    addLngLabel: 'Kinh Độ',
    addSourceLabel: 'Nguồn Báo Cáo *',
    addSourcePh: 'vd. Dữ liệu RIPE BGP hoặc thông cáo Ngân hàng Trung ương',
    addGradeLabel: 'Độ Tin Cậy Nguồn OSINT',
    addSpofLabel: 'Điểm Lỗi Đơn / Nút Liên Kết (SPOF) *',
    addSpofPh: 'vd. Nút Đám Mây Core-IAM-EU',
    addParentLabel: 'Sự Kiện Gốc Gây Ra (Liên Kết Nhân Quả)',
    addParentIndependent: 'Sự Kiện Độc Lập (Khởi Đầu Quỹ Đạo Mới)',
    addLatencyLabel: 'Độ Trễ Tăng (+ms)',
    addBpsLabel: 'Tác Động Thị Trường (bps)',
    addDisinfoLabel: 'Áp Lực Tin Giả (%)',
    addEpistemicLabel: 'Phân Loại Bằng Chứng 5 Cấp',
    addQKeyLabel: 'Miền Tường Thuật (Q-KEY)',
    addAiCheckbox: 'Tạo phân tích chuyên sâu miễn phí qua Gemini (2 bản đồ + π + cảnh phim)',
    addCancelBtn: 'Hủy',
    addSubmitBtn: 'Nhập & Vẽ Quỹ Đạo',
    addSubmittingBtn: 'Đang phân tích...',
    geminiErrTitle: 'Không thể hoàn tất phân tích Gemini. Vui lòng thử lại.',
    geminiErrConnect: 'Không thể kết nối máy chủ phân tích.',
  },
});

const GLOBAL_UI_COPY: Record<'es' | 'zh' | 'hi', Partial<FullUiCopy>> = {
  es: {
    brandTitle: 'Foresight Paths',
    dominantLabel: 'Trayectoria principal:',
    backendBtn: 'Mecánica del sistema',
    addEventBtnShort: 'Añadir noticia',
    addEventBtnTail: '/ Evento',
    filterAll: 'Todos',
    filterEvents: 'Noticias observadas',
    filterForecasts: 'Pronósticos',
    streamStart: 'Iniciar flujo',
    streamPause: 'Pausar flujo',
    nextEvent: 'Siguiente evento',
    simulateGemini: 'Predecir el siguiente (Gemini)',
    simulatingGemini: 'Prediciendo…',
    resetMap: 'Restablecer',
    mapHintPre: 'Haz clic en cualquier',
    mapHintEvents: 'evento de noticias observado',
    mapHintOr: 'o',
    mapHintForecasts: 'pronóstico próximo',
    mapHintPost: 'o nodo global/cifrado del mapa para consultar el escenario completo',
    forecastModelNote: 'Los porcentajes son ponderaciones heurísticas de escenarios, no probabilidades reales calibradas.',
    feedHeader: 'Flujo global unificado, nodos cifrados y pronósticos (selecciona para ver el escenario)',
    feedLegend: 'Arcos continuos: eventos observados · discontinuos: pronósticos · rombos: mapa cifrado',
    backToMap: 'Volver al mapa',
    backendModalTitle: 'Mecánica del sistema, laboratorio de decodificación y agentes Pi / x402',
    tabSemiotics: 'Mapas duales y decodificadores (π)',
    tabAch: 'Matriz ACH y nivel de evidencia',
    tabRiskGen: 'Riesgo, agentes y Soroban',
    tabProtocol: 'Pi / x402 y plan Pi Next',
    tabCloudAgent: 'SoloHost y Hermes en la nube (sin PC)',
    tabFilm: 'Guion cinematográfico',
    cloudAgentShort: 'Espacio de agentes',
    autoSenseOn: 'Actualización automática (90 s): ACTIVADA',
    autoSenseOff: 'Actualización automática: PAUSADA',
    scanNow: 'Analizar el mundo ahora',
    layerEvents: 'Noticias y pronósticos',
    layerGlobal: 'Sensores globales en vivo',
    layerCables: 'Cables y puntos críticos',
    layerEncrypted: 'Mapas cifrados (π / Q)',
    liveShort: 'En vivo',
    pausedShort: 'En pausa',
    cloudShort: 'Agentes',
    layersShort: 'Capas',
    forecastTag: 'Pronóstico',
    languageLabel: 'Idioma de la aplicación',
    simpleMode: 'Modo sencillo',
    advancedMode: 'Modo avanzado',
    closeLabel: 'Cerrar',
    scenarioPrefix: 'Trayectoria:',
    drawerSummaryHeading: 'Resumen completo del escenario',
    drawerPlatformLabel: 'Sector y plataforma: ',
    drawerThreatLabel: 'Mecanismo de amenaza: ',
    drawerStagesHeading: 'Evolución del escenario paso a paso',
    drawerVerifyHeading: 'Verificación, nivel epistemológico y huella SHA-256',
    drawerMainTrigger: 'Impulsor principal: ',
    drawerEarlyWarning: 'Indicador de alerta temprana: ',
    drawerDualMapLink: 'Vínculo entre mapas: ',
    drawerEpistemicTierLabel: 'Nivel epistemológico',
    drawerShaButton: 'Calcular huella criptográfica (SHA-256)',
    drawerFilmHeading: 'Escena cinematográfica sincronizada',
    drawerActPrefix: 'Acto',
    drawerBackendSummary: 'Matemáticas del sistema y detalles de verificación (π, ACH, Pi/x402)',
    drawerOpenBackendBtn: 'Abrir mecánica del sistema y laboratorio de decodificación',
    drawerDeepenGemini: 'Profundizar y actualizar el escenario con Gemini',
    drawerUpdatingGemini: 'Actualizando el escenario…',
    drawerPredictGemini: 'Generar la siguiente trayectoria con Gemini',
    drawerPredictingGemini: 'Calculando la siguiente trayectoria…',
    addModalTitle: 'Incorporar noticias o eventos en vivo al mapa de trayectorias y amenazas',
    addTitleLabel: 'Titular del evento *',
    addTitlePh: 'p. ej., interrupción de compensación en una bolsa regional de futuros de energía',
    addSummaryLabel: 'Resumen detallado y telemetría inicial *',
    addSummaryPh: 'Describe señales técnicas, financieras o narrativas observadas…',
    addSectorLabel: 'Sector afectado',
    addTrackLabel: 'Línea de investigación',
    addThreatLabel: 'Mecanismo de amenaza',
    addPlatformLabel: 'Capa de plataforma objetivo',
    addCityLabel: 'Ciudad',
    addLatLabel: 'Latitud',
    addLngLabel: 'Longitud',
    addSourceLabel: 'Fuente del informe *',
    addSourcePh: 'p. ej., telemetría RIPE BGP o un comunicado del banco central',
    addGradeLabel: 'Fiabilidad de la fuente OSINT',
    addSpofLabel: 'Punto único de fallo / nodo (SPOF) *',
    addSpofPh: 'p. ej., nodo de nube Core-IAM-EU',
    addParentLabel: 'Evento causal principal (vínculo del arco)',
    addParentIndependent: 'Evento independiente (nuevo origen de trayectoria)',
    addLatencyLabel: 'Pico de latencia (+ms)',
    addBpsLabel: 'Impacto de mercado (bps)',
    addDisinfoLabel: 'Velocidad de desinformación (%)',
    addEpistemicLabel: 'Nivel epistemológico de evidencia (5 niveles)',
    addQKeyLabel: 'Dominio narrativo (Q-KEY)',
    addAiCheckbox: 'Generar análisis profundo gratuito con Gemini (mapa dual + matemáticas Pi + escena)',
    addCancelBtn: 'Cancelar',
    addSubmitBtn: 'Incorporar y trazar trayectoria',
    addSubmittingBtn: 'Analizando y trazando…',
    geminiErrTitle: 'No se pudo completar el análisis de Gemini. Inténtalo de nuevo.',
    geminiErrConnect: 'No se pudo conectar con el servicio de análisis.',
  },
  zh: {
    brandTitle: 'Foresight Paths',
    dominantLabel: '当前主导路径：',
    backendBtn: '后台机制',
    addEventBtnShort: '添加新闻',
    addEventBtnTail: '/ 事件',
    filterAll: '全部',
    filterEvents: '已观测新闻',
    filterForecasts: '未来预测',
    streamStart: '启动数据流',
    streamPause: '暂停数据流',
    nextEvent: '下一个事件',
    simulateGemini: '预测下一条路径（Gemini）',
    simulatingGemini: '正在预测…',
    resetMap: '重置',
    mapHintPre: '点击任意',
    mapHintEvents: '已观测新闻事件',
    mapHintOr: '或',
    mapHintForecasts: '即将发生的预测',
    mapHintPost: '或地图上的全球/加密节点以查看完整情景',
    forecastModelNote: '显示的百分比是启发式情景权重，并非经过校准的现实概率。',
    feedHeader: '全球统一信息流、加密节点与预测（点击查看完整情景）',
    feedLegend: '实线弧线：已观测事件 · 虚线弧线：预测 · 菱形：加密地图',
    backToMap: '返回地图',
    backendModalTitle: '后台机制、解码实验室、云端代理与 Pi / x402',
    tabSemiotics: '双地图与解码器（π）',
    tabAch: 'ACH 与证据矩阵',
    tabRiskGen: '风险、代理与 Soroban',
    tabProtocol: 'Pi / x402 与 Pi Next 计划',
    tabCloudAgent: '云端 SoloHost 与 Hermes（无需电脑）',
    tabFilm: '影片脚本',
    cloudAgentShort: '代理工作区',
    autoSenseOn: '自动刷新（90 秒）：已开启',
    autoSenseOff: '自动刷新：已暂停',
    scanNow: '立即感知全球动态',
    layerEvents: '新闻与预测',
    layerGlobal: '实时全球传感器',
    layerCables: '海底电缆与关键通道',
    layerEncrypted: '加密地图（π / Q）',
    liveShort: '实时',
    pausedShort: '已暂停',
    cloudShort: '代理',
    layersShort: '图层',
    forecastTag: '预测',
    languageLabel: '应用语言',
    simpleMode: '简易模式',
    advancedMode: '高级模式',
    closeLabel: '关闭',
    scenarioPrefix: '路径：',
    drawerSummaryHeading: '完整情景摘要',
    drawerPlatformLabel: '行业与平台：',
    drawerThreatLabel: '威胁机制：',
    drawerStagesHeading: '情景逐步演变',
    drawerVerifyHeading: '验证、认知层级与 SHA-256 摘要',
    drawerMainTrigger: '主要驱动因素：',
    drawerEarlyWarning: '早期预警指标：',
    drawerDualMapLink: '双地图关联：',
    drawerEpistemicTierLabel: '认知层级',
    drawerShaButton: '计算加密摘要（SHA-256）',
    drawerFilmHeading: '同步电影场景',
    drawerActPrefix: '幕',
    drawerBackendSummary: '后台数学与验证详情（π、ACH、Pi/x402）',
    drawerOpenBackendBtn: '打开后台机制与解码实验室',
    drawerDeepenGemini: '使用 Gemini 深化并更新情景',
    drawerUpdatingGemini: '正在更新情景…',
    drawerPredictGemini: '使用 Gemini 生成下一条路径',
    drawerPredictingGemini: '正在推演下一条路径…',
    addModalTitle: '将实时新闻或事件录入路径与威胁地图',
    addTitleLabel: '事件标题 *',
    addTitlePh: '例如：区域能源期货交易所结算中断',
    addSummaryLabel: '详细摘要与初始遥测数据 *',
    addSummaryPh: '描述已观测到的技术、金融或叙事信号…',
    addSectorLabel: '受影响行业',
    addTrackLabel: '研究方向',
    addThreatLabel: '威胁机制',
    addPlatformLabel: '目标平台层',
    addCityLabel: '城市',
    addLatLabel: '纬度',
    addLngLabel: '经度',
    addSourceLabel: '报告来源 *',
    addSourcePh: '例如：RIPE BGP 遥测或中央银行公告',
    addGradeLabel: 'OSINT 来源可靠性等级',
    addSpofLabel: '单点故障 / 节点（SPOF）*',
    addSpofPh: '例如：Core-IAM-EU 云节点',
    addParentLabel: '因果父事件（弧线关联）',
    addParentIndependent: '独立事件（新路径起点）',
    addLatencyLabel: '延迟峰值（+ms）',
    addBpsLabel: '市场影响（bps）',
    addDisinfoLabel: '虚假信息传播速度（%）',
    addEpistemicLabel: '证据认知层级（5 级）',
    addQKeyLabel: '叙事领域（Q-KEY）',
    addAiCheckbox: '使用 Gemini 免费生成深入分析（双地图 + Pi 数学 + 电影场景）',
    addCancelBtn: '取消',
    addSubmitBtn: '录入并绘制路径',
    addSubmittingBtn: '正在分析并绘制…',
    geminiErrTitle: 'Gemini 分析未能完成，请重试。',
    geminiErrConnect: '无法连接到分析后端。',
  },
  hi: {
    brandTitle: 'Foresight Paths',
    dominantLabel: 'प्रमुख परिदृश्य:',
    backendBtn: 'बैकएंड तंत्र',
    addEventBtnShort: 'समाचार जोड़ें',
    addEventBtnTail: '/ घटना',
    filterAll: 'सभी',
    filterEvents: 'देखी गई खबरें',
    filterForecasts: 'पूर्वानुमान',
    streamStart: 'स्ट्रीम शुरू करें',
    streamPause: 'स्ट्रीम रोकें',
    nextEvent: 'अगली घटना',
    simulateGemini: 'अगला परिदृश्य अनुमानित करें (Gemini)',
    simulatingGemini: 'अनुमान लगाया जा रहा है…',
    resetMap: 'रीसेट',
    mapHintPre: 'किसी भी',
    mapHintEvents: 'देखी गई समाचार घटना',
    mapHintOr: 'या',
    mapHintForecasts: 'आगामी पूर्वानुमान',
    mapHintPost: 'या पूर्ण परिदृश्य देखने के लिए मानचित्र पर वैश्विक/एन्क्रिप्टेड नोड चुनें',
    forecastModelNote: 'दिखाए गए प्रतिशत अनुमानित परिदृश्य भार हैं, वास्तविक दुनिया की कैलिब्रेटेड संभावनाएँ नहीं।',
    feedHeader: 'एकीकृत वैश्विक फ़ीड, एन्क्रिप्टेड नोड और पूर्वानुमान (पूरा परिदृश्य देखने के लिए क्लिक करें)',
    feedLegend: 'ठोस चाप: देखी गई घटनाएँ · टूटी रेखाएँ: पूर्वानुमान · हीरे: एन्क्रिप्टेड मानचित्र',
    backToMap: 'मानचित्र पर वापस',
    backendModalTitle: 'बैकएंड तंत्र, डिकोडर लैब, क्लाउड एजेंट और Pi / x402',
    tabSemiotics: 'दोहरे मानचित्र और डिकोडर (π)',
    tabAch: 'ACH और साक्ष्य मैट्रिक्स',
    tabRiskGen: 'जोखिम, एजेंट और Soroban',
    tabProtocol: 'Pi / x402 और Pi Next योजना',
    tabCloudAgent: 'क्लाउड SoloHost और Hermes (बिना PC)',
    tabFilm: 'फ़िल्म स्क्रिप्ट',
    cloudAgentShort: 'एजेंट कार्यक्षेत्र',
    autoSenseOn: 'स्वतः ताज़ा (90 सेकंड): चालू',
    autoSenseOff: 'स्वतः ताज़ा: रुका हुआ',
    scanNow: 'अभी वैश्विक संकेत देखें',
    layerEvents: 'समाचार और पूर्वानुमान',
    layerGlobal: 'लाइव वैश्विक सेंसर',
    layerCables: 'केबल और रणनीतिक मार्ग',
    layerEncrypted: 'एन्क्रिप्टेड मानचित्र (π / Q)',
    liveShort: 'लाइव',
    pausedShort: 'रुका हुआ',
    cloudShort: 'एजेंट',
    layersShort: 'परतें',
    forecastTag: 'पूर्वानुमान',
    languageLabel: 'एप्लिकेशन की भाषा',
    simpleMode: 'सरल मोड',
    advancedMode: 'उन्नत मोड',
    closeLabel: 'बंद करें',
    scenarioPrefix: 'परिदृश्य:',
    drawerSummaryHeading: 'पूरा परिदृश्य सारांश',
    drawerPlatformLabel: 'क्षेत्र और प्लेटफ़ॉर्म: ',
    drawerThreatLabel: 'खतरे का तंत्र: ',
    drawerStagesHeading: 'परिदृश्य का चरण-दर-चरण विकास',
    drawerVerifyHeading: 'सत्यापन, ज्ञान-स्तर और SHA-256 डाइजेस्ट',
    drawerMainTrigger: 'मुख्य कारण: ',
    drawerEarlyWarning: 'प्रारंभिक चेतावनी संकेतक: ',
    drawerDualMapLink: 'दोहरा-मानचित्र संबंध: ',
    drawerEpistemicTierLabel: 'ज्ञान-स्तर',
    drawerShaButton: 'क्रिप्टोग्राफ़िक डाइजेस्ट निकालें (SHA-256)',
    drawerFilmHeading: 'समन्वित फ़िल्म दृश्य',
    drawerActPrefix: 'अंक',
    drawerBackendSummary: 'बैकएंड गणित और सत्यापन विवरण (π, ACH, Pi/x402)',
    drawerOpenBackendBtn: 'बैकएंड तंत्र और डिकोडर लैब खोलें',
    drawerDeepenGemini: 'Gemini से परिदृश्य को गहराई दें और अपडेट करें',
    drawerUpdatingGemini: 'परिदृश्य अपडेट हो रहा है…',
    drawerPredictGemini: 'Gemini से अगला परिदृश्य तैयार करें',
    drawerPredictingGemini: 'अगला परिदृश्य तैयार हो रहा है…',
    addModalTitle: 'लाइव समाचार या घटना को परिदृश्य और खतरा मानचित्र में जोड़ें',
    addTitleLabel: 'घटना शीर्षक *',
    addTitlePh: 'उदाहरण: क्षेत्रीय ऊर्जा वायदा एक्सचेंज में निपटान रुकना',
    addSummaryLabel: 'विस्तृत सारांश और प्रारंभिक टेलीमेट्री *',
    addSummaryPh: 'देखे गए तकनीकी, वित्तीय या कथात्मक संकेतों का वर्णन करें…',
    addSectorLabel: 'प्रभावित क्षेत्र',
    addTrackLabel: 'अनुसंधान दिशा',
    addThreatLabel: 'खतरे का तंत्र',
    addPlatformLabel: 'लक्षित प्लेटफ़ॉर्म परत',
    addCityLabel: 'शहर',
    addLatLabel: 'अक्षांश',
    addLngLabel: 'देशांतर',
    addSourceLabel: 'रिपोर्टिंग स्रोत *',
    addSourcePh: 'उदाहरण: RIPE BGP टेलीमेट्री या केंद्रीय बैंक की सूचना',
    addGradeLabel: 'OSINT स्रोत विश्वसनीयता स्तर',
    addSpofLabel: 'विफलता का एकल बिंदु / नोड (SPOF) *',
    addSpofPh: 'उदाहरण: Core-IAM-EU क्लाउड नोड',
    addParentLabel: 'कारणात्मक मूल घटना (आर्क लिंक)',
    addParentIndependent: 'स्वतंत्र घटना (नया परिदृश्य आरंभ)',
    addLatencyLabel: 'विलंबता वृद्धि (+ms)',
    addBpsLabel: 'बाज़ार प्रभाव (bps)',
    addDisinfoLabel: 'दुष्प्रचार की गति (%)',
    addEpistemicLabel: 'साक्ष्य ज्ञान-स्तर (5 स्तर)',
    addQKeyLabel: 'कथात्मक क्षेत्र (Q-KEY)',
    addAiCheckbox: 'Gemini से निःशुल्क गहन विश्लेषण बनाएं (दोहरा मानचित्र + Pi गणित + फ़िल्म दृश्य)',
    addCancelBtn: 'रद्द करें',
    addSubmitBtn: 'जोड़ें और परिदृश्य मानचित्रित करें',
    addSubmittingBtn: 'विश्लेषण और मानचित्रण हो रहा है…',
    geminiErrTitle: 'Gemini विश्लेषण पूरा नहीं हो सका। कृपया पुनः प्रयास करें।',
    geminiErrConnect: 'विश्लेषण बैकएंड से जुड़ने में विफल।',
  },
};

export const UI_COPY: Record<AppLocale, FullUiCopy> = withLocaleTreeFallback({
  ...CORE_UI_COPY,
  es: { ...CORE_UI_COPY.en, ...GLOBAL_UI_COPY.es },
  zh: { ...CORE_UI_COPY.en, ...GLOBAL_UI_COPY.zh },
  hi: { ...CORE_UI_COPY.en, ...GLOBAL_UI_COPY.hi },
});


export function getScenarioCopy(id: ScenarioId, locale: AppLocale) {
  return SCENARIO_I18N[locale][id];
}

export function getSectorCopy(id: SectorType, locale: AppLocale) {
  return SECTOR_I18N[locale][id];
}

export function getTrackCopy(id: ResearchTrack, locale: AppLocale) {
  return TRACK_I18N[locale][id];
}

export function getThreatCopy(id: ThreatMechanismId, locale: AppLocale) {
  return THREAT_I18N[locale][id];
}

export function getPlatformCopy(id: PlatformLayerId, locale: AppLocale) {
  return PLATFORM_I18N[locale][id];
}

export function getHypothesisCopy(id: HypothesisId, locale: AppLocale) {
  return HYPOTHESIS_I18N[locale][id];
}

export function getReliabilityCopy(grade: ReliabilityGrade, locale: AppLocale) {
  return RELIABILITY_I18N[locale][grade];
}

export function getEpistemicCopy(tier: EpistemicTier, locale: AppLocale) {
  return EPISTEMIC_I18N[locale][tier];
}

export function getQKeyCopy(id: QKeyDomainId, locale: AppLocale) {
  return QKEY_I18N[locale][id];
}

export function getRegionLabel(key: RegionViewKey, locale: AppLocale) {
  return REGION_LABELS_I18N[locale][key];
}

export function getEncryptedNodeCopy(node: EncryptedMapNode, locale: AppLocale) {
  const tr = ENCRYPTED_NODES_I18N[locale][node.id];
  if (!tr) {
    return {
      title: locale === 'ar' ? node.titleAr : node.titleEn,
      city: node.city,
      infraFact: node.verifiedInfraFactAr,
      narrative: node.codedNarrativeReadingAr,
    };
  }
  return tr;
}

export function localizeEvent(ev: LiveEvent, locale: AppLocale): LiveEvent {
  if (locale === 'ar' || ev.aiAnalyzed) return ev;
  const tr = SEED_EVENTS_I18N[locale]?.[ev.id];
  if (!tr) return ev;

  return {
    ...ev,
    title: tr.title,
    summary: tr.summary,
    technicalDetails: tr.technicalDetails,
    coordinates: {
      ...ev.coordinates,
      city: tr.city,
    },
    sourceName: tr.sourceName,
    spofNode: tr.spofNode,
    redTeamCounter: tr.redTeamCounter,
    achEvidence: {
      human_error: { ...ev.achEvidence.human_error, note: tr.achNotes.human_error },
      infra_failure: { ...ev.achEvidence.infra_failure, note: tr.achNotes.infra_failure },
      cyber_attack: { ...ev.achEvidence.cyber_attack, note: tr.achNotes.cyber_attack },
      disinfo_cascade: { ...ev.achEvidence.disinfo_cascade, note: tr.achNotes.disinfo_cascade },
    },
    filmScene: ev.filmScene
      ? {
          ...ev.filmScene,
          title: tr.filmTitle,
          location: tr.filmLocation,
          protagonists: tr.filmProtagonists,
          groundedReality: tr.filmReality,
          dramaticConflict: tr.filmConflict,
          dialogueExcerpt: tr.filmDialogue,
        }
      : undefined,
  };
}

export function localizeMarker(m: SemioticMarker, locale: AppLocale): SemioticMarker {
  if (locale === 'ar') return m;
  const tr = SEMIOTIC_I18N[locale]?.[m.id];
  if (!tr) return m;
  return {
    ...m,
    title: tr.title,
    visualElement: tr.visual,
    institutionalMeaning: tr.meaning,
    macroIndicator: tr.macro,
  };
}

export function localizeGovernanceProposal(
  p: GovernanceProposal,
  locale: AppLocale
): GovernanceProposal {
  if (locale === 'ar') return p;
  const tr = GOVERNANCE_PROPOSALS_I18N[locale]?.[p.id];
  if (!tr) return p;
  return {
    ...p,
    title: tr.title,
    summary: tr.summary,
  };
}
