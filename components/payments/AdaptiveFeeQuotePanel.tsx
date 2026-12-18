'use client';

import { useEffect, useState } from 'react';
import type { AppLocale } from '@/lib/types';

type Quote = {
  baseAmountPi: string;
  adaptiveFeePi: string;
  totalPayablePi: string;
  effortUnits: number;
  networkFeeIncluded: false;
  quoteOnly: true;
  chargeable: false;
  note: string;
};

type QuoteState =
  | { status: 'idle' | 'loading' }
  | { status: 'available'; quote: Quote; requestAmount: string }
  | { status: 'unavailable'; message: string };

const COPY: { en: Record<string, string>; ar: Record<string, string> } = {
  en: {
    title: 'Adaptive Pi fee estimator',
    subtitle: 'Preview the proposed service-fee formula using exact seven-decimal Pi precision.',
    amount: 'Service value (Pi)',
    loading: 'Updating quote…',
    base: 'Service value',
    fee: 'Estimated adaptive service fee',
    total: 'Estimated total',
    estimateOnly: 'Estimator only — this quote is not payable, is not reserved and will not trigger a Pi transaction.',
    excludesNetwork: 'Pi network fees are separate and are calculated by Pi Wallet.',
    unchanged: 'This preview does not change current Link Sentinel or Premium pricing.',
    invalid: 'Enter a positive Pi amount with no more than seven decimal places.',
    unavailable: 'The fee estimate is temporarily unavailable. Try again.',
    badge: 'Draft policy',
  },
  ar: {
    title: 'حاسبة رسوم Pi التكيفية',
    subtitle: 'معاينة معادلة رسوم الخدمة المقترحة بدقة تصل إلى سبع منازل عشرية.',
    amount: 'قيمة الخدمة (Pi)',
    loading: 'يتم تحديث عرض السعر…',
    base: 'قيمة الخدمة',
    fee: 'رسوم الخدمة التكيفية التقديرية',
    total: 'الإجمالي التقديري',
    estimateOnly: 'هذه حاسبة استرشادية فقط؛ لا يمكن الدفع بهذا العرض ولا يحجز رصيدًا ولا ينفذ معاملة Pi.',
    excludesNetwork: 'رسوم شبكة Pi منفصلة وتُحسب داخل محفظة Pi.',
    unchanged: 'هذه المعاينة لا تغيّر أسعار Link Sentinel أو اشتراك Premium الحالية.',
    invalid: 'أدخل مبلغ Pi موجبًا وبحد أقصى سبع منازل عشرية.',
    unavailable: 'تعذر حساب الرسوم مؤقتًا. حاول مجددًا.',
    badge: 'سياسة مسودة',
  },
};

function validAmount(value: string) {
  return /^(?:0|[1-9]\d*)(?:\.\d{1,7})?$/.test(value) && /[1-9]/.test(value.replace('.', ''));
}

export default function AdaptiveFeeQuotePanel({ locale }: { locale: AppLocale }) {
  const copy = locale === 'ar' ? COPY.ar : COPY.en;
  const [amount, setAmount] = useState('0.001');
  const [state, setState] = useState<QuoteState>({ status: 'idle' });

  useEffect(() => {
    if (!validAmount(amount)) return;

    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setState({ status: 'loading' });
      void fetch('/api/payments/quote', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
        body: JSON.stringify({
          amount,
          utilityActionId: 'wallet.fee-estimate-preview',
          effortUnits: 1,
        }),
      }).then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok || payload?.ok !== true || payload?.chargeable !== false ||
            payload?.payable !== false || payload?.quoteOnly !== true ||
            typeof payload?.baseAmountPi !== 'string' ||
            typeof payload?.adaptiveFeePi !== 'string' ||
            typeof payload?.totalPayablePi !== 'string') {
          throw new Error('quote unavailable');
        }
        if (!cancelled) {
          setState({
            status: 'available',
            requestAmount: amount,
            quote: {
              baseAmountPi: payload.baseAmountPi,
              adaptiveFeePi: payload.adaptiveFeePi,
              totalPayablePi: payload.totalPayablePi,
              effortUnits: payload.effortUnits,
              networkFeeIncluded: false,
              quoteOnly: true,
              chargeable: false,
              note: typeof payload.note === 'string' ? payload.note : '',
            },
          });
        }
      }).catch(() => {
        if (!cancelled && !controller.signal.aborted) {
          setState({ status: 'unavailable', message: copy.unavailable });
        }
      });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [amount, copy.unavailable]);

  const number = (value: string) => `${value} Pi`;

  return (
    <section className="mt-4 rounded-2xl border border-cyan-200/15 bg-gradient-to-br from-cyan-950/35 via-black/35 to-violet-950/20 p-4 sm:p-5" aria-labelledby="adaptive-fee-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="adaptive-fee-title" className="text-base font-semibold text-white">{copy.title}</h2>
          <p className="mt-1 text-xs text-slate-400">{copy.subtitle}</p>
        </div>
        <span className="rounded-full border border-violet-200/20 bg-violet-200/10 px-2.5 py-1 text-[10px] font-semibold text-violet-100">{copy.badge}</span>
      </div>

      <label htmlFor="adaptive-fee-amount" className="mt-4 block text-xs font-medium text-slate-300">{copy.amount}</label>
      <input
        id="adaptive-fee-amount"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        maxLength={28}
        value={amount}
        onChange={(event) => setAmount(event.target.value.trim())}
        aria-describedby="adaptive-fee-disclaimer"
        className="mt-2 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-3 text-sm text-white outline-none transition focus:border-cyan-300/60 focus:ring-2 focus:ring-cyan-300/15"
        placeholder="0.001"
      />

      {!validAmount(amount) && <p className="mt-2 text-xs text-amber-200" role="status">{copy.invalid}</p>}
      {state.status === 'loading' && <p className="mt-3 text-xs text-cyan-100" role="status" aria-live="polite">{copy.loading}</p>}
      {state.status === 'unavailable' && <p className="mt-3 text-xs text-amber-200" role="alert">{state.message}</p>}
      {state.status === 'available' && state.requestAmount === amount && (
        <div className="mt-4 grid gap-2 sm:grid-cols-3" aria-live="polite">
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="text-[10px] text-slate-400">{copy.base}</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-white">{number(state.quote.baseAmountPi)}</p>
          </div>
          <div className="rounded-xl border border-cyan-200/15 bg-cyan-200/[0.06] p-3">
            <p className="text-[10px] text-cyan-100/75">{copy.fee}</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-cyan-100">{number(state.quote.adaptiveFeePi)}</p>
          </div>
          <div className="rounded-xl border border-violet-200/15 bg-violet-200/[0.06] p-3">
            <p className="text-[10px] text-violet-100/75">{copy.total}</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-violet-100">{number(state.quote.totalPayablePi)}</p>
          </div>
        </div>
      )}

      <div id="adaptive-fee-disclaimer" className="mt-4 space-y-1 rounded-xl border border-amber-200/10 bg-amber-200/[0.035] p-3 text-[10px] leading-relaxed text-slate-300">
        <p>{copy.estimateOnly}</p>
        <p>{copy.excludesNetwork}</p>
        <p>{copy.unchanged}</p>
      </div>
    </section>
  );
}
