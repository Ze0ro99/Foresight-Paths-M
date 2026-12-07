'use client';

import { useSyncExternalStore } from 'react';
import CommandCenterCanvas from '@/components/observatory/CommandCenterCanvas';
import PiMainnetActivityPanel from '@/components/observatory/PiMainnetActivityPanel';
import GatewayNavigation from '@/components/GatewayNavigation';
import {
  getServerLocaleSnapshot,
  getStoredLocaleSnapshot,
  subscribeToLocale,
} from '@/lib/i18n';

export default function CommandCenterPage() {
  const locale = useSyncExternalStore(
    subscribeToLocale,
    getStoredLocaleSnapshot,
    getServerLocaleSnapshot,
  );

  return (
    <main className="min-h-screen bg-[#07070B] text-white">
      <GatewayNavigation locale={locale} />
      <CommandCenterCanvas locale={locale} fullPage />
      <PiMainnetActivityPanel locale={locale} />
    </main>
  );
}
