import Link from 'next/link';
import { Activity, ArrowLeft, ArrowUpRight, Calculator, ChartColumn, Gift, Globe2, Network, Newspaper, ScanSearch, Shield, ShieldCheck, Store, Wallet } from 'lucide-react';

const PORTALS = [
  { id: 'wallet', group: 'economy', maturity: 'قراءة فقط · لا توقيع أو تحويل', name: 'PFO Wallet', ar: 'محفظة PFO', description: 'Read-only Pi wallet overview, network selection, and public account activity.', detail: 'محفظة قراءة فقط مع اختيار الشبكة ونشاط الحساب العام.', url: 'https://pfo-wallet-portal-8jmzrh8ep-ze0ro99s-projects.vercel.app', icon: '◈' },
  { id: 'intelligence', group: 'intelligence', maturity: 'مصادر مباشرة جزئية · تغطية غير كاملة', name: 'Foresight Intelligence', ar: 'الاستخبارات الاستشرافية', description: 'Global events, source-backed indicators, and evidence-aware map intelligence.', detail: 'الأحداث العالمية والمؤشرات وطبقات الخريطة المرتبطة بالمصادر.', url: 'https://foresight-intelligence-portal-nxlz61h6h-ze0ro99s-projects.vercel.app', icon: '◎' },
  { id: 'link-sentinel', group: 'security', maturity: 'تحليل سلبي · ليس فحصًا هجوميًا', name: 'Link Sentinel', ar: 'حارس الروابط', description: 'Passive URL and application-link analysis with local safety checks.', detail: 'تحليل سلبي للروابط وفحص محلي لمؤشرات الأمان.', url: 'https://foresight-link-sentinel-portal-kus83ae9m-ze0ro99s-projects.vercel.app', icon: '⌁' },
  { id: 'scenario-studio', group: 'intelligence', maturity: 'أساس تخطيط · يحتاج حفظًا واختبارات قبول', name: 'Scenario Studio', ar: 'استوديو السيناريوهات', description: 'Scenario planning workspace and structured futures workflow foundation.', detail: 'مساحة تخطيط السيناريوهات وسير عمل الاستشراف.', url: 'https://foresight-scenario-studio-portal-60z8x3sfo-ze0ro99s-projects.vercel.app', icon: '◇' },
  { id: 'neural-4d', group: 'intelligence', maturity: 'تصوير 4D · القياسات الشاملة غير مكتملة', name: 'Pi Neural 4D Observatory', ar: 'مرصد Pi العصبي رباعي الأبعاد', description: '4D visualization and source-scoped network telemetry views.', detail: 'تصوير رباعي الأبعاد ومشاهد قياس مرتبطة بنطاق المصادر.', url: 'https://pi-neural-4d-observatory-portal-8yb1herjo-ze0ro99s-projects.vercel.app', icon: '✧' },
  { id: 'agent-economy', group: 'economy', maturity: 'كتالوج وخطط · التسوية معطلة', name: 'PFO Agent Economy', ar: 'اقتصاد وكلاء PFO', description: 'Agent catalogue, plan economics, and marketplace foundation.', detail: 'كتالوج الوكلاء وحساب اقتصاد الخطط وأساس السوق.', url: 'https://pfo-agent-economy-portal-3y50pmgb2-ze0ro99s-projects.vercel.app', icon: '⌘' },
  { id: 'cyber-defense', group: 'security', maturity: 'سياق KEV وخطط دفاعية', name: 'Foresight Cyber Defense', ar: 'الدفاع السيبراني', description: 'KEV context, defensive playbooks, and security readiness.', detail: 'سياق ثغرات KEV وخطط دفاعية واستعداد أمني.', url: 'https://foresight-cyber-defense-portal-m3kzwadrj-ze0ro99s-projects.vercel.app', icon: '⬡' },
  { id: 'hermes-hosting', group: 'operations', maturity: 'أساس الاستضافة · يلزم قبول تشغيل الأجهزة', name: 'Hermes Hosting', ar: 'استضافة Hermes', description: 'Hermes runtime and managed-device hosting foundation.', detail: 'أساس تشغيل Hermes واستضافة الأجهزة المدارة.', url: 'https://hermes-hosting-portal-qhdznib6x-ze0ro99s-projects.vercel.app', icon: '⌬' },
  { id: 'community', group: 'operations', maturity: 'أساس المجتمع · الدردشة والتعاون قيد التطوير', name: 'Foresight Community', ar: 'مجتمع Foresight', description: 'Community workspace and collaboration foundation.', detail: 'مساحة المجتمع والتعاون.', url: 'https://foresight-community-portal-a6bcdtvzr-ze0ro99s-projects.vercel.app', icon: '◉' },
] as const;


const INTERNAL_GROUPS = [
  {
    id: 'command',
    title: 'المرصد ومراكز التشغيل',
    note: 'صفحات داخل التطبيق الرئيسي؛ تبقى ضمن جلسة المرصد نفسها.',
    portals: [
      { id: 'observatory', name: 'المرصد الاستشرافي', href: '/', description: 'الخريطة العالمية ومؤشرات الأحداث.', maturity: 'مصادر مباشرة جزئية · التغطية غير شاملة', icon: Globe2 },
      { id: 'command-center', name: 'مركز القيادة', href: '/portals/command-center', description: 'مساحة تشغيل بوابات وخدمات المنظومة.', maturity: 'واجهة تشغيل · ميزات منفصلة حسب حالة كل خدمة', icon: Network },
      { id: 'pi-mainnet', name: 'مرصد سلسلة Pi Mainnet', href: '/portals/pi-mainnet-observatory', description: 'مؤشرات وقراءات شبكة Pi المتاحة.', maturity: 'عرض معلومات الشبكة · لا توقيع أو إرسال معاملات', icon: Activity },
      { id: 'service-status', name: 'حالة المنصة', href: '/portals/service-status', description: 'حالة الواجهات والخدمات الأساسية.', maturity: 'مراقبة صحة الخدمات · ليست شهادة اكتمال وظيفي', icon: ShieldCheck },
    ],
  },
  {
    id: 'intelligence-security',
    title: 'التحليل والأمن',
    note: 'روابط داخلية مباشرة إلى أقسام الأخبار والتحليلات وأدوات الدفاع.',
    portals: [
      { id: 'global-news', name: 'الأخبار العالمية', href: '/#global-news', description: 'موجز الأخبار والتحديثات المصدرية.', maturity: 'تغطية المصادر تختلف حسب الإتاحة والتحديث', icon: Newspaper },
      { id: 'analytics', name: 'التحليلات والمؤشرات', href: '/#observatory-analytics', description: 'مؤشرات الرصد ولوحات التحليل.', maturity: 'مؤشرات وصفية · ليست توقعات مؤكدة', icon: ChartColumn },
      { id: 'link-sentinel', name: 'Link Sentinel · فحص الروابط', href: '/#link-analyzer', description: 'تحليل سلبي لروابط التطبيقات ومؤشرات الأمان.', maturity: 'تعرفة مقترحة 0.00003 Pi لكل استخدام في مسودة PR #290 · الشراء الإنتاجي معطل ولا توجد تعرفة مفعّلة', icon: ScanSearch },
      { id: 'cyber-defense', name: 'الدفاع السيبراني', href: '/portals/cyber-defense', description: 'سياق KEV وخطط الاستجابة الدفاعية.', maturity: 'تحليل دفاعي · ليس فحص اختراق هجومي', icon: Shield },
    ],
  },
  {
    id: 'economy-wallet',
    title: 'المحفظة والاقتصاد',
    note: 'عرض الحساب والكتالوج ومكافآت الإحالة مع فصل المحاسبة الداخلية عن Pi.',
    portals: [
      { id: 'agent-marketplace', name: 'اقتصاد الوكلاء والسوق', href: '/portals/agent-marketplace', description: 'كتالوج الوكلاء واقتصاد الخطط.', maturity: 'الكتالوج والخطط منفصلان عن التسوية المالية · التسوية معطلة', icon: Store },
      { id: 'agent-contract-studio', name: 'استوديو الوكلاء والعقود', href: '/portals/agent-contract-studio', description: 'مسودات ونماذج إعداد الوكلاء والعقود.', maturity: 'المخرجات مسودات · التنفيذ والنشر يحتاجان قبولاً منفصلاً', icon: Calculator },
      { id: 'wallet', name: 'محفظة Foresight', href: '/portals/wallet', description: 'الأرصدة الداخلية وإيصالات الاشتراك وعنوان Pi العام الاختياري.', maturity: 'قراءة فقط · لا توقيع أو تحويل أو سحب', icon: Wallet },
      { id: 'referral-rewards', name: 'مكافآت الإحالة', href: '/portals/referral-rewards', description: 'عرض نشاط الإحالات والأهلية للمكافآت.', maturity: 'الأهلية والمكافأة تخضعان للتحقق من دفتر الحساب', icon: Gift },
    ],
  },
] as const;

const GROUPS = [
  { id: 'intelligence', ar: 'الاستخبارات والتحليل', en: 'Intelligence & analysis', note: 'الرصد العالمي والسيناريوهات والتصوير متعدد الأبعاد.' },
  { id: 'security', ar: 'الأمن والدفاع', en: 'Security & defense', note: 'تحليل الروابط والسياق السيبراني وخطط الاستجابة.' },
  { id: 'economy', ar: 'المحفظة والاقتصاد', en: 'Wallet & economy', note: 'عرض المحفظة والكتالوج الاقتصادي؛ لا توجد تسوية سوق أو سحب مفعّل هنا.' },
  { id: 'operations', ar: 'التشغيل والمجتمع', en: 'Operations & community', note: 'أسس تشغيل Hermes والتعاون المجتمعي.' },
] as const;

export default function PortalDirectoryPage() {
  return (
    <main dir="rtl" className="min-h-screen bg-[#07070B] text-[#F3F4F6]">
      <header className="border-b border-white/10 bg-[#090D17]/95">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-200 transition hover:text-cyan-200">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            العودة إلى المرصد
          </Link>
          <span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-3 py-1 text-[11px] font-bold text-cyan-100">MAINNET</span>
        </div>
      </header>

      <section className="mx-auto max-w-[1600px] px-4 pb-12 pt-8 sm:px-6 sm:pt-12">
        <div className="mb-8 rounded-3xl border border-cyan-300/15 bg-gradient-to-br from-cyan-300/[0.09] via-white/[0.025] to-violet-300/[0.07] p-5 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="max-w-4xl">
              <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.24em] text-cyan-200/75">FORESIGHT PATHS · PORTAL NETWORK</p>
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-4xl">بوابات منظومة Foresight Paths</h1>
              <p className="mt-3 text-sm leading-7 text-slate-300 sm:text-base">
                نقطة دخول موحدة إلى المستودعات التسعة المتخصصة. كل بوابة تحتفظ بنشرها المستقل، وتُفتح في تبويب منفصل حتى لا تضيع جلسة المرصد الرئيسية.
              </p>
              <p className="mt-2 text-xs leading-6 text-slate-400">
                Unified entry point for nine specialist repositories. Deployment readiness is verified separately from feature completeness; some portals remain foundations rather than fully operational services.
              </p>
            </div>
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-200/20 bg-cyan-200/[0.08] text-3xl text-cyan-100">
              <Globe2 className="h-7 w-7" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-2 text-[11px]">
            <span className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-slate-200">9 مستودعات متخصصة</span>
            <span className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-slate-200">نقطة دخول Mainnet</span>
            <span className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-slate-200">النشر المستقل · لا نسخ للمفاتيح</span>
          </div>
        </div>

        <section aria-labelledby="internal-portal-title" className="mb-10">
          <div className="mb-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-200/65">MAINNET · CORE WORKSPACE</p>
            <h2 id="internal-portal-title" className="mt-2 text-lg font-bold text-white">بوابات داخل التطبيق الرئيسي</h2>
            <p className="mt-1 text-xs leading-6 text-slate-400">تنقل داخلي يحافظ على جلسة المرصد، ويفصل حالة كل ميزة عن مجرد وجود مسار أو صفحة.</p>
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
                      <article key={portal.id} className="flex min-h-[188px] flex-col rounded-xl border border-white/10 bg-white/[0.025] p-3 transition hover:border-cyan-200/25 hover:bg-cyan-200/[0.035]">
                        <div className="flex items-center gap-2">
                          <span className="rounded-lg border border-cyan-200/15 bg-cyan-200/[0.06] p-2 text-cyan-100">
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <h4 className="text-sm font-semibold text-white">{portal.name}</h4>
                        </div>
                        <p className="mt-3 text-xs leading-5 text-slate-400">{portal.description}</p>
                        <p className="mt-3 rounded-md border border-amber-200/10 bg-amber-200/[0.025] px-2 py-1.5 text-[10px] leading-5 text-amber-100/75">{portal.maturity}</p>
                        <Link href={portal.href} className="mt-auto inline-flex min-h-9 items-center justify-between gap-2 pt-3 text-xs font-bold text-cyan-100 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200">
                          <span>فتح داخل المرصد</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </section>

        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-white">المستودعات والبوابات</h2>
            <p className="mt-1 text-xs text-slate-400">اختر بوابة لفتح نشرها المرتبط بمستودعها.</p>
          </div>
          <span className="text-xs tabular-nums text-slate-500">09 / 09</span>
        </div>

        <div className="space-y-8">
          {GROUPS.map((group) => {
            const groupPortals = PORTALS.filter((portal) => portal.group === group.id);
            return (
              <section key={group.id} aria-labelledby={"portal-group-" + group.id}>
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b border-white/10 pb-3">
                  <div>
                    <h3 id={"portal-group-" + group.id} className="text-base font-bold text-white">{group.ar}</h3>
                    <p className="mt-1 text-xs text-slate-400">{group.note}</p>
                  </div>
                  <span className="text-[10px] font-semibold tracking-wide text-slate-500" dir="ltr">{group.en} · {String(groupPortals.length).padStart(2, "0")}</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {groupPortals.map((portal) => (
                    <article key={portal.id} className="group flex min-h-[226px] flex-col rounded-2xl border border-white/10 bg-white/[0.035] p-4 transition hover:border-cyan-200/35 hover:bg-cyan-200/[0.045] sm:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-200/15 bg-cyan-200/[0.07] text-2xl text-cyan-100" aria-hidden="true">{portal.icon}</div>
                        <span className="max-w-[70%] rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-semibold text-slate-300">نشر Mainnet موجود</span>
                      </div>
                      <h4 className="mt-4 text-base font-bold text-white">{portal.ar}</h4>
                      <p className="mt-1 text-xs font-semibold text-cyan-100/90" dir="ltr">{portal.name}</p>
                      <p className="mt-3 text-xs leading-6 text-slate-400">{portal.detail}</p>
                      <p className="mt-3 rounded-lg border border-amber-200/10 bg-amber-200/[0.035] px-2.5 py-2 text-[10px] leading-5 text-amber-100/80">{portal.maturity}</p>
                      <p className="mt-auto pt-4 text-[10px] leading-5 text-slate-500" dir="ltr">{portal.description}</p>
                      <a href={portal.url} target="_blank" rel="noopener noreferrer" aria-label={"فتح " + portal.ar + " في نافذة جديدة"} className="mt-4 inline-flex min-h-10 items-center justify-between rounded-xl border border-cyan-200/20 bg-cyan-200/[0.06] px-3 text-xs font-bold text-cyan-100 transition hover:border-cyan-100/50 hover:bg-cyan-200/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200">
                        <span>فتح البوابة</span>
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </a>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        <div className="mt-8 rounded-2xl border border-amber-200/15 bg-amber-200/[0.035] p-4 text-xs leading-7 text-amber-50/80">
          <strong className="text-amber-100">حدود التكامل:</strong>
          هذه الصفحة تجمع الوصول إلى التطبيقات التسعة، لكنها لا تعني أن شيفراتها أصبحت حزمة تشغيل واحدة أو أن كل خدماتها الخلفية متصلة. تتم مزامنة المصدر عبر طلبات مراجعة مستقلة؛ وتظل المصادقة، وتفويض الخادم، وربط الجلسات، واختبارات كل خدمة بوابات قبول منفصلة. لا تتغير هنا محفظة Pi أو المدفوعات أو الاشتراكات أو سجل نقاط PFO/PFOs.
        </div>
      </section>
    </main>
  );
}
