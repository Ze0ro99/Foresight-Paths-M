'use client';

import { useSyncExternalStore } from 'react';
import GatewayNavigation from '@/components/GatewayNavigation';
import WalletCenter from '@/components/WalletCenter';
import {
  getServerLocaleSnapshot,
  getStoredLocaleSnapshot,
  subscribeToLocale,
} from '@/lib/i18n';

export default function WalletPage() {
  const locale = useSyncExternalStore(
    subscribeToLocale,
    getStoredLocaleSnapshot,
    getServerLocaleSnapshot,
  );

  return (
    <div className="min-h-screen bg-[#07070B] text-white">
      <GatewayNavigation locale={locale} />
      <div className="gateway-content-offset">
        <WalletCenter locale={locale} />
      </div>
    </div>
  );
}
