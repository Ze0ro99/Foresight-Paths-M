import Link from 'next/link';
import GatewayNavigation from '@/components/GatewayNavigation';
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  BrainCircuit,
  Calculator,
  ChartColumn,
  Coins,
  Gift,
  Database,
  Brain,
  MessageCircle,
  Settings,
  Globe2,
  Network,
  Newspaper,
  ScanSearch,
  ServerCog,
  ShieldCheck,
  Store,
  Users,
  UserRound,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import PiAppStudioSignIn from '@/components/PiAppStudioSignIn';
import portalRepositories from '@/config/portal-repositories.json';

const PORTAL_URL_BY_ID: Record<string, string> = Object.fromEntries(
  portalRepositories.portals.map(({ id, deploymentUrl }) => [id, deploymentUrl]),
);

type SpecialistPortal = {
  id: string;
  group: 'intelligence' | 'security' | 'economy' | 'operations';
  name: string;
  ar: string;
  description: string;
  detail: string;
  url?: string;
  href?: string;
  status: string;
  icon: LucideIcon;
};

const SPECIALIST_PORTALS: SpecialistPortal[] = [
  { id: 'wallet', status: 'يتطلب Pi login', group: 'economy', name: 'PFO Wallet', ar: 'محفظة PFO', description: 'Read-only Pi wallet overview, network selection, and public account activity.', detail: 'عرض معلومات المحفظة وشبكة Pi ونشاط الحساب العام.', href: '/portals/wallet', icon: Wallet },
  { id: 'intelligence', status: 'معاينة', group: 'intelligence', name: 'Foresight Intelligence', ar: 'الاستخبارات الاستشرافية', description: 'Global events, source-backed indicators, and evidence-aware map intelligence.', detail: 'الأحداث العالمية والمؤشرات المرتبطة بالمصادر وذكاء الخريطة.', url: PORTAL_URL_BY_ID['foresight-intelligence'], icon: Globe2 },
  { id: 'link-sentinel', status: 'يعمل محلياً', group: 'security', name: 'Link Sentinel', ar: 'حارس الروابط', description: 'Passive URL and application-link analysis with local safety checks.', detail: 'تحليل سلبي للروابط ومؤشرات أمان التطبيقات.', url: PORTAL_URL_BY_ID['foresight-link-sentinel'], icon: ScanSearch },
  { id: 'scenario-studio', status: 'يعمل محلياً', group: 'intelligence', name: 'Scenario Studio', ar: 'استوديو السيناريوهات', description: 'Scenario planning workspace and structured futures workflow.', detail: 'مساحة بناء السيناريوهات وتنظيم مسارات المستقبل.', url: PORTAL_URL_BY_ID['foresight-scenario-studio'], icon: ChartColumn },
  { id: 'neural-4d', status: 'معاينة', group: 'intelligence', name: 'Pi Neural 4D Observatory', ar: 'مرصد Pi العصبي رباعي الأبعاد', description: '4D visualization and source-scoped network telemetry views.', detail: 'تصوير رباعي الأبعاد ومشاهد قياس مرتبطة بالمصادر.', url: PORTAL_URL_BY_ID['pi-neural-4d-observatory'], icon: BrainCircuit },
  { id: 'agent-economy', status: 'معاينة / مسودات', group: 'economy', name: 'PFO Agent Economy', ar: 'اقتصاد وكلاء PFO', description: 'Agent catalogue, plan economics, and marketplace workspace.', detail: 'كتالوج الوكلاء واقتصاد الخطط ومساحة السوق.', url: PORTAL_URL_BY_ID['pfo-agent-economy'], icon: Coins },
  { id: 'cyber-defense', status: 'يعمل جزئياً', group: 'security', name: 'Foresight Cyber Defense', ar: 'الدفاع السيبراني', description: 'KEV context, defensive playbooks, and security guidance.', detail: 'سياق الثغرات المستغلة وخطط الدفاع والإرشادات الأمنية.', url: PORTAL_URL_BY_ID['foresight-cyber-defense'], icon: ShieldCheck },
  { id: 'hermes-hosting', status: 'اقتران ونبض حي', group: 'operations', name: 'Hermes Hosting', ar: 'استضافة Hermes', description: 'Hermes runtime and managed-device hosting workspace.', detail: 'مساحة تشغيل Hermes واستضافة الأجهزة المدارة.', url: '/portals/hermes', icon: ServerCog },
  { id: 'community', status: 'معاينة / Demo', group: 'operations', name: 'Foresight Community', ar: 'مجتمع Foresight', description: 'Community workspace and collaboration tools.', detail: 'مساحة المجتمع وأدوات التعاون.', url: PORTAL_URL_BY_ID['foresight-community'], icon: Users },
];

const INTERNAL_GROUPS = [
  {
    id: 'command',
    title: 'المرصد ومراكز التشغيل',
    note: 'ابدأ من المرصد، ثم انتقل إلى مركز القيادة ومعلومات الشبكة والخدمات.',
    portals: [
      { id: 'observatory', name: 'المرصد الاستشرافي', href: '/', description: 'الخريطة العالمية والأحداث والمؤشرات.', icon: Globe2 },
      { id: 'command-center', name: 'مركز القيادة', href: '/portals/command-center', description: 'مساحة تشغيل وتنظيم أدوات المنظومة.', icon: Network },
      { id: 'pi-mainnet', name: 'مرصد سلسلة Pi Mainnet', href: '/portals/pi-mainnet-observatory', description: 'معلومات ومؤشرات شبكة Pi المتاحة.', icon: Activity },
      { id: 'service-status', name: 'مركز الخدمات', href: '/portals/service-status', description: 'حالة الخدمات وروابط المساعدة.', icon: ServerCog },
    ],
  },
  {
    id: 'intelligence-security',
    title: 'التحليل والأمن',
    note: 'الأخبار والتحليلات وحماية التطبيقات في أماكن منفصلة وواضحة.',
    portals: [
      { id: 'global-news', name: 'الأخبار العالمية', href: '/#global-news', description: 'موجز الأخبار والتحديثات المصدرية.', icon: Newspaper },
      { id: 'analytics', name: 'التحليلات والمؤشرات', href: '/#observatory-analytics', description: 'مؤشرات الرصد ولوحات التحليل.', icon: ChartColumn },
      { id: 'link-sentinel', name: 'حارس الروابط', href: '/#link-analyzer', description: 'تحليل سلبي لروابط التطبيقات.', icon: ScanSearch },
      { id: 'cyber-defense', name: 'الدفاع السيبراني', href: '/portals/cyber-defense', description: 'سياق KEV وخطط الاستجابة الدفاعية.', icon: ShieldCheck },
    ],
  },
  {
    id: 'markets-economy',
    title: 'الأسواق وتسعير الخدمات',
    note: 'مؤشرات السوق العامة وكتالوج الأسعار المعتمدة أو غير القابلة للتحصيل.',
    portals: [
      { id: 'market-analytics', name: 'الأسواق والتحليلات', href: '/portals/market-analytics', description: 'مؤشرات حركة الأسواق العامة والتحليلات.', icon: ChartColumn },
      { id: 'pricing', name: 'كتالوج تسعير الخدمات', href: '/portals/pricing', description: 'أسعار Pi المعتمدة وبوابات الدفع وحاسبة مرجعية غير قابلة للتحصيل.', icon: Coins },
    ],
  },
  {
    id: 'economy-wallet',
    title: 'المحفظة والاقتصاد',
    note: 'إدارة الحساب والاشتراكات والوكلاء ومكافآت الإحالة.',
    portals: [
      { id: 'agent-marketplace', name: 'اقتصاد الوكلاء والسوق', href: '/portals/agent-marketplace', description: 'كتالوج الوكلاء وإدارة عروضهم.', icon: Store },
      { id: 'agent-contract-studio', name: 'استوديو الوكلاء والعقود', href: '/portals/agent-contract-studio', description: 'إنشاء مسودات الوكلاء والعقود.', icon: Calculator },
      { id: 'referral-rewards', name: 'مكافآت الإحالة', href: '/portals/referral-rewards', description: 'متابعة الإحالات والأهلية للمكافآت.', icon: Gift },
    ],
  },
  {
    id: 'local-tools',
    title: 'أدوات محلية ومجتمع وحساب',
    note: 'ميزات تعمل في المتصفح أو بجلسة Pi، مع تعليم المعاينة بصدق قبل الدخول.',
    portals: [
      { id: 'local-data-lab', name: 'مختبر البيانات المحلي', href: '/portals/local-data-lab', description: 'تحليل CSV ولقطات عامة محلياً في المتصفح دون رفع بياناتك.', icon: Database },
      { id: 'obsidian-brain', name: 'عقل Obsidian', href: '/obsidian-canvas', description: 'خزنة ملاحظات محلية تتزامن تلقائياً مع الأخبار والكوارث وشبكة Pi عند الفتح، وتصدير مشفر.', icon: Brain },
      { id: 'pi-dev-tools', name: 'أدوات مطوّري Pi', href: '/portals/pi-dev-tools', description: 'فحص مفتاح التحقق من النطاق، حالة الشبكة، معاينة الرسوم، وروابط وثائق Pi الرسمية — للقراءة فقط وبلا أسرار.', icon: ShieldCheck },
      { id: 'community-preview', name: 'مجتمع Foresight (معاينة/قريباً)', href: '/portals/community', description: 'معاينة مساحة المجتمع؛ الإرسال والغرف الحية غير مفعلة بعد.', icon: MessageCircle },
      { id: 'subscription-preview', name: 'معاينة العضوية', href: '/portals/subscription-quote-preview', description: 'شروط عضوية 30 يوماً وحالة بوابات الدفع دون تحصيل من هذه الصفحة.', icon: Coins },
      { id: 'profile-settings', name: 'الملف والإعدادات', href: '/portals/profile', description: 'ملف Pi والعضوية والمستوى وإعدادات الحساب والتفضيلات واللغة في مكان واحد.', icon: Settings },
      { id: 'agent-catalog', name: 'كتالوج الوكلاء (مسودات)', href: '/agents/catalog', description: 'تصفح مخططات وكلاء مولّدة كمسودات؛ ليست منتجات منفذة أو قابلة للشراء.', icon: Store },
      { id: 'opsaeden', name: 'Opsaeden · غرفة التحكم (قراءة فقط)', href: '/portals/opsaeden', description: 'غرفة عمليات للقراءة فقط؛ أقسام الإدارة تتطلب حساب Pi مخوّلاً.', icon: Settings },
      { id: 'guide', name: 'دليل الاستخدام', href: '/guide', description: 'شرح البوابات والميزات وحدود كل خدمة.', icon: Newspaper },
    ],
  },
] as const;

const SPECIALIST_GROUPS = [
  { id: 'intelligence', title: 'الاستخبارات والتحليل', note: 'الرصد العالمي والسيناريوهات والتصوير متعدد الأبعاد.' },
  { id: 'security', title: 'الأمن والدفاع', note: 'تحليل الروابط والسياق السيبراني وخطط الاستجابة.' },
  { id: 'economy', title: 'المحفظة والاقتصاد', note: 'واجهات المحفظة وكتالوج اقتصاد الوكلاء.' },
  { id: 'operations', title: 'التشغيل والمجتمع', note: 'بيئات Hermes ومساحات التعاون المجتمعي.' },
] as const;

export default function PortalDirectoryPage() {
  return (
    <main dir="rtl" className="foresight-theme-surface min-h-screen bg-[#07070B] text-[#F3F4F6]">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090D17]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-slate-200 transition hover:text-cyan-200">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            العودة إلى المرصد
          </Link>
          <Link href="/portals/profile" aria-label="فتح الملف الشخصي" title="الملف الشخصي" className="grid h-10 w-10 place-items-center rounded-lg border border-white/10 text-slate-200 hover:border-cyan-200/40">
            <UserRound className="h-4 w-4" aria-hidden="true" />
          </Link>
          <PiAppStudioSignIn locale="ar" compact />
        </div>
      </header>

      <GatewayNavigation locale="ar" />

      <section className="gateway-content-offset mx-auto max-w-[1600px] px-4 pb-24 pt-7 sm:px-6 sm:pt-10">
        <div className="mb-8 overflow-hidden rounded-3xl border border-cyan-300/15 bg-gradient-to-br from-cyan-300/[0.09] via-white/[0.025] to-violet-300/[0.07] p-5 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="max-w-4xl">
              <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.24em] text-cyan-200/75">FORESIGHT PATHS · PORTAL NETWORK</p>
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-4xl">بوابات منظومة Foresight Paths</h1>
              <p className="mt-3 text-sm leading-7 text-slate-300 sm:text-base">
                انتقل بين مساحات العمل الأساسية والبوابات المتخصصة من دليل واحد. تفتح المحفظة داخل التطبيق وتستخدم جلسة Pi نفسها؛ وتبقى التطبيقات المتخصصة الأخرى في تبويب مستقل.
              </p>
              <p className="mt-2 text-xs leading-6 text-slate-400" dir="ltr">
                Core workspaces and the PFO wallet share one in-app Pi session. Other specialist applications open separately and may require their own sign-in until a secure cross-domain handoff is available.
              </p>
            </div>
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-200/20 bg-cyan-200/[0.08] text-cyan-100">
              <Globe2 className="h-7 w-7" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-2 text-[11px]">
            <span className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-slate-200">جلسة Pi واحدة داخل التطبيق</span>
            <span className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-slate-200">بوابات أساسية واضحة</span>
            <span className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-slate-200">محفظة موحدة وبوابات مستقلة</span>
          </div>
        </div>

        <section aria-labelledby="internal-portal-title" className="mb-12">
          <div className="mb-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-200/65">CORE WORKSPACES</p>
            <h2 id="internal-portal-title" className="mt-2 text-lg font-bold text-white">مساحات العمل داخل التطبيق</h2>
            <p className="mt-1 text-xs leading-6 text-slate-400">تنقل داخلي مباشر؛ لا تحتاج إلى تسجيل دخول جديد عند الانتقال بين هذه الصفحات.</p>
          </div>
          <div className="space-y-6">
            {INTERNAL_GROUPS.map((group) => (
              <section key={group.id} aria-labelledby={"internal-group-" + group.id}>
                <div className="mb-3 border-b border-white/10 pb-3">
                  <h3 id={"internal-group-" + group.id} className="text-sm font-bold text-slate-100">{group.title}</h3>
                  <p className="mt-1 text-xs text-slate-500">{group.note}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {group.portals.map((portal) => {
                    const Icon = portal.icon;
                    return (
                      <Link key={portal.id} href={portal.href} className="group flex min-h-[152px] flex-col rounded-xl border border-white/10 bg-white/[0.025] p-4 transition hover:-translate-y-0.5 hover:border-cyan-200/30 hover:bg-cyan-200/[0.035] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200">
                        <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-200/15 bg-cyan-200/[0.06] text-cyan-100">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <h4 className="text-sm font-semibold text-white group-hover:text-cyan-100">{portal.name}</h4>
                        <p className="mt-2 text-xs leading-5 text-slate-400">{portal.description}</p>
                        <span className="mt-auto inline-flex items-center gap-2 pt-4 text-xs font-bold text-cyan-100">
                          فتح مساحة العمل <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </section>

        <section aria-labelledby="specialist-portal-title">
          <div className="mb-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-violet-200/65">SPECIALIST PORTALS</p>
            <h2 id="specialist-portal-title" className="mt-2 text-lg font-bold text-white">البوابات المتخصصة</h2>
            <p className="mt-1 text-xs leading-6 text-slate-400">بوابة المحفظة تفتح داخل التطبيق وتستخدم جلسة Pi الحالية؛ أما بقية التطبيقات المتخصصة فتفتح في تبويب جديد.</p>
          </div>
          <div className="space-y-7">
            {SPECIALIST_GROUPS.map((group) => {
              const portals = SPECIALIST_PORTALS.filter((portal) => portal.group === group.id);
              return (
                <section key={group.id} aria-labelledby={"specialist-group-" + group.id}>
                  <div className="mb-3 border-b border-white/10 pb-3">
                    <h3 id={"specialist-group-" + group.id} className="text-sm font-bold text-slate-100">{group.title}</h3>
                    <p className="mt-1 text-xs text-slate-500">{group.note}</p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {portals.map((portal) => {
                      const Icon = portal.icon;
                      return (
                        <article key={portal.id} className="group flex min-h-[205px] flex-col rounded-2xl border border-white/10 bg-white/[0.035] p-4 transition hover:border-violet-200/30 hover:bg-violet-200/[0.035] sm:p-5">
                          <div className="flex items-start justify-between gap-3">
                            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-violet-200/15 bg-violet-200/[0.07] text-violet-100">
                              <Icon className="h-5 w-5" aria-hidden="true" />
                            </span>
                            <span className="flex flex-wrap justify-end gap-1.5"><span className="rounded-full border border-emerald-200/20 bg-emerald-200/[0.06] px-2.5 py-1 text-[10px] font-semibold text-emerald-100">{portal.status}</span><span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-semibold text-slate-400">{portal.href ? 'داخل التطبيق' : 'تطبيق مستقل'}</span></span>
                          </div>
                          <h4 className="mt-4 text-base font-bold text-white">{portal.ar}</h4>
                          <p className="mt-1 text-xs font-semibold text-violet-100/90" dir="ltr">{portal.name}</p>
                          <p className="mt-3 text-xs leading-6 text-slate-400">{portal.detail}</p>
                          <p className="mt-auto pt-3 text-[10px] leading-5 text-slate-500" dir="ltr">{portal.description}</p>
                          {portal.href ? (
                            <Link href={portal.href} aria-label={"فتح " + portal.ar + " داخل التطبيق"} className="mt-4 inline-flex min-h-10 items-center justify-between rounded-xl border border-violet-200/20 bg-violet-200/[0.06] px-3 text-xs font-bold text-violet-100 transition hover:border-violet-100/50 hover:bg-violet-200/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-200">
                              <span>فتح داخل التطبيق</span>
                              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                            </Link>
                          ) : (
                            <a href={portal.url} target="_blank" rel="noopener noreferrer" aria-label={"فتح " + portal.ar + " في نافذة جديدة"} className="mt-4 inline-flex min-h-10 items-center justify-between rounded-xl border border-violet-200/20 bg-violet-200/[0.06] px-3 text-xs font-bold text-violet-100 transition hover:border-violet-100/50 hover:bg-violet-200/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-200">
                              <span>فتح التطبيق</span>
                              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                            </a>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </section>
      </section>
    </main>
  );
}
