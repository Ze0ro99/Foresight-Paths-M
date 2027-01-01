'use client';

import { useSyncExternalStore } from 'react';
import GatewayNavigation from '@/components/GatewayNavigation';
import OpsaedenControlRoom from '@/components/OpsaedenControlRoom';
import {
  getServerLocaleSnapshot,
  getStoredLocaleSnapshot,
  subscribeToLocale,
} from '@/lib/i18n';

export default function OpsaedenPage() {
  // Follow the app locale like every other portal instead of forcing
  // Arabic, and keep the gateway navigation so the page is not a dead end.
  const locale = useSyncExternalStore(
    subscribeToLocale,
    getStoredLocaleSnapshot,
    getServerLocaleSnapshot,
  );

  return (
    <main className="min-h-screen bg-[#070914] text-white">
      <GatewayNavigation locale={locale} />
      <div className="gateway-content-offset mx-auto max-w-7xl px-3 py-6 sm:px-6 lg:px-8">
        <OpsaedenControlRoom locale={locale} />
      </div>
    </main>
  );
}
