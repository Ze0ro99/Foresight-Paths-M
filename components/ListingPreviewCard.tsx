'use client';

import type { AppLocale } from '@/lib/types';
import { buildListingPreview } from '@/lib/listing-preview.mjs';
import { ListingIntentBadge } from './ListingIntentSelector';
import type { ListingIntent } from './ListingIntentSelector';

const COPY = {
  ar: {
    heading: 'معاينة قبل النشر — كما ستظهر على الهاتف',
    privateNote: 'خاص: لن يظهر هذا العرض في الكتالوج أبداً. اختر «إيجار» أو «بيع» لمعاينة بطاقة الكتالوج.',
    titlePlaceholder: 'عنوانك العام سيظهر هنا',
    summaryPlaceholder: 'وصفك العام سيظهر هنا (20 حرفاً على الأقل).',
    differentiation: 'ما يميّزه',
    category: 'التصنيف',
    period: 'فترة العرض',
    license: 'الترخيص',
    rentPrice: 'سعر الإيجار المرجعي',
    salePrice: 'نية البيع (سعر مرجعي)',
    algorithmic: 'يُحسب من الجهد عند النشر، بسقف +15% فوق أساس الكلفة',
    sellerCapped: 'سعر بائع، يُخفّض تلقائياً عند تجاوز +15% فوق المرجع',
    creatorShare: 'حصة المبدع',
    missing: 'ينقص البطاقة قبل النشر',
    missingTitle: 'عنوان عام',
    missingSummary: 'وصف من 20 حرفاً',
    missingPrice: 'سعر إيجار صالح',
    missingSalePrice: 'سعر نية بيع صالح',
    missingShare: 'حصة مبدع بين 0 و100',
    complete: 'البطاقة مكتملة للمعاينة.',
    excluded: 'لا تظهر في البطاقة: مهمتك الخاصة واسم الوكيل الداخلي والقالب.',
    disclosure:
      'معاينة نية فقط: التسوية والبيع الفعلي معطّلان، فلا دفع ولا نقل ملكية ولا وعد ربح. PFO/PFOs نقاط داخلية داخل التطبيق فقط وليست Pi.',
  },
  en: {
    heading: 'Pre-publish preview — as it will look on a phone',
    privateNote: 'Private: this listing will never appear in the catalogue. Choose Rent or Sale to preview the catalogue card.',
    titlePlaceholder: 'Your public title will appear here',
    summaryPlaceholder: 'Your public summary will appear here (at least 20 characters).',
    differentiation: 'What differentiates it',
    category: 'Category',
    period: 'Listing period',
    license: 'Licence',
    rentPrice: 'Reference rental price',
    salePrice: 'Sale intent (reference price)',
    algorithmic: 'Computed from effort at publish, capped at +15% over the cost basis',
    sellerCapped: 'Seller price, auto-capped above +15% over the reference',
    creatorShare: 'Creator share',
    missing: 'Still missing before publishing',
    missingTitle: 'a public title',
    missingSummary: 'a 20-character summary',
    missingPrice: 'a valid rental price',
    missingSalePrice: 'a valid sale-intent price',
    missingShare: 'a creator share between 0 and 100',
    complete: 'The card is complete for preview.',
    excluded: 'Never shown on the card: your private mission, internal agent name and template.',
    disclosure:
      'Intent preview only: settlement and any actual sale are disabled, so no payment, ownership transfer or profit promise. PFO/PFOs are internal in-app points only, not Pi.',
  },
} as const;

export type ListingPreviewInput = {
  intent: ListingIntent;
  title: string;
  summary: string;
  differentiation: string;
  categoryLabel: string;
  category: string;
  pricingMode: 'algorithmic' | 'seller';
  pricePfos: string;
  salePricingMode: 'algorithmic' | 'seller';
  salePricePfos: string;
  creatorSharePercent: string;
  billingPeriod: string;
  billingPeriodLabel: string;
  license: string;
  licenseLabel: string;
};

/**
 * Phone-shaped catalogue card preview, fed only by the public publish-form
 * fields. The private mission / agent name / template are never passed in.
 */
export default function ListingPreviewCard({
  locale,
  input,
}: {
  locale: AppLocale;
  input: ListingPreviewInput;
}) {
  const labels = locale === 'ar' ? COPY.ar : COPY.en;
  const preview = buildListingPreview(input);
  const missingLabel = (key: string) =>
    key === 'title'
      ? labels.missingTitle
      : key === 'summary'
        ? labels.missingSummary
        : key === 'pricePfos'
          ? labels.missingPrice
          : key === 'salePricePfos'
            ? labels.missingSalePrice
            : labels.missingShare;
  const priceText = (row: { kind: string; pricePfos: string | null }) =>
    row.kind === 'seller'
      ? row.pricePfos
        ? `${row.pricePfos} PFOs · ${labels.sellerCapped}`
        : '—'
      : labels.algorithmic;
  const rows: Array<[string, string]> = [
    [labels.category, input.categoryLabel],
    [labels.period, input.billingPeriodLabel],
    [labels.license, input.licenseLabel],
    [labels.rentPrice, priceText(preview.rentPrice)],
    ...(preview.salePrice
      ? [[labels.salePrice, priceText(preview.salePrice)] as [string, string]]
      : []),
    [
      labels.creatorShare,
      preview.creatorSharePercent === null ? '—' : `${preview.creatorSharePercent}%`,
    ],
  ];

  return (
    <section
      aria-label={labels.heading}
      data-listing-preview={preview.badgeIntent}
      className="rounded-lg border border-cyan-300/20 bg-cyan-300/[0.03] p-3"
    >
      <p className="text-[11px] font-semibold text-cyan-100">{labels.heading}</p>
      {!preview.visibleInCatalogue ? (
        <p role="status" className="mt-2 text-[11px] leading-5 text-slate-300">
          {labels.privateNote}
        </p>
      ) : (
        <article className="mx-auto mt-2 w-full max-w-[390px] rounded-xl border border-white/10 bg-slate-950/80 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h4 className="min-w-0 break-words font-semibold text-white">
              {preview.title || labels.titlePlaceholder}
            </h4>
            <ListingIntentBadge locale={locale} intent={preview.badgeIntent} />
          </div>
          <p className="mt-1 break-words text-xs leading-5 text-slate-400">
            {preview.summary || labels.summaryPlaceholder}
          </p>
          {preview.differentiation && (
            <p className="mt-2 break-words text-[11px] leading-5 text-emerald-100/90">
              {labels.differentiation}: {preview.differentiation}
            </p>
          )}
          <dl className="mt-3 divide-y divide-white/5">
            {rows.map(([label, value]) => (
              <div
                key={label}
                className="flex items-start justify-between gap-3 py-1.5 text-[11px]"
              >
                <dt className="shrink-0 text-slate-400">{label}</dt>
                <dd className="min-w-0 break-words text-end font-medium text-slate-100">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </article>
      )}
      <p role="status" aria-live="polite" className="mt-2 text-[11px] leading-5 text-slate-300">
        {preview.complete
          ? labels.complete
          : `${labels.missing}: ${preview.missing.map(missingLabel).join(' · ')}`}
      </p>
      <p className="mt-1 text-[10px] leading-4 text-slate-400">{labels.excluded}</p>
      <p className="mt-1 text-[10px] leading-4 text-amber-200/80">{labels.disclosure}</p>
    </section>
  );
}
