'use client';

import { useSyncExternalStore } from 'react';
import GatewayNavigation from '@/components/GatewayNavigation';
import LocalDataLab from '@/components/LocalDataLab';
import LocalSnapshotArchive from '@/components/LocalSnapshotArchive';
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
      <div className="gateway-content-offset">
        <LocalDataLab locale={locale} />
        <div className="mx-auto w-full max-w-7xl px-4 pb-12 md:px-8">
          <LocalSnapshotArchive locale={locale} />
        </div>
      </div>
    </div>
  );
}
