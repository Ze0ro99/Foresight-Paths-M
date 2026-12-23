'use client';

import { useSyncExternalStore } from 'react';
import PortalFrame from '@/components/PortalFrame';
import CommunityPortal from '@/components/CommunityPortal';
import CommunityCompensationCampaign from '@/components/CommunityCompensationCampaign';
import LegacyPaidClaimNotice from '@/components/LegacyPaidClaimNotice';
import {
  getServerLocaleSnapshot,
  getStoredLocaleSnapshot,
  subscribeToLocale,
} from '@/lib/i18n';
import type { AppLocale } from '@/lib/types';

const PAGE_COPY: Partial<Record<AppLocale, { title: string; description: string }>> = {
  en: {
    title: 'Foresight Community',
    description: 'Pi-authenticated public rooms with moderated, source-aware discussions.',
  },
  ar: {
    title: 'مجتمع Foresight',
    description: 'غرف عامة مرتبطة بتسجيل Pi ونقاشات خاضعة للإشراف ومراعية للمصادر.',
  },
  fr: {
    title: 'Communauté Foresight',
    description: 'Salons publics authentifiés par Pi et discussions modérées et sourcées.',
  },
  id: {
    title: 'Komunitas Foresight',
    description: 'Ruang publik dengan autentikasi Pi dan diskusi termoderasi berbasis sumber.',
  },
  vi: {
    title: 'Cộng đồng Foresight',
    description: 'Phòng công khai xác thực bằng Pi với thảo luận có kiểm duyệt và nguồn.',
  },
};

export default function CommunityPage() {
  const locale = useSyncExternalStore(
    subscribeToLocale,
    getStoredLocaleSnapshot,
    getServerLocaleSnapshot,
  );
  const copy = PAGE_COPY[locale] ?? PAGE_COPY.en!;
  return (
    <PortalFrame
      locale={locale}
      portalId="community"
      title={copy.title}
      description={copy.description}
    >
      <LegacyPaidClaimNotice />
      <CommunityPortal locale={locale} />
      <CommunityCompensationCampaign locale={locale} />
    </PortalFrame>
  );
}
