'use client';

import React, { useSyncExternalStore } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import type { ReactNode } from 'react';
const AgentMarketplacePanel = dynamic(() => import('@/components/AgentMarketplacePanel'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const PiMicroEconomyPanel = dynamic(() => import('@/components/PiMicroEconomyPanel'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const RentalEconomyPanel = dynamic(() => import('@/components/RentalEconomyPanel'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const AgentContractStudioPortal = dynamic(() => import('@/components/AgentContractStudioPortal'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const CisaKevPanel = dynamic(() => import('@/components/CisaKevPanel'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const CyberDefensePlaybooks = dynamic(() => import('@/components/CyberDefensePlaybooks'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const LinkScannerPanel = dynamic(() => import('@/components/LinkScannerPanel'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const LiveNewsPanel = dynamic(() => import('@/components/LiveNewsPanel'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
import PortalFrame from '@/components/PortalFrame';
const PiMonthlySubscriptionPanel = dynamic(() => import('@/components/PiMonthlySubscriptionPanel'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const ServiceStatusPanel = dynamic(() => import('@/components/ServiceStatusPanel'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const PiProfileOverview = dynamic(() => import('@/components/PiProfileOverview'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const MarketIndicatorsPanel = dynamic(() => import('@/components/MarketIndicatorsPanel'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const DollarStressIndexPanel = dynamic(() => import('@/components/DollarStressIndexPanel'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const AccountSettingsPanel = dynamic(() => import('@/components/AccountSettingsPanel'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const ServicePricingCatalog = dynamic(() => import('@/components/ServicePricingCatalog'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
const SubscriptionQuotePanel = dynamic(() => import('@/components/SubscriptionQuotePanel'), { loading: () => <p role="status" className="p-5 text-sm text-slate-300">Loading…</p> });
import {
  getServerLocaleSnapshot,
  getStoredLocaleSnapshot,
  subscribeToLocale,
} from '@/lib/i18n';
import { PORTAL_PAGE_COPY } from '@/lib/portal-i18n';
import type { AppLocale } from '@/lib/types';

export default function PortalRoutePage() {
  const params = useParams<{ portal: string }>();
  const portalId = params.portal;
  const locale = useSyncExternalStore(
    subscribeToLocale,
    getStoredLocaleSnapshot,
    getServerLocaleSnapshot,
  );
  const ar = locale === 'ar';
  const portal = PORTAL_PAGE_COPY[portalId];

  let content: ReactNode = null;
  switch (portalId) {
    case 'global-news':
      content = <LiveNewsPanel locale={locale} />;
      break;
    case 'cyber-defense':
      content = <><CisaKevPanel locale={locale} /><CyberDefensePlaybooks locale={locale} /></>;
      break;
    case 'link-analyzer':
      content = <LinkScannerPanel locale={locale} />;
      break;
    case 'agent-marketplace':
      content = <><RentalEconomyPanel locale={locale} /><AgentMarketplacePanel locale={locale} /><PiMicroEconomyPanel locale={locale} /></>;
      break;
    case 'agent-contract-studio':
      content = <><AgentContractStudioPortal locale={locale} /><RentalEconomyPanel locale={locale} /></>;
      break;
    case 'subscription-quote-preview':
      content = <><PiMonthlySubscriptionPanel locale={locale} /><SubscriptionQuotePanel /></>;
      break;
    case 'service-status':
      content = <ServiceStatusPanel locale={locale} />;
      break;
    case 'market-analytics':
      content = <div className="space-y-5"><DollarStressIndexPanel locale={locale} /><MarketIndicatorsPanel locale={locale} /></div>;
      break;
    case 'pricing':
      content = <ServicePricingCatalog locale={locale} />;
      break;
    case 'profile':
      content = <div className="space-y-5"><PiProfileOverview locale={locale} /><AccountSettingsPanel embedded /></div>;
      break;
    default:
      content = (
        <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
          <h2 className="text-lg font-semibold text-white">
            {ar ? 'البوابة غير موجودة' : 'Portal not found'}
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            {ar ? 'اختر بوابة من شريط التنقل للمتابعة.' : 'Choose a portal from the navigation to continue.'}
          </p>
          <Link href="/" className="mt-4 inline-flex text-sm font-semibold text-cyan-200 underline underline-offset-4">
            {ar ? 'العودة إلى المرصد' : 'Return to the observatory'}
          </Link>
        </section>
      );
  }

  if (!portal) {
    return (
      <PortalFrame
        key={portalId}
        portalId={portalId}
        locale={locale}
        title={ar ? 'البوابة غير موجودة' : 'Portal not found'}
        description={ar ? 'المسار المطلوب غير معروف.' : 'The requested portal path is not recognized.'}
      >
        {content}
      </PortalFrame>
    );
  }

  const copy = portal[locale as AppLocale];

  return (
    <PortalFrame key={portalId} portalId={portalId} locale={locale} title={copy.title} description={copy.description}>
      {content}
    </PortalFrame>
  );
}
