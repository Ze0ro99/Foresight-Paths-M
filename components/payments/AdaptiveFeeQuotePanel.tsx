'use client';

import { useEffect, useState } from 'react';
import type { AppLocale } from '@/lib/types';

type ServiceQuote = {
  baseAmountPi: string;
  adaptiveFeePi: string;
  totalPayablePi: string;
  effortUnits: number;
  valueRateBps: number;
  effortFeeStroops: string;
  minimumFeeStroops: string;
  quoteOnly: true;
  payable: false;
  chargeable: false;
};

type NetworkFee = {
  status: 'live' | 'fallback';
  source: string;
  estimatedFeePi: string;
  baseFeePi: string | null;
  p50FeePi: string | null;
  p95FeePi: string | null;
  estimateBasis: string;
  lastLedger: string | null;
  ratioPercent: string | null;
  freshness: { quotedAt: string; expiresAt: string; validForSeconds: number } | null;
  walletFinalQuoteRequired: true;
};

type Routing = {
  status: 'recommended' | 'unavailable';
  mode: string;
  recommendation: string | null;
  reasonCode: string;
  networkFeeRatioPercent: string | null;
  automaticExecution: false;
  batchSettlementSupported: false;
};

type Quote = {
  serviceQuote: ServiceQuote;
  networkFee: NetworkFee;
  routing: Routing;
  illustrativeOutlay: { amountPi: string | null; payable: false };
  executionEnabled: false;
  batchSettlementEnabled: false;
};

type QuoteState =
  | { status: 'idle' | 'loading' }
  | { status: 'available'; quote: Quote; requestAmount: string; requestEffort: number }
  | { status: 'unavailable'; message: string };

const COPY: { en: Record<string, string>; ar: Record<string, string> } = {
  en: {
    title: 'Adaptive Pi fee and routing estimator',
    subtitle: 'Exact preview in Pi (7 decimal places). Service and network fees are separate.',
    amount: 'Utility value (Pi)',
    effort: 'Estimated compute effort units',
    effortNote: 'Draft policy adds 0.0000005 Pi per effort unit.',
    loading: 'Updating fee and network quote…',
    base: 'Utility value',
    serviceFee: 'Draft adaptive service fee',
    serviceTotal: 'Draft service total',
    networkFee: 'Estimated Pi network fee',
    combined: 'Illustrative combined outlay',
    ratio: 'Network fee / utility value',
    p95: 'Horizon p95',
    p50: 'Horizon p50',
    baseFee: 'Ledger base fee',
    networkBase: 'Base fee',
    networkP50: 'p50',
    networkP95: 'p95',
    fallback: 'Fallback only — not live',
    lastLedger: 'Horizon ledger',
    expiry: 'Quote expires',
    direct: 'Routing suggestion: individual U2A',
    internal: 'Routing suggestion: existing PFO utility credit or defer',
    noRoute: 'No live routing recommendation',
    directNote: 'Network fee is at or below 5%. This is only a suggestion for one Pi SDK U2A checkout; the Pioneer must confirm it in Pi Browser.',
    internalNote: 'Network fee exceeds 5%. Do not create a separate micro-payment or batch settlement. Reuse an existing PFO utility credit if applicable, or defer the Pi payment.',
    noRouteNote: 'Horizon did not return live fee statistics. The 0.0100000 Pi fallback is for planning only and cannot determine a payment route.',
    estimateOnly: 'Preview only. This quote is not payable, reserved, or charged and creates no Pi transaction, ledger entry, entitlement, or batch.',
    walletFinal: 'Pi Wallet remains authoritative for the final network fee shown immediately before the Pioneer confirms a U2A payment.',
    unchanged: 'This draft formula does not change Link Sentinel or Premium prices and does not enable automatic platform fees.',
    disabled: 'Automatic execution and on-chain batch settlement are disabled.',
    invalid: 'Enter a positive Pi amount with no more than seven decimal places.',
    unavailable: 'The fee estimate is temporarily unavailable. Try again.',
    badge: 'Draft policy',
  },
  ar: {
    title: 'حاسبة رسوم Pi التكيفية وتوجيه الدفع',
    subtitle: 'حساب دقيق بـPi (حتى 7 خانات عشرية). رسوم الخدمة والشبكة منفصلة.',
    amount: 'قيمة المنفعة (Pi)',
    effort: 'وحدات جهد المعالجة التقديرية',
    effortNote: 'سياسة المسودة تضيف 0.0000005 Pi لكل وحدة جهد.',
    loading: 'جارٍ تحديث الرسوم وتقدير الشبكة…',
    base: 'قيمة المنفعة',
    serviceFee: 'رسوم الخدمة التكيفية المقترحة',
    serviceTotal: 'إجمالي الخدمة المقترح',
    networkFee: 'رسم شبكة Pi التقديري',
    combined: 'إجمالي توضيحي شامل التقديرات',
    ratio: 'رسم الشبكة / قيمة المنفعة',
    p95: 'p95 من Horizon',
    p50: 'p50 من Horizon',
    baseFee: 'رسم الدفتر الأساسي',
    networkBase: 'الرسم الأساسي',
    networkP50: 'p50',
    networkP95: 'p95',
    fallback: 'قيمة احتياطية فقط — ليست حية',
    lastLedger: 'دفتر Horizon',
    expiry: 'ينتهي العرض',
    direct: 'اقتراح التوجيه: دفعة U2A فردية',
    internal: 'اقتراح التوجيه: استخدام رصيد PFO القائم أو تأجيل الدفع',
    noRoute: 'لا توجد توصية توجيه حية',
    directNote: 'رسم الشبكة لا يتجاوز 5%. هذا مجرد اقتراح لدفع U2A واحد عبر Pi SDK؛ ويجب أن يؤكده المستخدم داخل Pi Browser.',
    internalNote: 'رسم الشبكة يتجاوز 5%. لا تنشئ دفعة Pi صغيرة منفصلة ولا تسوية مجمعة. استخدم رصيد PFO الداخلي القائم إن انطبق، أو أجّل دفعة Pi.',
    noRouteNote: 'لم تُرجع Horizon إحصاءات رسوم حية. قيمة 0.0100000 Pi الاحتياطية للتخطيط فقط ولا تحدد مسار دفع.',
    estimateOnly: 'معاينة فقط. هذا العرض غير قابل للدفع أو الحجز أو التحصيل، ولا ينشئ معاملة Pi أو قيد دفتر أو استحقاقًا أو دفعة مجمعة.',
    walletFinal: 'محفظة Pi هي المرجع النهائي لرسم الشبكة الذي يظهر قبل تأكيد المستخدم لدفعة U2A.',
    unchanged: 'معادلة المسودة لا تغيّر أسعار Link Sentinel أو Premium ولا تفعّل رسوم منصة تلقائية.',
    disabled: 'التنفيذ التلقائي والتسوية المجمعة على السلسلة معطّلان.',
    invalid: 'أدخل مبلغ Pi موجبًا وبحد أقصى سبع منازل عشرية.',
    unavailable: 'تعذر حساب الرسوم مؤقتًا. حاول مجددًا.',
    badge: 'سياسة مسودة',
  },
};

function validAmount(value: string) {
  return /^(?:0|[1-9]\d*)(?:\.\d{1,7})?$/.test(value) && /[1-9]/.test(value.replace('.', ''));
}

function basisLabel(basis: string, copy: Record<string, string>) {
  if (basis === 'p95') return copy.p95;
  if (basis === 'p50') return copy.p50;
  if (basis === 'base_fee') return copy.baseFee;
  return copy.fallback;
}

export default function AdaptiveFeeQuotePanel({ locale }: { locale: AppLocale }) {
  const copy = locale === 'ar' ? COPY.ar : COPY.en;
  const [amount, setAmount] = useState('0.001');
  const [effortUnits, setEffortUnits] = useState(1);
  const [state, setState] = useState<QuoteState>({ status: 'idle' });

  useEffect(() => {
    if (!validAmount(amount)) return;

    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setState({ status: 'loading' });
      void fetch('/api/quote-and-execute', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
        body: JSON.stringify({
          action: 'quote',
          amountPi: amount,
          utilityActionId: 'wallet.fee-estimate-preview',
          effortUnits,
        }),
      }).then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok || payload?.ok !== true ||
            payload?.quoteOnly !== true || payload?.chargeable !== false ||
            payload?.payable !== false || payload?.executionEnabled !== false ||
            payload?.batchSettlementEnabled !== false ||
            typeof payload?.serviceQuote?.baseAmountPi !== 'string' ||
            typeof payload?.serviceQuote?.adaptiveFeePi !== 'string' ||
            typeof payload?.serviceQuote?.totalPayablePi !== 'string' ||
            !['live', 'fallback'].includes(payload?.networkFee?.status) ||
            typeof payload?.networkFee?.estimatedFeePi !== 'string' ||
            !payload?.routing) {
          throw new Error('quote unavailable');
        }
        if (!cancelled) {
          setState({
            status: 'available',
            requestAmount: amount,
            requestEffort: effortUnits,
            quote: {
              serviceQuote: payload.serviceQuote,
              networkFee: payload.networkFee,
              routing: payload.routing,
              illustrativeOutlay: payload.illustrativeOutlay,
              executionEnabled: false,
              batchSettlementEnabled: false,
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
  }, [amount, effortUnits, copy.unavailable]);

  const number = (value: string | null) => value ? `${value} Pi` : '—';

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

      <div className="mt-4">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="adaptive-fee-effort" className="text-xs font-medium text-slate-300">{copy.effort}</label>
          <output htmlFor="adaptive-fee-effort" className="text-xs font-semibold tabular-nums text-cyan-100">{effortUnits}</output>
        </div>
        <input
          id="adaptive-fee-effort"
          type="range"
          min={0}
          max={20}
          step={1}
          value={effortUnits}
          onChange={(event) => setEffortUnits(Number(event.target.value))}
          className="mt-2 w-full accent-cyan-300"
        />
        <p className="mt-1 text-[10px] text-slate-500">{copy.effortNote}</p>
      </div>

      {!validAmount(amount) && <p className="mt-2 text-xs text-amber-200" role="status">{copy.invalid}</p>}
      {state.status === 'loading' && <p className="mt-3 text-xs text-cyan-100" role="status" aria-live="polite">{copy.loading}</p>}
      {state.status === 'unavailable' && <p className="mt-3 text-xs text-amber-200" role="alert">{state.message}</p>}
      {state.status === 'available' && state.requestAmount === amount && state.requestEffort === effortUnits && (
        <>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5" aria-live="polite">
            <div className="rounded-xl border border-white/10 bg-black/25 p-3">
              <p className="text-[10px] text-slate-400">{copy.base}</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-white">{number(state.quote.serviceQuote.baseAmountPi)}</p>
            </div>
            <div className="rounded-xl border border-cyan-200/15 bg-cyan-200/[0.06] p-3">
              <p className="text-[10px] text-cyan-100/75">{copy.serviceFee}</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-cyan-100">{number(state.quote.serviceQuote.adaptiveFeePi)}</p>
            </div>
            <div className="rounded-xl border border-violet-200/15 bg-violet-200/[0.06] p-3">
              <p className="text-[10px] text-violet-100/75">{copy.serviceTotal}</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-violet-100">{number(state.quote.serviceQuote.totalPayablePi)}</p>
            </div>
            <div className={`rounded-xl border p-3 ${state.quote.networkFee.status === 'live' ? 'border-emerald-200/15 bg-emerald-200/[0.05]' : 'border-amber-200/15 bg-amber-200/[0.05]'}`}>
              <p className="text-[10px] text-slate-300">{copy.networkFee}</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-white">{number(state.quote.networkFee.estimatedFeePi)}</p>
              <p className="mt-1 text-[9px] text-slate-400">{basisLabel(state.quote.networkFee.estimateBasis, copy)}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/25 p-3">
              <p className="text-[10px] text-slate-400">{copy.combined}</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-white">{number(state.quote.illustrativeOutlay.amountPi)}</p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-slate-400">
            <span>{copy.ratio}: <strong className="text-slate-200">{state.quote.networkFee.ratioPercent || '—'}</strong></span>
            {state.quote.networkFee.baseFeePi && <span>{copy.networkBase}: <strong className="text-slate-200">{number(state.quote.networkFee.baseFeePi)}</strong></span>}
            {state.quote.networkFee.p50FeePi && <span>{copy.networkP50}: <strong className="text-slate-200">{number(state.quote.networkFee.p50FeePi)}</strong></span>}
            {state.quote.networkFee.p95FeePi && <span>{copy.networkP95}: <strong className="text-slate-200">{number(state.quote.networkFee.p95FeePi)}</strong></span>}
            <span>{copy.lastLedger}: <strong className="font-mono text-slate-200">{state.quote.networkFee.lastLedger || '—'}</strong></span>
            {state.quote.networkFee.freshness?.expiresAt && (
              <span>{copy.expiry}: <time dateTime={state.quote.networkFee.freshness.expiresAt} className="text-slate-200">{new Date(state.quote.networkFee.freshness.expiresAt).toLocaleTimeString(locale === 'ar' ? 'ar-JO-u-nu-latn' : locale)}</time></span>
            )}
            {state.quote.networkFee.status === 'fallback' && <strong className="text-amber-200">{copy.fallback}</strong>}
          </div>

          <div className="mt-4 rounded-xl border border-cyan-200/10 bg-cyan-200/[0.035] p-3">
            <h3 className="text-xs font-semibold text-cyan-100">
              {state.quote.routing.mode === 'direct_u2a_candidate'
                ? copy.direct
                : state.quote.routing.mode === 'existing_internal_utility_or_defer'
                  ? copy.internal
                  : copy.noRoute}
            </h3>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-300">
              {state.quote.routing.mode === 'direct_u2a_candidate'
                ? copy.directNote
                : state.quote.routing.mode === 'existing_internal_utility_or_defer'
                  ? copy.internalNote
                  : copy.noRouteNote}
            </p>
          </div>
        </>
      )}

      <div id="adaptive-fee-disclaimer" className="mt-4 space-y-1 rounded-xl border border-amber-200/10 bg-amber-200/[0.035] p-3 text-[10px] leading-relaxed text-slate-300">
        <p>{copy.estimateOnly}</p>
        <p>{copy.walletFinal}</p>
        <p>{copy.unchanged}</p>
        <p>{copy.disabled}</p>
      </div>
    </section>
  );
}
