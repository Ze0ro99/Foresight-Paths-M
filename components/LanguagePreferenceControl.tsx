'use client';

import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';

import { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { Languages } from 'lucide-react';
import {
  getServerLocaleSnapshot,
  getStoredLocaleSnapshot,
  initializeLocaleFromDevice,
  LOCALE_OPTIONS,
  isRtlLocale,
  setStoredLocale,
  subscribeToLocale,
} from '@/lib/i18n';
import type { AppLocale } from '@/lib/types';

const LANGUAGE_LABEL: Record<AppLocale, string> = withLocaleTreeFallback({
  en: 'Choose application language',
  ar: 'اختيار لغة التطبيق',
  fr: 'Choisir la langue de l’application',
  id: 'Pilih bahasa aplikasi',
  vi: 'Chọn ngôn ngữ ứng dụng',
  es: 'Elegir idioma de la aplicación',
  zh: '选择应用语言',
  hi: 'एप्लिकेशन की भाषा चुनें',
});

export default function LanguagePreferenceControl() {
  const pathname = usePathname();
  const locale = useSyncExternalStore(
    subscribeToLocale,
    getStoredLocaleSnapshot,
    getServerLocaleSnapshot,
  );
  const isRtl = isRtlLocale(locale);

  useEffect(() => {
    initializeLocaleFromDevice();
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  }, [locale, isRtl]);

  // The home navigation and portal header own their respective language controls.
  if (pathname === '/' || pathname.startsWith('/portals/')) return null;

  return (
    <div
      className={`fixed right-4 z-[60] inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#5141A5] bg-[#0B0B14]/95 px-3 py-2 shadow-xl backdrop-blur ${
        pathname === '/portals'
          ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-[max(1rem,env(safe-area-inset-bottom))]'
          : 'bottom-[max(1rem,env(safe-area-inset-bottom))]'
      }`}
      dir="ltr"
    >
      <Languages className="h-4 w-4 shrink-0 text-[#C084FC]" aria-hidden="true" />
      <label htmlFor="global-app-locale" className="sr-only">
        {LANGUAGE_LABEL[locale]}
      </label>
      <select
        id="global-app-locale"
        value={locale}
        onChange={(event) => setStoredLocale(event.target.value as AppLocale)}
        aria-label={LANGUAGE_LABEL[locale]}
        className="min-h-11 max-w-40 cursor-pointer bg-transparent text-xs font-semibold text-white outline-none"
      >
        {LOCALE_OPTIONS.map((option) => (
          <option key={option.code} value={option.code} className="bg-[#0B0B14] text-white">
            {option.nativeLabel}
          </option>
        ))}
      </select>
    </div>
  );
}
