'use client';

import { useSyncExternalStore } from 'react';
import PortalFrame from '@/components/PortalFrame';
import AccountSettingsPanel, { ACCOUNT_SETTINGS_COPY } from '@/components/AccountSettingsPanel';
import AlertCenterPanel from '@/components/AlertCenterPanel';
import {
  getServerLocaleSnapshot,
  getStoredLocaleSnapshot,
  subscribeToLocale,
} from '@/lib/i18n';

export default function AccountSettingsPage() {
  const locale = useSyncExternalStore(
    subscribeToLocale,
    getStoredLocaleSnapshot,
    getServerLocaleSnapshot,
  );
  const copy = ACCOUNT_SETTINGS_COPY[locale];

  return (
    <PortalFrame
      locale={locale}
      portalId="settings"
      title={copy.title}
      description={copy.subtitle}
    >
      <AccountSettingsPanel />
      <AlertCenterPanel />
    </PortalFrame>
  );
}
