'use client';

import { useSyncExternalStore } from 'react';
import GatewayNavigation from '@/components/GatewayNavigation';
import LocalDataLab from '@/components/LocalDataLab';
import {
  getServerLocaleSnapshot,
  getStoredLocaleSnapshot,
  subscribeToLocale,
} from '@/lib/i18n';

export default function LocalDataLabPage() {
  const locale = useSyncExternalStore(
    subscribeToLocale,
    getStoredLocaleSnapshot,
    getServerLocaleSnapshot,
  );

  return (
    <div className="min-h-screen bg-[#07070B] text-white">
      <GatewayNavigation locale={locale} />
      <LocalDataLab locale={locale} />
    </div>
  );
}
