'use client';

import { isRtlLocale } from '@/lib/i18n';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  AppWindow,
  BarChart3,
  Bot,
  Brain,
  ChevronDown,
  Coins,
  FileCode2,
  Gift,
  Globe2,
  Layers3,
  MessageCircle,
  Newspaper,
  PanelTop,
  ScanSearch,
  ShieldCheck,
  Wallet,
  UserRound,
  Settings,
  Workflow,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import { PORTAL_CHROME } from '@/lib/portal-i18n';

type Gateway = {
  id: string;
  href: string;
  icon: LucideIcon;
  label: Record<string, string>;
};

type GatewayGroup = {
  id: string;
  icon: LucideIcon;
  label: Record<string, string>;
  items: Gateway[];
};

const GROUPS: GatewayGroup[] = [
  {
    id: 'overview',
    icon: Globe2,
    label: { en: 'Overview', ar: 'نظرة عامة', fr: 'Vue d’ensemble', id: 'Ikhtisar', vi: 'Tổng quan' },
    items: [
      { id: 'global-intelligence', href: '/', icon: Globe2, label: { en: 'Intelligence observatory', ar: 'المرصد الاستخباراتي', fr: 'Observatoire stratégique', id: 'Observatorium intelijen', vi: 'Đài quan sát tình báo' } },
      { id: 'global-news', href: '/#global-news', icon: Newspaper, label: { en: 'Global news', ar: 'الأخبار العالمية', fr: 'Actualités mondiales', id: 'Berita global', vi: 'Tin tức toàn cầu' } },
      { id: 'observatory-analytics', href: '/#observatory-analytics', icon: BarChart3, label: { en: 'Analytics & indicators', ar: 'التحليلات والمؤشرات', fr: 'Analyses et indicateurs', id: 'Analitik & indikator', vi: 'Phân tích và chỉ số' } },
    ],
  },
  {
    id: 'security',
    icon: ShieldCheck,
    label: { en: 'Security', ar: 'الأمن', fr: 'Sécurité', id: 'Keamanan', vi: 'Bảo mật' },
    items: [
      { id: 'link-analyzer', href: '/#link-analyzer', icon: ScanSearch, label: { en: 'Link Sentinel', ar: 'حارس الروابط', fr: 'Link Sentinel', id: 'Link Sentinel', vi: 'Link Sentinel' } },
      { id: 'cyber-defense', href: '/portals/cyber-defense', icon: ShieldCheck, label: { en: 'Cyber defense', ar: 'الدفاع السيبراني', fr: 'Défense cyber', id: 'Pertahanan siber', vi: 'Phòng thủ mạng' } },
    ],
  },
  {
    id: 'operations',
    icon: Workflow,
    label: { en: 'Operations', ar: 'التشغيل', fr: 'Opérations', id: 'Operasi', vi: 'Vận hành' },
    items: [
      { id: 'command-center', href: '/portals/command-center', icon: Workflow, label: { en: 'Command center', ar: 'مركز القيادة', fr: 'Centre de commandement', id: 'Pusat komando', vi: 'Trung tâm chỉ huy' } },
      { id: 'obsidian-brain', href: '/obsidian-canvas', icon: Brain, label: { en: 'Obsidian Brain', ar: 'عقل Obsidian', fr: 'Cerveau Obsidian', id: 'Otak Obsidian', vi: 'Bộ não Obsidian' } },
      { id: 'pi-mainnet-observatory', href: '/portals/pi-mainnet-observatory', icon: Activity, label: { en: 'Pi network observatory', ar: 'مرصد شبكة Pi', fr: 'Observatoire du réseau Pi', id: 'Observatorium jaringan Pi', vi: 'Đài quan sát mạng Pi' } },
      { id: 'service-status', href: '/portals/service-status', icon: PanelTop, label: { en: 'Service center', ar: 'مركز الخدمات', fr: 'Centre de services', id: 'Pusat layanan', vi: 'Trung tâm dịch vụ' } },
      { id: 'portal-network', href: '/portals', icon: AppWindow, label: { en: 'Portal directory', ar: 'دليل البوابات', fr: 'Répertoire des portails', id: 'Direktori portal', vi: 'Danh mục cổng' } },
    ],
  },
  {
    id: 'community',
    icon: MessageCircle,
    label: { en: 'Community', ar: 'المجتمع', fr: 'Communauté', id: 'Komunitas', vi: 'Cộng đồng' },
    items: [
      { id: 'community-hub', href: '/portals/community', icon: MessageCircle, label: { en: 'Foresight Community', ar: 'مجتمع Foresight', fr: 'Communauté Foresight', id: 'Komunitas Foresight', vi: 'Cộng đồng Foresight' } },
    ],
  },
  {
    id: 'economy',
    icon: Coins,
    label: { en: 'Economy', ar: 'الاقتصاد', fr: 'Économie', id: 'Ekonomi', vi: 'Kinh tế' },
    items: [
      { id: 'agent-marketplace', href: '/portals/agent-marketplace', icon: Bot, label: { en: 'Agent marketplace', ar: 'سوق الوكلاء', fr: 'Marché des agents', id: 'Marketplace agen', vi: 'Chợ tác nhân' } },
      { id: 'agent-contract-studio', href: '/portals/agent-contract-studio', icon: FileCode2, label: { en: 'Agent & contract studio', ar: 'استوديو الوكلاء والعقود', fr: 'Studio agents et contrats', id: 'Studio agen & kontrak', vi: 'Studio tác nhân và hợp đồng' } },
      { id: 'wallet', href: '/portals/wallet', icon: Wallet, label: { en: 'Foresight wallet', ar: 'محفظة Foresight', fr: 'Portefeuille Foresight', id: 'Dompet Foresight', vi: 'Ví Foresight' } },
      { id: 'referral-rewards', href: '/portals/referral-rewards', icon: Gift, label: { en: 'Referral rewards', ar: 'مكافآت الإحالة', fr: 'Récompenses de parrainage', id: 'Hadiah referal', vi: 'Thưởng giới thiệu' } },
    ],
  },
  {
    id: 'account',
    icon: UserRound,
    label: { en: 'Account', ar: 'الحساب', fr: 'Compte', id: 'Akun', vi: 'Tài khoản' },
    items: [
      { id: 'profile', href: '/portals/profile', icon: UserRound, label: { en: 'Pi profile', ar: 'الملف الشخصي', fr: 'Profil Pi', id: 'Profil Pi', vi: 'Hồ sơ Pi' } },
      { id: 'settings', href: '/portals/settings', icon: Settings, label: { en: 'Account settings', ar: 'إعدادات الحساب', fr: 'Paramètres du compte', id: 'Pengaturan akun', vi: 'Cài đặt tài khoản' } },
    ],
  },
];

function resolveLabel(labels: Record<string, string>, locale: AppLocale) {
  return labels[locale] ?? labels.en ?? '';
}

function resolveActive(pathname: string, href: string, activeHash: string) {
  if (href === '/') return pathname === '/' && activeHash === 'global-intelligence';
  if (href.startsWith('/#')) return pathname === '/' && activeHash === href.slice(2);
  return pathname === href || pathname.startsWith(href + '/');
}

export default function GatewayNavigation({ locale }: { locale: AppLocale }) {
  const pathname = usePathname();
  const [activeHash, setActiveHash] = useState('global-intelligence');
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const navigationRef = useRef<HTMLElement | null>(null);
  const chrome = PORTAL_CHROME[locale];

  useEffect(() => {
    if (!openGroup) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !navigationRef.current?.contains(event.target)) {
        setOpenGroup(null);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenGroup(null);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [openGroup]);

  useEffect(() => {
    if (pathname !== '/') return;
    const ids = ['global-intelligence', 'global-news', 'observatory-analytics', 'link-analyzer', 'service-health'];
    const updateActiveSection = () => {
      const visible = ids
        .map((id) => document.getElementById(id))
        .filter((element): element is HTMLElement => Boolean(element))
        .map((element) => ({ id: element.id, top: element.getBoundingClientRect().top }))
        .filter((item) => item.top <= 190)
        .sort((a, b) => b.top - a.top);
      setActiveHash(visible[0]?.id ?? 'global-intelligence');
    };
    const onHashChange = () => {
      const hash = window.location.hash.replace(/^#/, '');
      if (ids.includes(hash)) setActiveHash(hash);
      updateActiveSection();
    };
    window.addEventListener('scroll', updateActiveSection, { passive: true });
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('popstate', onHashChange);
    const initialFrame = window.requestAnimationFrame(updateActiveSection);
    return () => {
      window.cancelAnimationFrame(initialFrame);
      window.removeEventListener('scroll', updateActiveSection);
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('popstate', onHashChange);
    };
  }, [pathname]);

  const activeGroup = GROUPS.find((group) =>
    group.items.some((item) => resolveActive(pathname, item.href, activeHash))
  )?.id;

  return (
    <nav
      ref={navigationRef}
      aria-label={chrome.navigationLabel}
      dir={isRtlLocale(locale) ? 'rtl' : 'ltr'}
      className="sticky top-14 z-20 border-b border-white/10 bg-[#090D17]/95 px-3 py-2 backdrop-blur-md"
    >
      <div className="relative mx-auto flex max-w-[1600px] flex-wrap items-center gap-2">
        {GROUPS.map((group) => {
          const Icon = group.icon;
          const active = activeGroup === group.id;
          const expanded = openGroup === group.id;
          return (
            <div key={group.id} className="relative">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={'gateway-group-' + group.id}
                onClick={() => setOpenGroup((current) => current === group.id ? null : group.id)}
                className={active
                  ? 'inline-flex min-h-10 items-center gap-2 rounded-xl border border-cyan-300/45 bg-cyan-300/10 px-3 text-xs font-semibold text-white outline-none transition hover:bg-cyan-300/15 focus-visible:ring-2 focus-visible:ring-cyan-200'
                  : 'inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.025] px-3 text-xs font-semibold text-slate-200 outline-none transition hover:border-cyan-300/35 hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-cyan-200'}
              >
                <Icon className="h-4 w-4 text-cyan-200" aria-hidden="true" />
                <span>{resolveLabel(group.label, locale)}</span>
                <ChevronDown className={'h-3.5 w-3.5 transition-transform ' + (expanded ? 'rotate-180' : '')} aria-hidden="true" />
              </button>
              {expanded && (
                <div
                  id={'gateway-group-' + group.id}
                  className="absolute start-0 top-[calc(100%+8px)] z-50 min-w-[230px] max-w-[min(88vw,320px)] rounded-2xl border border-white/10 bg-[#0D1220]/[0.98] p-2 shadow-2xl shadow-black/50 backdrop-blur-xl"
                >
                  <div className="px-2 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
                    {resolveLabel(group.label, locale)}
                  </div>
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const ItemIcon = item.icon;
                      const itemActive = resolveActive(pathname, item.href, activeHash);
                      return (
                        <Link
                          key={item.id}
                          href={item.href}
                          aria-current={itemActive ? 'page' : undefined}
                          onClick={() => setOpenGroup(null)}
                          className={itemActive
                            ? 'flex min-h-10 items-center gap-2.5 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-3 text-xs font-semibold text-white'
                            : 'flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-xs font-medium text-slate-300 transition hover:bg-white/[0.06] hover:text-white'}
                        >
                          <ItemIcon className="h-4 w-4 shrink-0 text-cyan-200" aria-hidden="true" />
                          <span className="min-w-0 flex-1">{resolveLabel(item.label, locale)}</span>
                          {itemActive && <span className="h-1.5 w-1.5 rounded-full bg-cyan-200" aria-hidden="true" />}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </nav>
  );
}
