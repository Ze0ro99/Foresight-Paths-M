'use client';

import { useSyncExternalStore } from 'react';
import PortalFrame from '@/components/PortalFrame';
import CloudAgentView from '@/components/CloudAgentView';
import {
  getServerLocaleSnapshot,
  getStoredLocaleSnapshot,
  subscribeToLocale,
} from '@/lib/i18n';
import type { AppLocale } from '@/lib/types';

const PAGE_COPY: Partial<Record<AppLocale, { title: string; description: string }>> = {
  en: {
    title: 'Hermes / SoloHost',
    description:
      'Pair your local Hermes device, check its signed heartbeat, and use read-only Foresight MCP tools. Remote execution stays disabled.',
  },
  ar: {
    title: 'Hermes / SoloHost',
    description:
      'اقرن جهاز Hermes المحلي، وتحقق من نبضه الموقّع، واستخدم أدوات Foresight MCP للقراءة فقط. التنفيذ عن بُعد يبقى معطّلاً.',
  },
};

export default function HermesPortalPage() {
  const locale = useSyncExternalStore(
    subscribeToLocale,
    getStoredLocaleSnapshot,
    getServerLocaleSnapshot,
  );
  const copy = PAGE_COPY[locale] ?? PAGE_COPY.en!;
  return (
    <PortalFrame
      locale={locale}
      portalId="hermes-hosting"
      title={copy.title}
      description={copy.description}
    >
      {/* No map signals are loaded in this portal; omitting activeSignals
          keeps the header from falsely claiming zero signals on the map. */}
      <CloudAgentView locale={locale} />
    </PortalFrame>
  );
}
