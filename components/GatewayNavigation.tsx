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
  Activity,
  ChartColumn,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import { PORTAL_CHROME } from '@/lib/portal-i18n';

type Gateway = {
  id: string;
  href: string;
  icon: LucideIcon;
  label: Record<AppLocale, string>;
};

const GATEWAYS: Gateway[] = [
  {
    id: 'global-intelligence',
    href: '/',
    icon: Globe,
    label: { en: 'Intelligence observatory', ar: 'المرصد الاستخباراتي', fr: 'Observatoire stratégique', id: 'Observatorium intelijen', vi: 'Đài quan sát tình báo' },
  },
  {
    id: 'global-news',
    href: '/portals/global-news',
    icon: Newspaper,
    label: { en: 'Global news', ar: 'الأخبار العالمية', fr: 'Actualités mondiales', id: 'Berita global', vi: 'Tin tức toàn cầu' },
  },
  {
    id: 'cyber-defense',
    href: '/portals/cyber-defense',
    icon: Shield,
    label: { en: 'Cyber defense', ar: 'الدفاع السيبراني', fr: 'Défense cyber', id: 'Pertahanan siber', vi: 'Phòng thủ mạng' },
  },
  {
    id: 'link-analyzer',
    href: '/portals/link-analyzer',
    icon: ScanSearch,
    label: { en: 'App & link analyzer', ar: 'محلل التطبيقات والروابط', fr: 'Analyseur d’apps et liens', id: 'Analisis aplikasi & tautan', vi: 'Phân tích ứng dụng và liên kết' },
  },
  {
    id: 'agent-marketplace',
    href: '/portals/agent-marketplace',
    icon: Store,
    label: { en: 'Agent marketplace', ar: 'سوق الوكلاء', fr: 'Marché des agents', id: 'Marketplace agen', vi: 'Chợ tác nhân AI' },
  },
  {
    id: 'agent-contract-studio',
    href: '/portals/agent-contract-studio',
    icon: Calculator,
    label: { en: 'Agent & contract studio', ar: 'استوديو الوكلاء والعقود', fr: 'Studio agents et contrats', id: 'Studio agen & kontrak', vi: 'Studio tác nhân và hợp đồng' },
  },
  {
    id: 'subscription-quote-preview',
    href: '/portals/subscription-quote-preview',
    icon: Calculator,
    label: { en: 'Premium membership', ar: 'العضوية المميزة', fr: 'Adhésion Premium', id: 'Keanggotaan premium', vi: 'Thành viên cao cấp' },
  },
  {
    id: 'service-status',
    href: '/portals/service-status',
    icon: Activity,
    label: { en: 'Service status', ar: 'حالة الخدمات', fr: 'État des services', id: 'Status layanan', vi: 'Trạng thái dịch vụ' },
  },
  {
    id: 'observatory-analytics',
    href: '/#observatory-analytics',
    icon: ChartColumn,
    label: { en: 'Analytics & indicators', ar: 'التحليلات والمؤشرات', fr: 'Analyses et indicateurs', id: 'Analitik & indikator', vi: 'Phân tích và chỉ số' },
  },
];

export default function GatewayNavigation({ locale }: { locale: AppLocale }) {
  const pathname = usePathname();
  const chrome = PORTAL_CHROME[locale];

  return (
    <nav
      aria-label={chrome.navigationLabel}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="sticky top-14 z-20 border-b border-white/10 bg-[#090D17]/95 px-3 py-2 backdrop-blur-md"
    >
      <div className="mx-auto flex max-w-[1600px] gap-2 overflow-x-auto">
        {GATEWAYS.map(({ id, href, icon: Icon, label }) => {
          const active =
            href === '/'
              ? pathname === '/'
              : href.startsWith('/#')
                ? false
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
              <span>{label[locale]}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
