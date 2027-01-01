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
  Gauge,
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
  status: string;
  scope: string;
  icon: LucideIcon;
};

const SPECIALIST_PORTALS: SpecialistPortal[] = [
  { id: 'intelligence-app', status: 'معاينة', group: 'intelligence', name: 'Foresight Intelligence', ar: 'الاستخبارات الاستشرافية (تطبيق مستقل)', description: 'Standalone intelligence application, separate from the in-app observatory map.', detail: 'تطبيق استخبارات مستقل، منفصل عن خريطة المرصد داخل التطبيق.', scope: 'نطاقها: مساحة الاستخبارات المستقلة فقط؛ الخريطة والأحداث الحية داخل التطبيق في المرصد.', url: PORTAL_URL_BY_ID['foresight-intelligence'], icon: Globe2 },
  { id: 'link-sentinel-app', status: 'يعمل محلياً', group: 'security', name: 'Link Sentinel', ar: 'حارس الروابط (تطبيق مستقل)', description: 'Standalone passive URL and application-link analysis application.', detail: 'تطبيق مستقل للتحليل السلبي للروابط ومؤشرات أمان التطبيقات.', scope: 'نطاقها: التطبيق المستقل؛ الفحص الفوري داخل التطبيق من «حارس الروابط» في المرصد.', url: PORTAL_URL_BY_ID['foresight-link-sentinel'], icon: ScanSearch },
  { id: 'scenario-studio-app', status: 'يعمل محلياً', group: 'intelligence', name: 'Scenario Studio', ar: 'استوديو السيناريوهات (تطبيق مستقل)', description: 'Scenario planning workspace and structured futures workflow.', detail: 'مساحة بناء السيناريوهات وتنظيم مسارات المستقبل.', scope: 'نطاقها: بناء السيناريوهات فقط؛ لا تعرض مؤشرات المرصد أو الأسواق.', url: PORTAL_URL_BY_ID['foresight-scenario-studio'], icon: ChartColumn },
  { id: 'neural-4d-app', status: 'معاينة', group: 'intelligence', name: 'Pi Neural 4D Observatory', ar: 'مرصد Pi العصبي رباعي الأبعاد (تطبيق مستقل)', description: '4D visualization and source-scoped network telemetry views.', detail: 'تصوير رباعي الأبعاد ومشاهد قياس مرتبطة بالمصادر.', scope: 'نطاقها: التصوير رباعي الأبعاد فقط؛ مؤشرات شبكة Pi الرقمية في مرصد Pi Mainnet داخل التطبيق.', url: PORTAL_URL_BY_ID['pi-neural-4d-observatory'], icon: BrainCircuit },
  { id: 'agent-economy-app', status: 'معاينة / مسودات', group: 'economy', name: 'PFO Agent Economy', ar: 'اقتصاد وكلاء PFO (تطبيق مستقل)', description: 'Standalone agent catalogue, plan economics, and marketplace workspace.', detail: 'كتالوج وكلاء واقتصاد خطط ومساحة سوق في تطبيق مستقل.', scope: 'نطاقها: التطبيق المستقل كمسودات؛ سوق الوكلاء ومختبر الوكيل المجاني داخل التطبيق.', url: PORTAL_URL_BY_ID['pfo-agent-economy'], icon: Coins },
  { id: 'cyber-defense-app', status: 'يعمل جزئياً', group: 'security', name: 'Foresight Cyber Defense', ar: 'الدفاع السيبراني (تطبيق مستقل)', description: 'Standalone KEV context, defensive playbooks, and security guidance application.', detail: 'تطبيق مستقل لسياق الثغرات المستغلة وخطط الدفاع والإرشادات الأمنية.', scope: 'نطاقها: التطبيق المستقل؛ سياق KEV وخطط الاستجابة داخل التطبيق في «الدفاع السيبراني».', url: PORTAL_URL_BY_ID['foresight-cyber-defense'], icon: ShieldCheck },
  { id: 'community-app', status: 'معاينة / Demo', group: 'operations', name: 'Foresight Community', ar: 'مجتمع Foresight (تطبيق مستقل)', description: 'Standalone community workspace preview, separate from in-app chat.', detail: 'معاينة مساحة مجتمع مستقلة، منفصلة عن دردشة التطبيق.', scope: 'نطاقها: معاينة التطبيق المستقل؛ دردشة الغرف داخل التطبيق في «مجتمع Foresight» وتفتح بعد اكتمال رابط تسجيل الدخول الموثوق.', url: PORTAL_URL_BY_ID['foresight-community'], icon: Users },
];

const INTERNAL_GROUPS = [
  {
    id: 'command',
    title: 'المرصد ومراكز التشغيل',
    note: 'ابدأ من المرصد، ثم انتقل إلى مركز القيادة ومعلومات الشبكة والخدمات.',
    portals: [
      { id: 'observatory', name: 'المرصد الاستشرافي', href: '/', description: 'الخريطة العالمية والأحداث والمؤشرات.', scope: 'مؤشراتها: الخريطة والأحداث الحية فقط.', icon: Globe2 },
      { id: 'command-center', name: 'مركز القيادة', href: '/portals/command-center', description: 'مساحة تشغيل وتنظيم أدوات المنظومة.', scope: 'مؤشراتها: تنظيم مساحات العمل، بلا بيانات سوق أو شبكة مكررة.', icon: Network },
      { id: 'pi-mainnet', name: 'مرصد سلسلة Pi Mainnet', href: '/portals/pi-mainnet-observatory', description: 'معلومات ومؤشرات شبكة Pi المتاحة.', scope: 'مؤشراتها: شبكة Pi وسرعتها وعملياتها فقط.', icon: Activity },
      { id: 'service-status', name: 'مركز الخدمات', href: '/portals/service-status', description: 'حالة الخدمات وروابط المساعدة.', scope: 'مؤشراتها: حالة خدمات التطبيق فقط.', icon: ServerCog },
      { id: 'hermes', name: 'استضافة Hermes', href: '/portals/hermes', description: 'اقتران جهاز Hermes ونبضه الحي ومحاكاة الوكيل السحابي بصدق.', scope: 'مؤشراتها: اقتران الجهاز ونبضه فقط؛ التنفيذ عن بُعد معطل والمحاكاة معلنة.', icon: ServerCog },
    ],
  },
  {
    id: 'intelligence-security',
    title: 'التحليل والأمن',
    note: 'الأخبار والتحليلات وحماية التطبيقات في أماكن منفصلة وواضحة.',
    portals: [
      { id: 'global-news', name: 'الأخبار العالمية', href: '/#global-news', description: 'موجز الأخبار والتحديثات المصدرية.', scope: 'مؤشراتها: الأخبار ومصادرها فقط.', icon: Newspaper },
      { id: 'analytics', name: 'التحليلات والمؤشرات', href: '/#observatory-analytics', description: 'مؤشرات الرصد ولوحات التحليل.', scope: 'مؤشراتها: تحليلات الرصد فقط؛ مؤشرات السوق والدولار في الأسواق.', icon: ChartColumn },
      { id: 'link-analyzer', name: 'حارس الروابط', href: '/#link-analyzer', description: 'تحليل سلبي فوري لروابط التطبيقات داخل التطبيق.', scope: 'مؤشراتها: فحص الرابط الفوري فقط؛ بيع Link مغلق حتى بواباته.', icon: ScanSearch },
      { id: 'cyber-defense', name: 'الدفاع السيبراني', href: '/portals/cyber-defense', description: 'سياق KEV وخطط الاستجابة الدفاعية داخل التطبيق.', scope: 'مؤشراتها: الثغرات المستغلة وخطط الدفاع فقط.', icon: ShieldCheck },
    ],
  },
  {
    id: 'markets-economy',
    title: 'الأسواق ومؤشر الدولار وتسعير الخدمات',
    note: 'مؤشر ضغط الدولار والاقتصاد ومؤشرات السوق العامة وكتالوج الأسعار، كلٌّ في بطاقته.',
    portals: [
      { id: 'dollar-stress', name: 'مؤشر ضغط الدولار والاقتصاد', href: '/portals/market-analytics#dollar-stress-index', description: 'مقياس وصفي 0–100 من بيانات عامة مجانية: سلة عملات وذهب ودين عام واستقرار عملات مستقرة، بمصادره وحداثته.', scope: 'مؤشراته: مكونات ضغط الدولار الأربعة فقط؛ ليس احتمال انهيار ولا تنبؤاً.', icon: Gauge },
      { id: 'market-analytics', name: 'الأسواق والتحليلات', href: '/portals/market-analytics', description: 'مؤشرات حركة الأسواق العامة والتحليلات.', scope: 'مؤشراتها: حركة الأسواق العامة؛ مقياس الدولار في بطاقته أعلاه.', icon: ChartColumn },
      { id: 'pricing', name: 'كتالوج تسعير الخدمات', href: '/portals/pricing', description: 'أسعار Pi المعتمدة وبوابات الدفع وحاسبة مرجعية غير قابلة للتحصيل.', scope: 'مؤشراتها: الأسعار وبواباتها فقط؛ لا تحصيل من الكتالوج.', icon: Coins },
    ],
  },
  {
    id: 'economy-wallet',
    title: 'المحفظة والوكلاء والاقتصاد',
    note: 'المحفظة والوكلاء ومكافآت الإحالة، بجلسة Pi واحدة داخل التطبيق.',
    portals: [
      { id: 'wallet', name: 'محفظة PFO', href: '/portals/wallet', description: 'عرض معلومات المحفظة وشبكة Pi ونشاط الحساب العام. يتطلب Pi login.', scope: 'مؤشراتها: معلومات المحفظة ومعاملاتها فقط؛ لا توقيع ولا تحويل من العرض.', icon: Wallet },
      { id: 'agent-marketplace', name: 'اقتصاد الوكلاء والسوق', href: '/portals/agent-marketplace', description: 'كتالوج الوكلاء وإدارة عروضهم، وفيه مختبر الوكيل المجاني المحلي بمحاكاة معلنة بصدق.', scope: 'مؤشراتها: عروض الوكلاء والمحاكاة المحلية المجانية؛ لا نموذج مدفوع ولا تنفيذ خارجي.', icon: Store },
      { id: 'agent-contract-studio', name: 'استوديو الوكلاء والعقود', href: '/portals/agent-contract-studio', description: 'إنشاء مسودات الوكلاء والعقود.', scope: 'مؤشراتها: المسودات فقط؛ ليست عقوداً منفذة أو منشورة.', icon: Calculator },
      { id: 'referral-rewards', name: 'مكافآت الإحالة', href: '/portals/referral-rewards', description: 'متابعة الإحالات والأهلية للمكافآت.', scope: 'مؤشراتها: الإحالات وأهليتها فقط.', icon: Gift },
    ],
  },
  {
    id: 'local-tools',
    title: 'أدوات محلية ومجتمع وحساب',
    note: 'ميزات تعمل في المتصفح أو بجلسة Pi، مع تعليم البوابات المغلقة بصدق قبل الدخول.',
    portals: [
      { id: 'local-data-lab', name: 'مختبر البيانات المحلي', href: '/portals/local-data-lab', description: 'تحليل CSV ولقطات عامة محلياً في المتصفح دون رفع بياناتك.', scope: 'مؤشراتها: بياناتك المحلية فقط، بلا رفع أو مزامنة.', icon: Database },
      { id: 'obsidian-brain', name: 'عقل Obsidian', href: '/obsidian-canvas', description: 'خزنة ملاحظات محلية تتزامن تلقائياً مع الأخبار والكوارث وشبكة Pi عند الفتح، وتصدير مشفر.', scope: 'مؤشراتها: خزنتك وتحليلاتها المجمعة فقط.', icon: Brain },
      { id: 'pi-dev-tools', name: 'أدوات مطوّري Pi', href: '/portals/pi-dev-tools', description: 'فحص مفتاح التحقق من النطاق، حالة الشبكة، معاينة الرسوم، وروابط وثائق Pi الرسمية — للقراءة فقط وبلا أسرار.', scope: 'مؤشراتها: فحوصات Pi للقراءة فقط.', icon: ShieldCheck },
      { id: 'community-chat', name: 'مجتمع Foresight — الدردشة', href: '/portals/community', description: 'دردشة غرف بتسجيل Pi: الغرف مغلقة حتى يجهز رابط تسجيل الدخول الموثوق وبيانات الغرف؛ لا رسائل قبل اكتمال ذلك.', scope: 'مؤشراتها: غرف الدردشة والإشراف فقط، بعد فتح الغرف.', icon: MessageCircle },
      { id: 'subscription-preview', name: 'معاينة العضوية', href: '/portals/subscription-quote-preview', description: 'شروط عضوية 30 يوماً وحالة بوابات الدفع دون تحصيل من هذه الصفحة.', scope: 'مؤشراتها: شروط العضوية وبواباتها فقط.', icon: Coins },
      { id: 'profile-settings', name: 'الملف والإعدادات', href: '/portals/profile', description: 'ملف Pi والعضوية والمستوى وإعدادات الحساب والتفضيلات واللغة في مكان واحد.', scope: 'مؤشراتها: هويتك ومستواك وتفضيلاتك ولغتك فقط.', icon: Settings },
      { id: 'agent-catalog', name: 'كتالوج الوكلاء (مسودات)', href: '/agents/catalog', description: 'تصفح مخططات وكلاء مولّدة كمسودات؛ ليست منتجات منفذة أو قابلة للشراء.', scope: 'مؤشراتها: مخططات المسودات فقط.', icon: Store },
      { id: 'opsaeden', name: 'Opsaeden · غرفة التحكم (قراءة فقط)', href: '/portals/opsaeden', description: 'غرفة عمليات للقراءة فقط؛ أقسام الإدارة تتطلب حساب Pi مخوّلاً.', scope: 'مؤشراتها: حالة العمليات للقراءة فقط.', icon: Settings },
      { id: 'guide', name: 'دليل الاستخدام', href: '/guide', description: 'شرح البوابات والميزات وحدود كل خدمة.', scope: 'مؤشراته: الشرح والحدود فقط، بلا بيانات حية مكررة.', icon: Newspaper },
    ],
  },
] as const;

const SPECIALIST_GROUPS = [
  { id: 'intelligence', title: 'الاستخبارات والتحليل', note: 'الرصد العالمي والسيناريوهات والتصوير متعدد الأبعاد.' },
  { id: 'security', title: 'الأمن والدفاع', note: 'تحليل الروابط والسياق السيبراني وخطط الاستجابة.' },
  { id: 'economy', title: 'اقتصاد الوكلاء المستقل', note: 'تطبيق اقتصاد الوكلاء المستقل كمسودات؛ المحفظة والسوق داخل التطبيق أعلاه.' },
  { id: 'operations', title: 'المجتمع المستقل', note: 'معاينة تطبيق المجتمع المستقل؛ Hermes والدردشة داخل التطبيق أعلاه.' },
] as const;

export default function PortalDirectoryPage() {
  return (
    <main dir="rtl" className="foresight-theme-surface min-h-screen bg-[#07070B] text-[#F3F4F6]">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090D17]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-200 transition hover:text-cyan-200">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            العودة إلى المرصد
          </Link>
          <Link href="/portals/profile" aria-label="فتح الملف الشخصي" title="الملف الشخصي" className="grid h-11 w-11 place-items-center rounded-lg border border-white/10 text-slate-200 hover:border-cyan-200/40">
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
                انتقل بين مساحات العمل الأساسية والبوابات المتخصصة من دليل واحد، بلا تكرار: لكل بوابة نطاق مؤشرات واحد معلن في بطاقتها. المحفظة وHermes والدردشة والملف داخل التطبيق بجلسة Pi نفسها؛ والتطبيقات المتخصصة المستقلة في تبويب جديد.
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
                        <p className="mt-2 border-t border-white/[0.06] pt-2 text-[11px] leading-5 text-cyan-100/70">{portal.scope}</p>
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
            <p className="mt-1 text-xs leading-6 text-slate-400">كل بوابة هنا تطبيق مستقل تفتح في تبويب جديد وقد يتطلب تسجيل دخوله الخاص؛ ما له نسخة داخل التطبيق موضّح في سطر نطاقه حتى لا يتكرر المحتوى.</p>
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
                            <span className="flex flex-wrap justify-end gap-1.5"><span className="rounded-full border border-emerald-200/20 bg-emerald-200/[0.06] px-2.5 py-1 text-[10px] font-semibold text-emerald-100">{portal.status}</span><span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-semibold text-slate-400">تطبيق مستقل</span></span>
                          </div>
                          <h4 className="mt-4 text-base font-bold text-white">{portal.ar}</h4>
                          <p className="mt-1 text-xs font-semibold text-violet-100/90" dir="ltr">{portal.name}</p>
                          <p className="mt-3 text-xs leading-6 text-slate-400">{portal.detail}</p>
                          <p className="mt-2 border-t border-white/[0.06] pt-2 text-[11px] leading-5 text-violet-100/70">{portal.scope}</p>
                          <p className="mt-auto pt-3 text-[10px] leading-5 text-slate-500" dir="ltr">{portal.description}</p>
                          {portal.url ? (
                            <a href={portal.url} target="_blank" rel="noopener noreferrer" aria-label={"فتح " + portal.ar + " في نافذة جديدة"} className="mt-4 inline-flex min-h-11 items-center justify-between rounded-xl border border-violet-200/20 bg-violet-200/[0.06] px-3 text-xs font-bold text-violet-100 transition hover:border-violet-100/50 hover:bg-violet-200/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-200">
                              <span>فتح التطبيق المستقل</span>
                              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                            </a>
                          ) : (
                            <span className="mt-4 inline-flex min-h-10 items-center rounded-xl border border-white/10 px-3 text-xs font-semibold text-slate-500">رابط التطبيق المستقل غير متاح حالياً</span>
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
