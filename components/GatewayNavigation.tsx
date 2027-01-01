'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  AppWindow,
  BarChart3,
  Bot,
  Brain,
  ChartNoAxesCombined,
  ChevronDown,
  Coins,
  Database,
  FileCode2,
  Gift,
  Globe2,
  Layers3,
  Menu,
  MessageCircle,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  ScanSearch,
  ShieldCheck,
  Store,
  Wallet,
  UserRound,
  Workflow,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import { isRtlLocale } from '@/lib/i18n';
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
    label: { en: 'Observatory', ar: 'المرصد', fr: 'Observatoire', id: 'Observatorium', vi: 'Đài quan sát' },
    items: [
      { id: 'global-intelligence', href: '/', icon: Globe2, label: { en: 'Intelligence observatory', ar: 'المرصد الاستخباراتي', fr: 'Observatoire stratégique', id: 'Observatorium intelijen', vi: 'Đài quan sát tình báo' } },
      { id: 'global-news', href: '/#global-news', icon: Newspaper, label: { en: 'Global news', ar: 'الأخبار العالمية', fr: 'Actualités mondiales', id: 'Berita global', vi: 'Tin tức toàn cầu' } },
      { id: 'observatory-analytics', href: '/#observatory-analytics', icon: BarChart3, label: { en: 'Observatory analytics', ar: 'تحليلات المرصد', fr: 'Analyses de l’observatoire', id: 'Analitik observatorium', vi: 'Phân tích đài quan sát' } },
      { id: 'command-center', href: '/portals/command-center', icon: Workflow, label: { en: 'Command center', ar: 'مركز القيادة', fr: 'Centre de commandement', id: 'Pusat komando', vi: 'Trung tâm chỉ huy' } },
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
      { id: 'obsidian-brain', href: '/obsidian-canvas', icon: Brain, label: { en: 'Obsidian Brain', ar: 'عقل Obsidian', fr: 'Cerveau Obsidian', id: 'Otak Obsidian', vi: 'Bộ não Obsidian' } },
      { id: 'local-data-lab', href: '/portals/local-data-lab', icon: Database, label: { en: 'Local Data Lab', ar: 'مختبر البيانات المحلي', fr: 'Laboratoire de données local', id: 'Lab Data Lokal', vi: 'Phòng dữ liệu cục bộ' } },
      { id: 'pi-mainnet-observatory', href: '/portals/pi-mainnet-observatory', icon: Activity, label: { en: 'Pi Mainnet observatory', ar: 'مرصد Pi Mainnet', fr: 'Observatoire Pi Mainnet', id: 'Observatorium Pi Mainnet', vi: 'Đài quan sát Pi Mainnet' } },
      { id: 'service-status', href: '/portals/service-status', icon: AppWindow, label: { en: 'Service center', ar: 'مركز الخدمات', fr: 'Centre de services', id: 'Pusat layanan', vi: 'Trung tâm dịch vụ' } },
      { id: 'portal-network', href: '/portals', icon: Layers3, label: { en: 'Portal directory', ar: 'دليل البوابات', fr: 'Répertoire des portails', id: 'Direktori portal', vi: 'Danh mục cổng' } },
    ],
  },
  {
    id: 'community',
    icon: MessageCircle,
    label: { en: 'Community', ar: 'المجتمع', fr: 'Communauté', id: 'Komunitas', vi: 'Cộng đồng' },
    items: [
      { id: 'community-hub', href: '/portals/community', icon: MessageCircle, label: { en: 'Foresight Community (Preview)', ar: 'مجتمع Foresight (معاينة/قريباً)', fr: 'Communauté Foresight (Aperçu)', id: 'Komunitas Foresight (Pratinjau)', vi: 'Cộng đồng Foresight (Xem trước)' } },
    ],
  },
  {
    id: 'agents',
    icon: Bot,
    label: { en: 'AI agents', ar: 'الوكلاء الذكيون', fr: 'Agents IA', id: 'Agen AI', vi: 'Tác nhân AI' },
    items: [
      { id: 'agent-marketplace', href: '/portals/agent-marketplace', icon: Store, label: { en: 'Agent marketplace', ar: 'سوق الوكلاء', fr: 'Marché des agents', id: 'Marketplace agen', vi: 'Chợ tác nhân' } },
      { id: 'agent-contract-studio', href: '/portals/agent-contract-studio', icon: FileCode2, label: { en: 'Agent & contract studio', ar: 'استوديو الوكلاء والعقود', fr: 'Studio agents et contrats', id: 'Studio agen & kontrak', vi: 'Studio tác nhân và hợp đồng' } },
    ],
  },
  {
    id: 'markets',
    icon: ChartNoAxesCombined,
    label: { en: 'Markets & analytics', ar: 'الأسواق والتحليلات', fr: 'Marchés et analyses', id: 'Pasar & analitik', vi: 'Thị trường và phân tích' },
    items: [
      { id: 'market-analytics', href: '/portals/market-analytics', icon: ChartNoAxesCombined, label: { en: 'Markets & analytics', ar: 'الأسواق والتحليلات', fr: 'Marchés et analyses', id: 'Pasar & analitik', vi: 'Thị trường và phân tích' } },
      { id: 'pricing-catalog', href: '/portals/pricing', icon: Coins, label: { en: 'Service pricing', ar: 'تسعير الخدمات', fr: 'Tarification des services', id: 'Harga layanan', vi: 'Định giá dịch vụ' } },
    ],
  },
  {
    id: 'economy',
    icon: Coins,
    label: { en: 'Pi economy', ar: 'اقتصاد Pi', fr: 'Économie Pi', id: 'Ekonomi Pi', vi: 'Kinh tế Pi' },
    items: [
      { id: 'wallet', href: '/portals/wallet', icon: Wallet, label: { en: 'Foresight wallet', ar: 'محفظة Foresight', fr: 'Portefeuille Foresight', id: 'Dompet Foresight', vi: 'Ví Foresight' } },
      { id: 'referral-rewards', href: '/portals/referral-rewards', icon: Gift, label: { en: 'Referral rewards', ar: 'مكافآت الإحالة', fr: 'Récompenses de parrainage', id: 'Hadiah referal', vi: 'Thưởng giới thiệu' } },
    ],
  },
  {
    id: 'account',
    icon: UserRound,
    label: { en: 'Account', ar: 'الحساب', fr: 'Compte', id: 'Akun', vi: 'Tài khoản' },
    items: [
      { id: 'profile', href: '/portals/profile', icon: UserRound, label: { en: 'Profile & settings', ar: 'الملف والإعدادات', fr: 'Profil et paramètres', id: 'Profil & pengaturan', vi: 'Hồ sơ và cài đặt' } },
    ],
  },
];

const COLLAPSE_KEY = 'foresight-paths.navigation.collapsed.v1';

function subscribeToCollapsed(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener('foresight-paths:navigation-preference', onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener('foresight-paths:navigation-preference', onChange);
  };
}

function getCollapsedSnapshot() {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === 'true';
  } catch {
    return false;
  }
}

function getCollapsedServerSnapshot() {
  return false;
}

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
  const rtl = isRtlLocale(locale);
  const chrome = PORTAL_CHROME[locale];
  const collapsed = useSyncExternalStore(
    subscribeToCollapsed,
    getCollapsedSnapshot,
    getCollapsedServerSnapshot,
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [flyoutGroup, setFlyoutGroup] = useState<string | null>(null);
  const [activeHash, setActiveHash] = useState('global-intelligence');
  const [expandedGroups, setExpandedGroups] = useState<string[]>(['overview']);
  const [navQuery, setNavQuery] = useState('');
  const searchRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchRef = useRef<HTMLInputElement | null>(null);
  const navigationRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    document.documentElement.style.setProperty('--gateway-nav-offset', collapsed ? '76px' : '264px');
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen && !flyoutGroup) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        setFlyoutGroup(null);
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen, flyoutGroup]);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (event.key === '/' && !typing) {
        event.preventDefault();
        if (window.innerWidth < 1024) {
          setMobileOpen(true);
          window.setTimeout(() => mobileSearchRef.current?.focus(), 60);
        } else if (!collapsed) {
          searchRef.current?.focus();
        }
      }
    };
    document.addEventListener('keydown', onShortcut);
    return () => document.removeEventListener('keydown', onShortcut);
  }, [collapsed]);

  useEffect(() => {
    if (!flyoutGroup) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !navigationRef.current?.contains(event.target)) {
        setFlyoutGroup(null);
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [flyoutGroup]);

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

  const toggleCollapsed = () => {
    try {
      window.localStorage.setItem(COLLAPSE_KEY, collapsed ? 'false' : 'true');
    } catch {
      // The live preference still changes through the same-window event below.
    }
    window.dispatchEvent(new Event('foresight-paths:navigation-preference'));
  };

  const toggleExpandedGroup = (groupId: string) => {
    setExpandedGroups((current) =>
      current.includes(groupId)
        ? current.filter((item) => item !== groupId)
        : [...current, groupId],
    );
  };

  const normalizedQuery = navQuery.trim().toLowerCase();
  const visibleGroups = normalizedQuery
    ? GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        Object.values(item.label).some((label) => label.toLowerCase().includes(normalizedQuery))
        || Object.values(group.label).some((label) => label.toLowerCase().includes(normalizedQuery))),
    })).filter((group) => group.items.length > 0)
    : GROUPS;

  const renderSearch = (mobile = false) => (
    <div className="px-1 pb-3">
      <label className="sr-only" htmlFor={mobile ? 'gateway-nav-search-mobile' : 'gateway-nav-search'}>
        {locale === 'ar' ? 'ابحث في البوابات' : 'Search portals'}
      </label>
      <input
        id={mobile ? 'gateway-nav-search-mobile' : 'gateway-nav-search'}
        ref={mobile ? mobileSearchRef : searchRef}
        type="search"
        value={navQuery}
        onChange={(event) => setNavQuery(event.target.value)}
        placeholder={locale === 'ar' ? 'ابحث في البوابات… ( / )' : 'Search portals… ( / )'}
        className="min-h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-300/50 focus:outline-none"
      />
      {normalizedQuery && visibleGroups.length === 0 && (
        <p role="status" className="mt-2 px-1 text-xs leading-5 text-slate-400">
          {locale === 'ar' ? 'لا بوابة تطابق بحثك. جرّب كلمة أقصر أو امسح البحث لعرض الكل.' : 'No portal matches your search. Try a shorter word or clear the search to see all.'}
        </p>
      )}
      <p className="mt-1.5 px-1 text-[10px] text-slate-600">
        {locale === 'ar' ? 'اختصارات: / للبحث · Esc للإغلاق' : 'Shortcuts: / to search · Esc to close'}
      </p>
    </div>
  );

  const renderItem = (item: Gateway, mobile = false, forceLabel = false) => {
    const Icon = item.icon;
    const active = resolveActive(pathname, item.href, activeHash);
    return (
      <Link
        key={item.id}
        href={item.href}
        aria-current={active ? 'page' : undefined}
        title={resolveLabel(item.label, locale)}
        onClick={() => {
          setMobileOpen(false);
          setFlyoutGroup(null);
          setNavQuery('');
        }}
        className={active
          ? 'group flex min-h-11 items-center gap-3 rounded-xl border border-cyan-300/25 bg-cyan-300/10 px-3 text-xs font-semibold text-white'
          : 'group flex min-h-11 items-center gap-3 rounded-xl border border-transparent px-3 text-xs font-medium text-slate-300 transition hover:border-white/10 hover:bg-white/[0.05] hover:text-white'}
      >
        <Icon className="h-4 w-4 shrink-0 text-cyan-200" aria-hidden="true" />
        <span className={mobile || !collapsed || forceLabel ? 'min-w-0 flex-1 truncate' : 'sr-only'}>
          {resolveLabel(item.label, locale)}
        </span>
        {active && <span className="ms-auto h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-200" aria-hidden="true" />}
      </Link>
    );
  };

  const renderGroups = (mobile = false) => visibleGroups.map((group) => {
    const Icon = group.icon;
    const active = activeGroup === group.id;
    const expanded = normalizedQuery ? true : mobile ? expandedGroups.includes(group.id) : !collapsed;
    return (
      <section key={group.id} className="mb-2">
        <button
          type="button"
          aria-expanded={expanded}
          title={resolveLabel(group.label, locale)}
          onClick={() => {
            if (!mobile && collapsed) {
              setFlyoutGroup((current) => current === group.id ? null : group.id);
              return;
            }
            if (mobile || collapsed) toggleExpandedGroup(group.id);
          }}
          className={active
            ? 'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-xs font-bold text-cyan-100'
            : 'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-xs font-semibold text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'}
        >
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className={mobile || !collapsed ? 'min-w-0 flex-1 text-start' : 'sr-only'}>
            {resolveLabel(group.label, locale)}
          </span>
          {(mobile || !collapsed) && <ChevronDown className={'h-3.5 w-3.5 shrink-0 transition-transform ' + (expanded ? 'rotate-180' : '')} aria-hidden="true" />}
        </button>
        {expanded && (!collapsed || mobile) && (
          <div className="mt-1 space-y-1 ps-2">
            {group.items.map((item) => renderItem(item, mobile))}
          </div>
        )}
      </section>
    );
  });

  return (
    <>
      <aside
        ref={navigationRef}
        aria-label={chrome.navigationLabel}
        dir={rtl ? 'rtl' : 'ltr'}
        className={'gateway-sidebar fixed start-0 top-14 z-40 hidden h-[calc(100dvh-3.5rem)] border-e border-white/10 bg-[#090D17]/95 backdrop-blur-xl transition-[width] duration-200 lg:block ' + (collapsed ? 'w-[76px]' : 'w-[264px]')}
      >
        <div className="flex h-14 items-center justify-between gap-2 border-b border-white/10 px-3">
          {!collapsed && <span className="truncate text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-200/75">FORESIGHT PATHS</span>}
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? (locale === 'ar' ? 'توسيع التنقل' : 'Expand navigation') : (locale === 'ar' ? 'طي التنقل' : 'Collapse navigation')}
            title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
            className="ms-auto grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/10 text-slate-300 hover:bg-white/[0.06] hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-200"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden="true" /> : <PanelLeftClose className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
        <nav className="h-[calc(100%-3.5rem)] overflow-y-auto overscroll-contain px-2 py-3">
          {!collapsed && renderSearch(false)}
          {renderGroups(false)}
          <div className="mt-4 border-t border-white/10 pt-3">
            <Link href="/portals" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-xs font-semibold text-slate-400 hover:bg-white/[0.05] hover:text-white">
              <Layers3 className="h-4 w-4 shrink-0 text-cyan-200" aria-hidden="true" />
              {!collapsed && <span>{locale === 'ar' ? 'كل البوابات' : 'All portals'}</span>}
            </Link>
          </div>
        </nav>
        {collapsed && flyoutGroup && (
          <div className="absolute start-full top-3 z-50 ms-2 w-64 rounded-2xl border border-white/10 bg-[#0D1220]/[0.98] p-3 shadow-2xl shadow-black/50 backdrop-blur-xl" dir={rtl ? 'rtl' : 'ltr'}>
            <div className="mb-2 px-2 text-[10px] font-bold uppercase tracking-[0.16em] text-cyan-200/80">
              {resolveLabel(GROUPS.find((group) => group.id === flyoutGroup)?.label ?? {}, locale)}
            </div>
            <div className="space-y-1">
              {GROUPS.find((group) => group.id === flyoutGroup)?.items.map((item) => renderItem(item, false, true))}
            </div>
          </div>
        )}
      </aside>

      <div className="gateway-mobile-toolbar fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-[#090D17]/95 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-xl lg:hidden" dir={rtl ? 'rtl' : 'ltr'}>
        <nav aria-label={chrome.navigationLabel} className="mx-auto flex max-w-xl items-center justify-around gap-2">
          <Link href="/" title={locale === 'ar' ? 'المرصد' : 'Observatory'} className="flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[10px] text-slate-300">
            <Globe2 className="h-4 w-4 text-cyan-200" aria-hidden="true" />
            <span>{locale === 'ar' ? 'المرصد' : 'Observatory'}</span>
          </Link>
          <Link href="/portals/market-analytics" title={locale === 'ar' ? 'الأسواق' : 'Markets'} className="flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[10px] text-slate-300">
            <ChartNoAxesCombined className="h-4 w-4 text-cyan-200" aria-hidden="true" />
            <span>{locale === 'ar' ? 'الأسواق' : 'Markets'}</span>
          </Link>
          <Link href="/portals/wallet" title={locale === 'ar' ? 'المحفظة' : 'Wallet'} className="flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[10px] text-slate-300">
            <Wallet className="h-4 w-4 text-cyan-200" aria-hidden="true" />
            <span>{locale === 'ar' ? 'المحفظة' : 'Wallet'}</span>
          </Link>
          <button type="button" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)} className="flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold text-cyan-100">
            <Menu className="h-4 w-4" aria-hidden="true" />
            <span>{locale === 'ar' ? 'البوابات' : 'Portals'}</span>
          </button>
        </nav>
      </div>

      {mobileOpen && (
        <div className="gateway-mobile-overlay fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm lg:hidden" role="presentation" onClick={() => setMobileOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label={chrome.navigationLabel}
            dir={rtl ? 'rtl' : 'ltr'}
            className="gateway-mobile-drawer absolute inset-x-0 bottom-0 max-h-[82dvh] overflow-hidden rounded-t-3xl border border-white/10 bg-[#0B0F1A] pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div>
                <p className="text-xs font-bold text-white">{locale === 'ar' ? 'التنقل بين البوابات' : 'Portal navigation'}</p>
                <p className="mt-1 text-[10px] text-slate-500">{locale === 'ar' ? 'ابحث أو اختر مساحة العمل المطلوبة' : 'Search or choose a workspace'}</p>
              </div>
              <button type="button" onClick={() => setMobileOpen(false)} aria-label={locale === 'ar' ? 'إغلاق التنقل' : 'Close navigation'} className="grid h-11 w-11 place-items-center rounded-xl border border-white/10 text-slate-300 hover:bg-white/[0.06]">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <nav className="max-h-[calc(82dvh-4.5rem)] overflow-y-auto px-3 py-3">
              {renderSearch(true)}
              {renderGroups(true)}
            </nav>
          </section>
        </div>
      )}
    </>
  );
}
