'use client';

import type { AppLocale } from '@/lib/types';
import { LISTING_INTENTS, describeListingIntent } from '@/lib/listing-intent.mjs';

export type ListingIntent = 'private' | 'rent' | 'sale';

const COPY = {
  ar: {
    private: 'خاص',
    rent: 'إيجار',
    sale: 'بيع',
    rent_and_sale: 'إيجار + نية بيع',
    privateHint: 'يبقى لك فقط ولا يُنشر في السوق.',
    rentHint: 'يُنشر كعرض إيجار للمعاينة.',
    saleHint: 'يُنشر مع نية بيع مسجّلة على العرض.',
    disclosure:
      'هذا الخيار تصنيف ونية نشر فقط: التسوية والبيع الفعلي معطّلان خلف بوابات إطلاق، فلا دفع ولا نقل ملكية ولا وعد ربح. PFO/PFOs نقاط داخلية داخل التطبيق فقط وليست Pi. أي سعر مرجعي محدود بسقف +15% فوق أساس التكلفة التقديري (علاوة الطلب وزيادة البائع معاً)، والنشر يمرّ بحماية الأصالة ضد النسخ.',
  },
  en: {
    private: 'Private',
    rent: 'Rent',
    sale: 'Sale',
    rent_and_sale: 'Rent + sale intent',
    privateHint: 'Stays yours only; not published to the marketplace.',
    rentHint: 'Published as a rental listing for preview.',
    saleHint: 'Published with a sale intent recorded on the listing.',
    disclosure:
      'This choice is a classification / publishing intent only: settlement and any actual sale stay disabled behind release gates, so there is no payment, ownership transfer or profit promise. PFO/PFOs are internal in-app points only, not Pi. Any reference price is capped at +15% over the estimated cost basis (demand premium and seller markup combined), and publishing passes the anti-copy originality guard.',
  },
} as const;

function copy(locale: AppLocale) {
  return locale === 'ar' ? COPY.ar : COPY.en;
}

export function listingIntentLabel(locale: AppLocale, intent: string): string {
  const labels = copy(locale);
  return (labels as Record<string, string>)[intent] ?? intent;
}

export function ListingIntentBadge({ locale, intent }: { locale: AppLocale; intent: string }) {
  const tone = intent === 'private'
    ? 'border-white/15 text-slate-300'
    : intent === 'sale' || intent === 'rent_and_sale'
      ? 'border-amber-300/30 text-amber-100'
      : 'border-emerald-300/30 text-emerald-100';
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${tone}`}>
      {listingIntentLabel(locale, intent)}
    </span>
  );
}

/**
 * Sell / rent / private choice for one agent or contract draft. The same
 * honest disclosure is shown wherever the choice is offered.
 */
export default function ListingIntentSelector({
  locale,
  name,
  label,
  value,
  onChange,
  disabled = false,
}: {
  locale: AppLocale;
  name: string;
  label: string;
  value: ListingIntent;
  onChange: (intent: ListingIntent) => void;
  disabled?: boolean;
}) {
  const labels = copy(locale);
  const described = describeListingIntent(value);
  const disclosureId = `${name}-disclosure`;
  const hintFor = (intent: ListingIntent) =>
    intent === 'private' ? labels.privateHint : intent === 'sale' ? labels.saleHint : labels.rentHint;
  return (
    <fieldset className="rounded-lg border border-white/10 bg-black/20 p-3">
      <legend className="px-1 text-xs font-semibold text-slate-200">{label}</legend>
      {/* Phone first: one full-width, clearly tappable row per choice with
          its meaning inline; three columns only when there is room. */}
      <div
        className="grid grid-cols-1 gap-2 sm:grid-cols-3"
        role="radiogroup"
        aria-label={label}
        aria-describedby={disclosureId}
      >
        {(LISTING_INTENTS as readonly ListingIntent[]).map((intent) => (
          <label
            key={intent}
            className={`flex min-h-11 cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 focus-within:ring-2 focus-within:ring-violet-300/70 ${
              value === intent
                ? 'border-violet-300/50 bg-violet-300/15 text-white'
                : 'border-white/10 text-slate-300'
            } ${disabled ? 'cursor-not-allowed opacity-40' : ''}`}
          >
            <input
              type="radio"
              name={name}
              value={intent}
              checked={value === intent}
              disabled={disabled}
              onChange={() => onChange(intent)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-violet-400"
            />
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-5">{labels[intent]}</span>
              <span className="block text-[11px] leading-4 text-slate-400">{hintFor(intent)}</span>
            </span>
          </label>
        ))}
      </div>
      <p
        id={disclosureId}
        className="mt-2 text-[11px] leading-5 text-amber-200/80"
        data-settlement={described.settlement}
      >
        {labels.disclosure}
      </p>
    </fieldset>
  );
}
