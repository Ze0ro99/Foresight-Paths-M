'use client';

// Portal fault isolation (phase18c): an error thrown while rendering any
// portal route is contained here instead of taking down the whole app.
// The user sees only a calm explanation plus retry / directory / home —
// never the error message, stack, digest or any developer information.
// Sibling portals are separate routes and remain fully usable.

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import {
  getServerLocaleSnapshot,
  getStoredLocaleSnapshot,
  isRtlLocale,
  subscribeToLocale,
} from '@/lib/i18n';
import { PORTAL_FAULT_RECOVERY, portalFaultCopy } from '@/lib/portal-fault-isolation.mjs';

export default function PortalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const locale = useSyncExternalStore(
    subscribeToLocale,
    getStoredLocaleSnapshot,
    getServerLocaleSnapshot,
  );
  const copy = portalFaultCopy(locale);

  return (
    <main
      dir={isRtlLocale(locale) ? 'rtl' : 'ltr'}
      className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center px-4 py-16 text-center"
    >
      <div className="w-full rounded-3xl border border-white/10 bg-white/[0.04] p-8 shadow-2xl">
        <h1 className="text-2xl font-bold text-white">{copy.title}</h1>
        <p className="mt-3 text-sm leading-7 text-slate-300">{copy.body}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-full bg-purple-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-purple-500"
          >
            {copy.retry}
          </button>
          <Link
            href={PORTAL_FAULT_RECOVERY.directoryHref}
            className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-white/10"
          >
            {copy.directory}
          </Link>
          <Link
            href={PORTAL_FAULT_RECOVERY.homeHref}
            className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-white/10"
          >
            {copy.home}
          </Link>
        </div>
      </div>
    </main>
  );
}
