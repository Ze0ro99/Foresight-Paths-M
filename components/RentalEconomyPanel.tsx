'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Calculator, Coins, HandCoins, ShieldCheck } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';
import { calculateBotFeeQuote } from '@/lib/rental-economy.mjs';

const COPY: Record<AppLocale, Record<string, string>> = withLocaleTreeFallback({
  en: {
    eyebrow: 'AGENT & CONTRACT RENTAL ECONOMY',
    title: 'Rent an agent or contract — do not copy it',
    subtitle: 'Creators publish agents and smart-contract drafts once. Anyone who needs the same service is pointed to rent the existing listing instead of duplicating it, so the original creator keeps the credit and the rental share.',
    pillarRentTitle: 'Rent instead of repeating',
    pillarRent: 'When a requested or newly published service closely matches an existing listing, the marketplace suggests renting that listing. Exact copies are blocked; near copies must declare a real differentiation (faster, stronger, lower effort, or a new capability).',
    pillarFeeTitle: 'Bot fees follow effort × frequency',
    pillarFee: 'The fee grows with the effort of each run and how often the bot runs. Demand premium and seller markup together are capped at +15% above the estimated cost basis — never compounded beyond that ceiling.',
    pillarPointsTitle: 'PFO/PFOs are internal points only',
    pillarPoints: 'PFO/PFOs are internal in-app points for consuming services inside this app only. They are not Pi, not an alternative currency or payment crypto, have no fixed exchange rate, and cannot be transferred or withdrawn. Payments in this app are in Pi.',
    calculator: 'Transparent fee calculator',
    calculatorNote: 'Try the arithmetic before publishing or renting. This is a policy illustration only: settlement is disabled, so no charge, entitlement, or payout is created here and no earnings are promised.',
    effort: 'Effort units per run',
    runs: 'Runs per rental period',
    renters: 'Unique renters (demand window)',
    markup: 'Requested seller markup (%)',
    creatorShare: 'Creator share (%)',
    costBasis: 'Estimated cost basis',
    demandPremium: 'Demand premium',
    sellerMarkup: 'Seller markup (after cap)',
    total: 'Period total',
    perRun: 'Per run',
    cap: '+15% ceiling over cost',
    creatorGets: 'Creator share (internal points)',
    platformGets: 'Platform share (internal points)',
    formula: 'Total = effort units × 100 PFO × runs × (1 + demand premium + seller markup), with demand + markup capped at +15% over cost.',
    notPayable: 'Not payable. Marketplace settlement is disabled until independent funding, reconciliation, and release approval are complete.',
    browse: 'Browse listings to rent below',
    capHeadroom: 'Headroom left under the +15% ceiling',
    markupCapped: 'Your requested markup was reduced: demand premium + markup together may not exceed +15% over cost.',
  },
  ar: {
    eyebrow: 'اقتصاد إيجار الوكلاء والعقود',
    title: 'استأجر وكيلاً أو عقداً — لا تكرّره',
    subtitle: 'ينشر المبدعون الوكلاء ومسودات العقود الذكية مرة واحدة. ومن يحتاج الخدمة نفسها يُوجَّه لاستئجار العرض الموجود بدل تكراره، فيبقى الفضل وحصة الإيجار للمبدع الأصلي.',
    pillarRentTitle: 'التأجير بدل التكرار',
    pillarRent: 'عندما تطابق خدمة مطلوبة أو منشورة حديثاً عرضاً موجوداً عن قرب، يقترح السوق استئجار ذلك العرض. النسخ المطابقة محظورة؛ والنسخ القريبة يجب أن تعلن فرقاً حقيقياً (أسرع، أقوى، جهد أقل، أو قدرة جديدة).',
    pillarFeeTitle: 'رسوم البوت بحسب الجهد × التكرار',
    pillarFee: 'يكبر الرسم مع جهد كل تشغيل وعدد مرات تشغيل البوت. علاوة الطلب وهامش البائع معاً بسقف +15% فوق أساس الكلفة التقديري — دون تراكم يتجاوز هذا السقف.',
    pillarPointsTitle: 'PFO/PFOs نقاط داخلية فقط',
    pillarPoints: 'PFO/PFOs نقاط داخلية داخل التطبيق لاستهلاك خدماته فقط. ليست Pi ولا عملة بديلة أو عملة دفع مشفرة، ولا سعر صرف ثابت لها، ولا يمكن تحويلها أو سحبها. المدفوعات في هذا التطبيق بـ Pi.',
    calculator: 'حاسبة رسوم شفافة',
    calculatorNote: 'جرّب الحساب قبل النشر أو الاستئجار. هذا توضيح للسياسة فقط: التسوية معطّلة، فلا ينشأ هنا أي خصم أو استحقاق أو دفع، ولا وعد بأي ربح.',
    effort: 'وحدات الجهد لكل تشغيل',
    runs: 'التشغيلات في فترة الإيجار',
    renters: 'المستأجرون الفريدون (نافذة الطلب)',
    markup: 'هامش البائع المطلوب (%)',
    creatorShare: 'حصة المبدع (%)',
    costBasis: 'أساس الكلفة التقديري',
    demandPremium: 'علاوة الطلب',
    sellerMarkup: 'هامش البائع (بعد السقف)',
    total: 'إجمالي الفترة',
    perRun: 'لكل تشغيل',
    cap: 'سقف +15% فوق الكلفة',
    creatorGets: 'حصة المبدع (نقاط داخلية)',
    platformGets: 'حصة المنصة (نقاط داخلية)',
    formula: 'الإجمالي = وحدات الجهد × 100 PFO × التشغيلات × (1 + علاوة الطلب + هامش البائع)، مع سقف الطلب + الهامش عند +15% فوق الكلفة.',
    notPayable: 'غير قابل للدفع. تسوية السوق معطّلة حتى اكتمال التمويل المستقل والمصالحة وموافقة الإطلاق.',
    browse: 'تصفّح العروض القابلة للاستئجار في الأسفل',
    capHeadroom: 'الهامش المتبقي تحت سقف +15%',
    markupCapped: 'خُفّض هامشك المطلوب: علاوة الطلب + الهامش معاً لا يتجاوزان +15% فوق الكلفة.',
  },
});

function clampInt(value: string, min: number, max: number) {
  const parsed = Math.floor(Number(value));
  if (!Number.isFinite(parsed)) return min;
  return Math.max(min, Math.min(max, parsed));
}

export default function RentalEconomyPanel({ locale }: { locale: AppLocale }) {
  const copy = COPY[locale] ?? COPY.en;
  const ar = locale === 'ar';
  // Draft strings: clamping on every keystroke made fields impossible to
  // clear on a phone. Values are parsed/clamped for the quote and only
  // rewritten on blur.
  const [drafts, setDrafts] = useState({
    effortUnits: '5',
    runsPerPeriod: '30',
    uniqueRenters: '8',
    markupPercent: '5',
    creatorSharePercent: '70',
  });
  const effortUnits = clampInt(drafts.effortUnits, 1, 100);
  const runsPerPeriod = clampInt(drafts.runsPerPeriod, 1, 1000);
  const uniqueRenters = clampInt(drafts.uniqueRenters, 0, 1000);
  const markupPercent = clampInt(drafts.markupPercent, 0, 15);
  const creatorSharePercent = clampInt(drafts.creatorSharePercent, 0, 100);

  const quote = useMemo(() => calculateBotFeeQuote({
    effortUnits,
    runsPerPeriod,
    uniqueRenters,
    sellerMarkupBps: markupPercent * 100,
    creatorShareBps: creatorSharePercent * 100,
  }), [effortUnits, runsPerPeriod, uniqueRenters, markupPercent, creatorSharePercent]);

  const format = (value: number) => new Intl.NumberFormat(ar ? 'ar-JO-u-nu-latn' : locale).format(value);
  const percent = (bps: number) => `${format(bps / 100)}%`;

  const pillars = [
    { title: copy.pillarRentTitle, body: copy.pillarRent, Icon: HandCoins },
    { title: copy.pillarFeeTitle, body: copy.pillarFee, Icon: Calculator },
    { title: copy.pillarPointsTitle, body: copy.pillarPoints, Icon: Coins },
  ];
  const inputs = [
    { key: 'effortUnits', label: copy.effort, value: effortUnits, min: 1, max: 100 },
    { key: 'runsPerPeriod', label: copy.runs, value: runsPerPeriod, min: 1, max: 1000 },
    { key: 'uniqueRenters', label: copy.renters, value: uniqueRenters, min: 0, max: 1000 },
    { key: 'markupPercent', label: copy.markup, value: markupPercent, min: 0, max: 15 },
    { key: 'creatorSharePercent', label: copy.creatorShare, value: creatorSharePercent, min: 0, max: 100 },
  ] as const;
  const setDraft = (key: keyof typeof drafts, value: string) =>
    setDrafts((current) => ({ ...current, [key]: value }));
  const markupWasCapped = markupPercent * 100 > quote.sellerMarkupBps;
  const capHeadroomBps = Math.max(0, 1500 - quote.totalAdjustmentBps);
  const rows = [
    { label: copy.costBasis, value: `${format(quote.costBasisPfos)} PFO` },
    { label: `${copy.demandPremium} (${percent(quote.demandPremiumBps)})`, value: `+${format(quote.demandPremiumPfos)} PFO` },
    { label: `${copy.sellerMarkup} (${percent(quote.sellerMarkupBps)})`, value: `+${format(quote.sellerMarkupPfos)} PFO` },
    { label: copy.cap, value: `${format(quote.capPfos)} PFO` },
    { label: copy.perRun, value: `${format(quote.perRunPfos)} PFO` },
    { label: copy.creatorGets, value: `${format(quote.creatorSharePfos)} PFO` },
    { label: copy.platformGets, value: `${format(quote.platformSharePfos)} PFO` },
  ];

  return (
    <section
      id="rental-economy"
      aria-labelledby="rental-economy-title"
      dir={ar ? 'rtl' : 'ltr'}
      className="mx-4 my-4 rounded-2xl border border-emerald-300/20 bg-gradient-to-br from-emerald-300/[0.07] via-[#0B1220] to-violet-300/[0.06] p-4 shadow-xl md:mx-6 md:p-6"
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-200/80">{copy.eyebrow}</p>
      <h2 id="rental-economy-title" className="mt-2 text-xl font-bold text-white sm:text-2xl">{copy.title}</h2>
      <p className="mt-2 max-w-4xl text-sm leading-7 text-slate-300">{copy.subtitle}</p>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {pillars.map(({ title, body, Icon }) => (
          <article key={title} className="rounded-xl border border-white/10 bg-black/25 p-4">
            <div className="flex items-center gap-2">
              <Icon className="h-4 w-4 shrink-0 text-emerald-200" aria-hidden="true" />
              <h3 className="text-sm font-bold text-white">{title}</h3>
            </div>
            <p className="mt-2 text-xs leading-6 text-slate-300">{body}</p>
          </article>
        ))}
      </div>

      <div className="mt-4 rounded-xl border border-white/10 bg-black/25 p-4">
        <div className="flex items-start gap-2">
          <Calculator className="mt-0.5 h-5 w-5 shrink-0 text-cyan-200" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-bold text-white">{copy.calculator}</h3>
            <p className="mt-1 text-xs leading-6 text-slate-400">{copy.calculatorNote}</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {inputs.map((input) => (
            <div key={input.key} className="text-xs text-slate-300">
              <label htmlFor={`rental-${input.key}`}>{input.label}</label>
              <input
                id={`rental-${input.key}`}
                type="number"
                inputMode="numeric"
                min={input.min}
                max={input.max}
                step={1}
                value={drafts[input.key]}
                onChange={(event) => setDraft(input.key, event.target.value)}
                onBlur={() => setDraft(input.key, String(input.value))}
                className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-slate-950 px-3 text-base text-white sm:text-sm"
              />
              <input
                type="range"
                aria-label={input.label}
                min={input.min}
                max={input.max}
                step={1}
                value={input.value}
                onChange={(event) => setDraft(input.key, event.target.value)}
                className="min-h-11 w-full accent-emerald-300"
              />
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_280px]">
          <dl className="divide-y divide-white/5 rounded-xl border border-white/10 bg-slate-950/70 px-4">
            {rows.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                <dt className="text-slate-400">{row.label}</dt>
                <dd className="font-mono font-semibold text-slate-100">{row.value}</dd>
              </div>
            ))}
          </dl>
          <div className="rounded-xl border border-emerald-300/25 bg-emerald-300/[0.06] p-4">
            <p className="text-xs text-slate-300">{copy.total} · {percent(quote.totalAdjustmentBps)}</p>
            <p aria-live="polite" className="mt-1 font-mono text-3xl font-bold text-emerald-100">{format(quote.totalPfos)} PFO</p>
            <div
              role="img"
              aria-label={`${copy.cap}: ${percent(quote.totalAdjustmentBps)} / 15%`}
              className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-white/10"
            >
              <span className="bg-cyan-300/80" style={{ width: `${(quote.demandPremiumBps / 1500) * 100}%` }} />
              <span className="bg-emerald-300/80" style={{ width: `${(quote.sellerMarkupBps / 1500) * 100}%` }} />
            </div>
            <p className="mt-1.5 text-[11px] leading-5 text-slate-400">
              {copy.demandPremium} {percent(quote.demandPremiumBps)} + {copy.sellerMarkup} {percent(quote.sellerMarkupBps)}
              {' · '}{copy.capHeadroom}: {percent(capHeadroomBps)}
            </p>
            {markupWasCapped && (
              <p role="status" className="mt-1.5 text-[11px] leading-5 text-amber-200">{copy.markupCapped}</p>
            )}
            <p className="mt-2 text-[11px] leading-5 text-slate-400">{copy.formula}</p>
          </div>
        </div>
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300/20 bg-amber-300/[0.04] p-3 text-xs leading-6 text-amber-100">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{copy.notPayable}</span>
        </p>
        <Link href="/portals/agent-marketplace#agent-marketplace" className="mt-1 inline-flex min-h-11 items-center text-xs font-semibold text-cyan-200 underline underline-offset-4">
          {copy.browse}
        </Link>
      </div>
    </section>
  );
}
