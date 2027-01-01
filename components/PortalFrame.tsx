'use client';

import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ArrowLeft, CircleHelp, Globe2, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { LOCALE_OPTIONS, isRtlLocale, setStoredLocale } from '@/lib/i18n';
import type { AppLocale } from '@/lib/types';
import { PORTAL_CHROME } from '@/lib/portal-i18n';
import GatewayNavigation from './GatewayNavigation';
import PortalGuideModal from './PortalGuideModal';
import { PORTAL_GUIDE_COPY, PORTAL_GUIDE_UI } from '@/lib/portal-guide-i18n';
import PiAppStudioSignIn from './PiAppStudioSignIn';

interface PortalFrameProps {
  locale: AppLocale;
  portalId: string;
  title: string;
  description: string;
  children: ReactNode;
}

export default function PortalFrame({
  locale,
  portalId,
  title,
  description,
  children,
}: PortalFrameProps) {
  const ar = locale === 'ar';
  const rtl = isRtlLocale(locale);
  const chrome = PORTAL_CHROME[locale];
  const guideUi = PORTAL_GUIDE_UI[locale];
  const [manuallyOpenedGuide, setManuallyOpenedGuide] = useState(false);
  const [dismissedInSession, setDismissedInSession] = useState(false);
  const guideStorageKey = `foresight-paths.portal-guide.v1.${encodeURIComponent(portalId)}.completed`;
  const subscribeToGuideState = useCallback((onStoreChange: () => void) => {
    window.addEventListener('storage', onStoreChange);
    window.addEventListener('foresight-paths:portal-guide-storage', onStoreChange);
    return () => {
      window.removeEventListener('storage', onStoreChange);
      window.removeEventListener('foresight-paths:portal-guide-storage', onStoreChange);
    };
  }, []);
  const getGuideCompletedSnapshot = useCallback(() => {
    try {
      return window.localStorage.getItem(guideStorageKey) === 'true';
    } catch {
      return false;
    }
  }, [guideStorageKey]);
  const getGuideServerSnapshot = useCallback(() => null, []);
  const isGuideCompleted = useSyncExternalStore(
    subscribeToGuideState,
    getGuideCompletedSnapshot,
    getGuideServerSnapshot
  );
  const hasGuide = Boolean(PORTAL_GUIDE_COPY[portalId]);
  const guideOpen = hasGuide && (manuallyOpenedGuide || (isGuideCompleted === false && !dismissedInSession));

  useEffect(() => {
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
    document.documentElement.lang = locale;
  }, [rtl, locale]);

  const closeGuide = useCallback(() => {
    try {
      window.localStorage.setItem(guideStorageKey, 'true');
      window.dispatchEvent(new Event('foresight-paths:portal-guide-storage'));
    } catch {
      // The guide still closes for the current mounted portal if storage is unavailable.
    }
    setDismissedInSession(true);
    setManuallyOpenedGuide(false);
  }, [guideStorageKey]);

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      className="foresight-theme-surface min-h-screen bg-[#07070B] text-[#F3F4F6]"
    >
      <header className="portal-frame-header sticky top-0 z-30 h-14 border-b border-[#2B2856] bg-[#0B0B14]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-3 px-3 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-11 min-w-11 shrink items-center justify-center gap-2 whitespace-nowrap text-sm font-bold tracking-tight text-white transition-colors hover:text-cyan-200 sm:text-base"
          >
            <Globe2 className="h-5 w-5 shrink-0 text-cyan-300" aria-hidden="true" />
            <span className="hidden truncate min-[480px]:inline">Foresight Paths</span>
          </Link>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              href="/"
              aria-label={chrome.mainObservatory}
              title={chrome.mainObservatory}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-white/10 px-2.5 text-[11px] font-semibold text-slate-200 transition hover:border-cyan-300/40 hover:text-white sm:px-3"
            >
              <ArrowLeft className={ar ? 'h-3.5 w-3.5 rotate-180' : 'h-3.5 w-3.5'} aria-hidden="true" />
              <span className="hidden min-[560px]:inline">{chrome.mainObservatory}</span>
            </Link>
            <label htmlFor="portal-locale-select" className="sr-only">
              {chrome.applicationLanguage}
            </label>
            <select
              id="portal-locale-select"
              value={locale}
              onChange={(event) => setStoredLocale(event.target.value as AppLocale)}
              aria-label={chrome.applicationLanguage}
              className="min-h-11 max-w-[76px] rounded-lg border border-white/10 bg-[#0C0D16] px-2 text-[11px] font-semibold text-slate-200 outline-none focus:border-cyan-300/60 sm:max-w-[124px]"
            >
              {LOCALE_OPTIONS.map((option) => (
                <option key={option.code} value={option.code} className="bg-[#0C0D16]">
                  {option.nativeLabel}
                </option>
              ))}
            </select>
            <Link
              href="/portals/profile"
              aria-label={locale === 'ar' ? 'فتح الملف الشخصي' : 'Open Pi profile'}
              title={locale === 'ar' ? 'الملف الشخصي' : 'Pi profile'}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-200 transition hover:border-cyan-300/40 hover:text-cyan-100 focus-visible:outline-2 focus-visible:outline-cyan-200"
            >
              <UserRound className="h-4 w-4" aria-hidden="true" />
            </Link>
            <PiAppStudioSignIn locale={locale} compact />
          </div>
        </div>
      </header>

      <GatewayNavigation locale={locale} />

      <main className="gateway-content-offset portal-frame-main mx-auto w-full max-w-[1600px] px-3 pb-24 pt-5 sm:px-6 sm:pt-7 lg:pb-10">
        <div className="mb-5 rounded-2xl border border-cyan-300/15 bg-gradient-to-br from-cyan-300/[0.07] via-white/[0.025] to-violet-300/[0.05] p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-200/75">
                {chrome.independentPortal}
              </p>
              <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                {title}
              </h1>
              <p className="mt-2 max-w-4xl text-sm leading-7 text-slate-300">
                {description}
              </p>
            </div>
            {hasGuide && (
            <button
              type="button"
              onClick={() => setManuallyOpenedGuide(true)}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-cyan-200/30 bg-cyan-200/[0.07] px-3 py-2 text-xs font-semibold text-cyan-100 transition hover:border-cyan-100/70 hover:bg-cyan-200/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
            >
              <CircleHelp className="h-4 w-4" aria-hidden="true" />
              <span>{guideUi.openGuide}</span>
            </button>
            )}
          </div>
        </div>

        <div className="min-w-0">{children}</div>
      </main>

      <PortalGuideModal portalId={portalId} locale={locale} open={guideOpen} onClose={closeGuide} />

      <footer className="gateway-content-offset portal-frame-footer border-t border-white/10 bg-[#090A12] px-4 py-5 pb-24 text-xs text-white/50 lg:pb-5">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <span>© {new Date().getUTCFullYear()} Foresight Paths</span>
          <Link href="/privacy" className="inline-flex min-h-11 items-center px-2 underline-offset-4 hover:text-cyan-100 hover:underline">
            {chrome.privacyPolicy}
          </Link>
        </div>
      </footer>
    </div>
  );
}
