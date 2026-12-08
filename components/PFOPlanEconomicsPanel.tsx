'use client';

import { useMemo, useState } from 'react';
import type { AppLocale } from '@/lib/types';
import { computePlanEconomics } from '@/lib/workspace-economics.mjs';

type Inputs = {
  units: string;
  revenuePerUnitPfos: string;
  fixedCostPfos: string;
  variableCostPerUnitPfos: string;
};

const COPY = {
  en: {
    title: 'PFO plan budget and unit economics',
    subtitle: 'Estimate internal application-point economics alongside the separate Pi cash-flow calculator. These inputs are assumptions, not wallet balances or cash value.',
    units: 'Expected deliverable units',
    revenue: 'Expected revenue per unit (PFOs)',
    fixed: 'Fixed setup cost (PFOs)',
    variable: 'Variable cost per unit (PFOs)',
    gross: 'Projected gross revenue',
    costs: 'Projected total cost',
    result: 'Projected profit / loss',
    margin: 'Gross margin',
    return: 'Return on cost',
    breakEven: 'Break-even units',
    unavailable: 'Unavailable',
    invalid: 'Enter whole-number, non-negative PFO assumptions and at least one unit.',
    positive: 'Positive projection',
    negative: 'Projected loss',
    even: 'Break-even projection',
    note: 'PFOs are internal application points. This calculator does not convert PFO to Pi or fiat, read wallets, reserve or deduct points, create an order, or promise a return.',
    agents: 'Suggested agent roles',
    roles: [
      ['Research and evidence agent', 'Check customer need, demand evidence, and measurable acceptance criteria.'],
      ['Finance and unit-economics agent', 'Review price, variable and fixed costs, downside assumptions, and break-even.'],
      ['Builder and test agent', 'Turn the reviewed plan into milestones, bounded tasks, and acceptance tests.'],
      ['Security and release reviewer', 'Check permissions, data handling, secrets, rollout, and rollback.'],
    ],
  },
  ar: {
    title: 'ميزانية خطة PFO واقتصاديات الوحدة',
    subtitle: 'قدّر اقتصاديات نقاط التطبيق الداخلية إلى جانب حاسبة التدفقات النقدية المنفصلة بعملة Pi. الأرقام افتراضات وليست أرصدة محفظة أو قيمة نقدية.',
    units: 'عدد الوحدات المتوقع تسليمها',
    revenue: 'الإيراد المتوقع لكل وحدة (PFO)',
    fixed: 'تكلفة التأسيس الثابتة (PFO)',
    variable: 'التكلفة المتغيرة لكل وحدة (PFO)',
    gross: 'إجمالي الإيراد المتوقع',
    costs: 'إجمالي التكلفة المتوقعة',
    result: 'الربح / الخسارة المتوقعة',
    margin: 'هامش الربح الإجمالي',
    return: 'العائد على التكلفة',
    breakEven: 'وحدات التعادل',
    unavailable: 'غير متاح',
    invalid: 'أدخل افتراضات PFO كأعداد صحيحة غير سالبة، مع وحدة واحدة على الأقل.',
    positive: 'توقع إيجابي',
    negative: 'خسارة متوقعة',
    even: 'توقع تعادل',
    note: 'PFO نقاط داخلية للتطبيق. لا تحوّل الحاسبة PFO إلى Pi أو نقد، ولا تقرأ المحافظ أو تحجز النقاط أو تخصمها أو تنشئ طلباً أو تضمن عائداً.',
    agents: 'أدوار الوكلاء المقترحة',
    roles: [
      ['وكيل البحث والأدلة', 'التحقق من حاجة العميل وأدلة الطلب ومعايير القبول القابلة للقياس.'],
      ['وكيل المالية واقتصاديات الوحدة', 'مراجعة السعر والتكاليف الثابتة والمتغيرة والسيناريوهات السلبية ونقطة التعادل.'],
      ['وكيل البناء والاختبار', 'تحويل الخطة التي تمت مراجعتها إلى مراحل ومهام محددة واختبارات قبول.'],
      ['مراجع الأمن والإصدار', 'مراجعة الصلاحيات ومعالجة البيانات والأسرار والنشر والتراجع.'],
    ],
  },
} as const;

export default function PFOPlanEconomicsPanel({ locale }: { locale: AppLocale }) {
  const ar = locale === 'ar';
  const copy = ar ? COPY.ar : COPY.en;
  const [inputs, setInputs] = useState<Inputs>({
    units: '1',
    revenuePerUnitPfos: '0',
    fixedCostPfos: '0',
    variableCostPerUnitPfos: '0',
  });
  const parsed = useMemo(() => {
    try {
      return {
        result: computePlanEconomics({
          units: Number(inputs.units),
          revenuePerUnitPfos: Number(inputs.revenuePerUnitPfos),
          fixedCostPfos: Number(inputs.fixedCostPfos),
          variableCostPerUnitPfos: Number(inputs.variableCostPerUnitPfos),
        }),
        error: false,
      };
    } catch {
      return { result: null, error: true };
    }
  }, [inputs]);
  const format = (value: number | null) => value === null
    ? copy.unavailable
    : new Intl.NumberFormat(ar ? 'ar' : 'en-US', { maximumFractionDigits: 1 }).format(value);

  const fields: Array<{ key: keyof Inputs; label: string; min: number; max: number }> = [
    { key: 'units', label: copy.units, min: 1, max: 1_000_000 },
    { key: 'revenuePerUnitPfos', label: copy.revenue, min: 0, max: Number.MAX_SAFE_INTEGER },
    { key: 'fixedCostPfos', label: copy.fixed, min: 0, max: Number.MAX_SAFE_INTEGER },
    { key: 'variableCostPerUnitPfos', label: copy.variable, min: 0, max: Number.MAX_SAFE_INTEGER },
  ];

  const metrics = parsed.result ? [
    [copy.gross, format(parsed.result.revenuePfos)],
    [copy.costs, format(parsed.result.totalCostPfos)],
    [copy.result, format(parsed.result.projectedProfitPfos)],
    [copy.margin, parsed.result.grossMarginPct === null ? copy.unavailable : format(parsed.result.grossMarginPct) + '%'],
    [copy.return, parsed.result.returnOnCostPct === null ? copy.unavailable : format(parsed.result.returnOnCostPct) + '%'],
    [copy.breakEven, parsed.result.breakEvenUnits === null ? copy.unavailable : format(parsed.result.breakEvenUnits)],
  ] as Array<[string,string]> : [];

  const summaryTone = parsed.result?.assessment === 'positive'
    ? 'text-emerald-300'
    : parsed.result?.assessment === 'negative'
      ? 'text-rose-300'
      : 'text-amber-200';
  const assessmentText = parsed.result
    ? parsed.result.assessment === 'positive' ? copy.positive : parsed.result.assessment === 'negative' ? copy.negative : copy.even
    : '';

  return (
    <section id="pfo-plan-economics" dir={ar ? 'rtl' : 'ltr'} className="mx-4 my-4 rounded-xl border border-violet-300/20 bg-[#0C101C] p-4 md:mx-6 md:p-5">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-white">{copy.title}</h2>
        <p className="mt-1 max-w-4xl text-xs leading-6 text-slate-400">{copy.subtitle}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {fields.map((field) => (
          <label key={field.key} className="block text-xs text-slate-300">
            <span className="mb-1.5 block">{field.label}</span>
            <input
              type="number"
              inputMode="numeric"
              min={field.min}
              max={field.max}
              step={1}
              value={inputs[field.key]}
              onChange={(event) => setInputs((current) => ({ ...current, [field.key]: event.target.value }))}
              className="w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300/60"
            />
          </label>
        ))}
      </div>
      {parsed.error || !parsed.result ? (
        <p role="alert" className="mt-3 text-xs text-amber-200">{copy.invalid}</p>
      ) : (
        <>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3" aria-live="polite">
            {metrics.map(([label, value]) => (
              <div key={label} className="rounded-lg border border-white/10 bg-white/[0.035] p-3">
                <p className="text-[10px] text-white/50">{label}</p>
                <p className="mt-1 text-sm font-bold tabular-nums text-white">{value} <span className="text-[10px] font-medium text-violet-200">PFO</span></p>
              </div>
            ))}
          </div>
          <p className={'mt-3 text-xs font-semibold ' + summaryTone}>{assessmentText}</p>
        </>
      )}
      <p className="mt-3 rounded-lg border border-amber-300/15 bg-amber-300/[0.04] p-3 text-[11px] leading-5 text-amber-100/80">{copy.note}</p>
      <div className="mt-4 border-t border-white/10 pt-4">
        <h3 className="text-sm font-semibold text-white">{copy.agents}</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {copy.roles.map(([title, description]) => (
            <article key={title} className="rounded-lg border border-white/10 bg-black/20 p-3">
              <h4 className="text-xs font-semibold text-violet-100">{title}</h4>
              <p className="mt-1 text-[11px] leading-5 text-slate-400">{description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
