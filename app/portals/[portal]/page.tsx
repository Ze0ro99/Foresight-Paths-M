'use client';

import React, { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import AgentMarketplacePanel from '@/components/AgentMarketplacePanel';
import AgentContractStudioPortal from '@/components/AgentContractStudioPortal';
import CisaKevPanel from '@/components/CisaKevPanel';
import LinkScannerPanel from '@/components/LinkScannerPanel';
import LiveNewsPanel from '@/components/LiveNewsPanel';
import PortalFrame from '@/components/PortalFrame';
import SubscriptionQuotePanel from '@/components/SubscriptionQuotePanel';\nimport PiMonthlySubscriptionPanel from '@/components/PiMonthlySubscriptionPanel';
import {
  getServerLocaleSnapshot,
  getStoredLocaleSnapshot,
  subscribeToLocale,
} from '@/lib/i18n';
import type { AppLocale } from '@/lib/types';

const PORTALS: Record<
  string,
  {
    title: [string, string];
    description: [string, string];
  }
> = {
  'global-news': {
    title: ['الأخبار العالمية', 'Global news'],
    description: [
      'موجز أخبار مستقل يعرض المصادر والتوقيت وحالة التحديث، مع فصل الخبر المنشور عن وقت رصده داخل المنصة.',
      'An independent news feed with source, publication timing, observation time, and refresh status kept distinct.',
    ],
  },
  'cyber-defense': {
    title: ['بوابة الدفاع السيبراني', 'Cyber defense portal'],
    description: [
      'متابعة الثغرات المستغلة المعروفة وإجراءات المعالجة من موجز CISA KEV، في مساحة منفصلة عن الأخبار والتحليل الجغرافي.',
      'Track known exploited vulnerabilities and remediation guidance from the CISA KEV feed, separately from news and geospatial analysis.',
    ],
  },
  'link-analyzer': {
    title: ['محلل التطبيقات والروابط', 'App and link analyzer'],
    description: [
      'افحص رابط تطبيق عام، وراجع ترويسات الأمان وإشارات توافق Pi، ثم حوّل النتائج إلى أولويات تحسين ومخطط تكامل للمطوّر.',
      'Inspect a public app URL, review security headers and Pi integration signals, then turn findings into prioritized developer improvements.',
    ],
  },
  'agent-marketplace': {
    title: ['سوق الوكلاء', 'Agent marketplace'],
    description: [
      'أنشئ وكلاء قراءة وتحليل، وراجع القوالب والعروض وطلبات المعاينة. عمليات التنفيذ والتسوية المالية ليست مفعلة في هذا الإصدار.',
      'Create read-only research agents and review templates, listings, and preview requests. Execution and financial settlement remain disabled in this release.',
    ],
  },
  'agent-contract-studio': {
    title: ['استوديو الوكلاء والعقود', 'Agent and contract studio'],
    description: [
      'ابنِ سيناريوهات المخاطر ومسوّدات MCP وSoroban وHermes وSoloHost، واختبر الفرضيات محليًا دون نشر عقد أو توقيع أو تحويل.',
      'Build risk scenarios and MCP, Soroban, Hermes, and SoloHost drafts. Explore hypotheses locally without contract deployment, signing, or transfers.',
    ],
  },
  'subscription-quote-preview': {
    title: ['معاينة رسوم الاشتراك', 'Subscription quote preview'],
    description: [
      'احسب تقديرًا توضيحيًا بالدفع بـ Pi فقط. هذه البوابة لا تنشئ اشتراكًا أو موافقة محفظة أو استحقاقًا ولا تنفذ أي خصم.',
      'Purchase a 30-day Foresight Paths pass for 0.0001 Pi, with server-verified activation and manual renewal once Mainnet wallet approvals are complete.',
    ],
  },
};

export default function PortalRoutePage() {
  const params = useParams<{ portal: string }>();
  const portalId = params.portal;
  const locale = useSyncExternalStore(
    subscribeToLocale,
    getStoredLocaleSnapshot,
    getServerLocaleSnapshot,
  );
  const ar = locale === 'ar';
  const portal = PORTALS[portalId];

  let content: ReactNode = null;
  switch (portalId) {
    case 'global-news':
      content = <LiveNewsPanel locale={locale} />;
      break;
    case 'cyber-defense':
      content = <CisaKevPanel locale={locale} />;
      break;
    case 'link-analyzer':
      content = <LinkScannerPanel locale={locale as AppLocale} />;
      break;
    case 'agent-marketplace':
      content = <AgentMarketplacePanel locale={locale as AppLocale} />;
      break;
    case 'agent-contract-studio':
      content = <AgentContractStudioPortal locale={locale as AppLocale} />;
      break;
    case 'subscription-quote-preview':
      content = (\n        <>\n          <PiMonthlySubscriptionPanel locale={locale} />\n          <SubscriptionQuotePanel />\n        </>\n      );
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
        locale={locale}
        title={ar ? 'البوابة غير موجودة' : 'Portal not found'}
        description={ar ? 'المسار المطلوب غير معروف.' : 'The requested portal path is not recognized.'}
      >
        {content}
      </PortalFrame>
    );
  }

  return (
    <PortalFrame
      locale={locale}
      title={portal.title[ar ? 0 : 1]}
      description={portal.description[ar ? 0 : 1]}
    >
      {content}
    </PortalFrame>
  );
}
