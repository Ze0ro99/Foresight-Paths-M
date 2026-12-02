'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Globe,
  Newspaper,
  Shield,
  ScanSearch,
  Store,
  Calculator,
} from 'lucide-react';
import type { AppLocale } from '@/lib/types';

const GATEWAYS = [
  {
    id: 'global-intelligence',
    href: '/',
    icon: Globe,
    label: ['المرصد الاستخباراتي', 'Intelligence observatory'],
  },
  {
    id: 'global-news',
    href: '/portals/global-news',
    icon: Newspaper,
    label: ['الأخبار العالمية', 'Global news'],
  },
  {
    id: 'cyber-defense',
    href: '/portals/cyber-defense',
    icon: Shield,
    label: ['الدفاع السيبراني', 'Cyber defense'],
  },
  {
    id: 'link-analyzer',
    href: '/portals/link-analyzer',
    icon: ScanSearch,
    label: ['محلل التطبيقات والروابط', 'App & link analyzer'],
  },
  {
    id: 'agent-marketplace',
    href: '/portals/agent-marketplace',
    icon: Store,
    label: ['سوق الوكلاء', 'Agent marketplace'],
  },
  {
    id: 'agent-contract-studio',
    href: '/portals/agent-contract-studio',
    icon: Calculator,
    label: ['استوديو الوكلاء والعقود', 'Agent & contract studio'],
  },
  {
    id: 'subscription-quote-preview',
    href: '/portals/subscription-quote-preview',
    icon: Calculator,
    label: ['معاينة الاشتراك', 'Subscription quote preview'],
  },
] as const;

export default function GatewayNavigation({ locale }: { locale: AppLocale }) {
  const ar = locale === 'ar';
  const pathname = usePathname();

  return (
    <nav
      aria-label={ar ? 'التنقل بين بوابات المنصة' : 'Platform portal navigation'}
      dir={ar ? 'rtl' : 'ltr'}
      className="sticky top-14 z-20 border-b border-white/10 bg-[#090D17]/95 px-3 py-2 backdrop-blur-md"
    >
      <div className="mx-auto flex max-w-[1600px] gap-2 overflow-x-auto">
        {GATEWAYS.map(({ id, href, icon: Icon, label }) => {
          const active =
            href === '/'
              ? pathname === '/'
              : pathname === href || pathname.startsWith(href + '/');

          return (
            <Link
              key={id}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={
                active
                  ? 'inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg border border-cyan-300/50 bg-cyan-300/15 px-3 py-2 text-[11px] font-semibold text-white transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300'
                  : 'inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg border border-white/10 bg-white/[0.035] px-3 py-2 text-[11px] font-semibold text-slate-200 transition hover:border-cyan-300/40 hover:bg-cyan-300/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300'
              }
            >
              <Icon className="h-3.5 w-3.5 shrink-0 text-cyan-200" aria-hidden="true" />
              <span>{label[ar ? 0 : 1]}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
