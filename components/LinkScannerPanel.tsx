'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Globe, LoaderCircle, LockKeyhole, ScanSearch, ShieldCheck } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import { getLinkScannerCopy } from '@/lib/link-scanner-i18n';
import { estimatePlanEconomics } from '@/lib/plan-economics.mjs';
import PlanEconomicsEstimator from '@/components/PlanEconomicsEstimator';
import { usePiSession } from '@/components/auth/PiSessionProvider';
import { createRetryablePiPaymentCallback } from '@/lib/pi-payment-callbacks.mjs';

type IncompletePiPayment = { identifier?: string; transaction?: { txid?: string } | null; metadata?: Record<string, unknown> | null };
const LINK_INSPECTION_AMOUNT_PI = 0.00003;
const LINK_INSPECTION_AMOUNT_PI_STRING = '0.00003';
const FEE_QUOTE_REFRESH_INTERVAL_MS = 15_000;
const LINK_INSPECTION_MEMO = 'Foresight Paths — Link inspection';
const LINK_INSPECTION_NETWORK = process.env.NEXT_PUBLIC_PI_NETWORK || 'Pi Network';
const LINK_INSPECTION_METADATA = {
  app: process.env.NEXT_PUBLIC_PI_LINK_INSPECTION_APP_KEY ||
    (LINK_INSPECTION_NETWORK === 'Pi Testnet' ? 'foresight-paths-testnet' : 'foresight-paths-mainnet'),
  productKey: 'link-inspection',
  serviceKey: 'link-inspection',
  schemaVersion: 1,
};
function isLinkInspectionPayment(payment: IncompletePiPayment | null): boolean {
  return payment?.metadata?.app === LINK_INSPECTION_METADATA.app &&
    payment.metadata?.productKey === LINK_INSPECTION_METADATA.productKey &&
    payment.metadata?.serviceKey === LINK_INSPECTION_METADATA.serviceKey;
}
type LinkInspectionFeeQuote = {
  status: 'loading' | 'available' | 'unavailable';
  networkFeePi?: string;
  totalUserOutlayPi?: string;
  lastLedger?: string | null;
  estimateBasis?: 'p95' | 'p50' | 'base_fee';
  paymentViable?: boolean;
  quotedAt?: string;
  expiresAtMs?: number;
};
type InspectionReport = {
  status: 'reachable' | 'http_error';
  inspectedAtUtc: string;
  requestedHost: string;
  finalUrl: string;
  httpStatus: number;
  contentType: string;
  redirects: Array<{ statusCode: number; host: string }>;
  transport: { https: boolean };
  securityHeaders: {
    strictTransportSecurity: boolean;
    contentSecurityPolicy: boolean;
    xContentTypeOptions: boolean;
    frameProtection: boolean;
  };
  appSignals: {
    title: string | null;
    description: string | null;
    hasViewport: boolean;
    hasPiSdk: boolean;
    hasPiInit: boolean;
    hasPiAuthenticate: boolean;
    hasPrivacyPolicy: boolean;
  };
  recommendations: string[];
  limitations: string[];
};
type IntegrationBlueprint = {
  title: string;
  priority: 'high' | 'medium' | 'exploratory';
  why: string;
  steps: string[];
};
type AiRoadmap = {
  executiveSummary: string;
  priorityFixes: Array<{ title: string; reason: string; priority: string; steps: string[] }>;
  productIdeas: Array<{ name: string; problem: string; benefit: string; priority: string; complexity: string; features: string[] }>;
  architectureNotes: string[];
  caveats: string[];
};

function buildIntegrationBlueprints(report: InspectionReport, copy: ReturnType<typeof getLinkScannerCopy>): IntegrationBlueprint[] {
  const securityGaps = [
    !report.transport.https ? copy.gapHttps : null,
    !report.securityHeaders.strictTransportSecurity ? copy.gapHsts : null,
    !report.securityHeaders.contentSecurityPolicy ? copy.gapCsp : null,
    !report.securityHeaders.frameProtection ? copy.gapFrame : null,
  ].filter((value): value is string => Boolean(value));
  const product = copy.blueprintProduct;
  const productWhy = product.why.replace('{appName}', report.appSignals.title || report.requestedHost);
  const security = copy.blueprintSecurity;

  return [
    { ...product, why: productWhy, priority: 'medium' },
    {
      ...security,
      why: security.why,
      steps: securityGaps.length ? securityGaps : security.steps,
      priority: securityGaps.length ? 'high' : 'medium',
    },
    { ...copy.blueprintAgents, priority: 'medium' },
    { ...copy.blueprintSoroban, priority: 'exploratory' },
    { ...copy.blueprintPayments, priority: 'exploratory' },
    { ...copy.blueprintEngagement, priority: 'exploratory' },
  ];
}

function StatusLine({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      {ok
        ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
        : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />}
      <span className={ok ? 'text-white/80' : 'text-white/70'}>{label}</span>
    </div>
  );
}

export default function LinkScannerPanel({ locale }: { locale: AppLocale }) {
  const copy = getLinkScannerCopy(locale);
  const { status: piSessionStatus, user: piUser, authenticateWithPi } = usePiSession();
  const hasPiSession = piSessionStatus === 'authenticated';
  const username = piUser?.username ?? '';
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [report, setReport] = useState<InspectionReport | null>(null);
  const [roadmap, setRoadmap] = useState<AiRoadmap | null>(null);
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [ideasError, setIdeasError] = useState('');
  const [feeQuote, setFeeQuote] = useState<LinkInspectionFeeQuote>({ status: 'loading' });
  const [feeQuoteRefreshing, setFeeQuoteRefreshing] = useState(false);
  const [economicsCurrency, setEconomicsCurrency] = useState<'USD' | 'PFO'>('USD');
  const [initialInvestment, setInitialInvestment] = useState('1000');
  const [monthlyFixedCost, setMonthlyFixedCost] = useState('150');
  const [unitPrice, setUnitPrice] = useState('10');
  const [variableCostPerUnit, setVariableCostPerUnit] = useState('3');
  const [expectedMonthlyUnits, setExpectedMonthlyUnits] = useState('100');
  useEffect(() => {
    const onSessionUpdated = (event: Event) => {
      const authenticated = (event as CustomEvent<{ authenticated?: boolean }>).detail?.authenticated;
      if (authenticated !== false) return;
      setReport(null);
      setRoadmap(null);
      setIdeasError('');
      setIdeasBusy(false);
      setMessage('');
    };
    window.addEventListener('foresight:pi-session-updated', onSessionUpdated);
    return () => window.removeEventListener('foresight:pi-session-updated', onSessionUpdated);
  }, []);
  const economics = estimatePlanEconomics({
    currency: economicsCurrency,
    initialInvestment: Number(initialInvestment),
    monthlyFixedCost: Number(monthlyFixedCost),
    unitPrice: Number(unitPrice),
    variableCostPerUnit: Number(variableCostPerUnit),
    expectedMonthlyUnits: Number(expectedMonthlyUnits),
  });


  const loadNetworkFeeQuote = useCallback(async (): Promise<LinkInspectionFeeQuote> => {
    const validPiAmount = (value: unknown): value is string =>
      typeof value === 'string' && /^(?:0|[1-9]\d*)(?:\.\d{1,7})?$/.test(value);
    try {
      const response = await fetch('/api/fees/quote', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountPi: LINK_INSPECTION_AMOUNT_PI_STRING }),
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      const payload = await response.json().catch(() => null) as {
        ok?: boolean;
        networkFee?: {
          status?: string;
          estimatePi?: string | null;
          totalUserOutlayPi?: string | null;
          lastLedger?: string | null;
          estimateBasis?: 'p95' | 'p50' | 'base_fee';
          paymentViable?: boolean;
        };
        quoteFreshness?: {
          quotedAt?: string;
          expiresAt?: string;
          validForSeconds?: number;
        };
      } | null;
      const networkFee = payload?.networkFee;
      const freshness = payload?.quoteFreshness;
      const quotedAtMs = typeof freshness?.quotedAt === 'string' ? Date.parse(freshness.quotedAt) : NaN;
      const expiresAtMs = typeof freshness?.expiresAt === 'string' ? Date.parse(freshness.expiresAt) : NaN;
      const validForSeconds = freshness?.validForSeconds;
      if (
        !response.ok ||
        payload?.ok !== true ||
        networkFee?.status !== 'available' ||
        !validPiAmount(networkFee.estimatePi) ||
        !validPiAmount(networkFee.totalUserOutlayPi) ||
        typeof networkFee.paymentViable !== 'boolean' ||
        !Number.isFinite(quotedAtMs) ||
        !Number.isFinite(expiresAtMs) ||
        quotedAtMs > Date.now() + 5_000 ||
        expiresAtMs <= Date.now() ||
        expiresAtMs <= quotedAtMs ||
        !Number.isSafeInteger(validForSeconds) ||
        validForSeconds! < 5 ||
        validForSeconds! > 60 ||
        expiresAtMs - quotedAtMs > validForSeconds! * 1000 + 1_000
      ) {
        return { status: 'unavailable' };
      }
      return {
        status: 'available',
        networkFeePi: networkFee.estimatePi,
        totalUserOutlayPi: networkFee.totalUserOutlayPi,
        lastLedger: typeof networkFee.lastLedger === 'string' ? networkFee.lastLedger : null,
        estimateBasis: networkFee.estimateBasis,
        paymentViable: networkFee.paymentViable,
        quotedAt: freshness!.quotedAt,
        expiresAtMs,
      };
    } catch {
      return { status: 'unavailable' };
    }
  }, []);

  const refreshNetworkFeeQuote = useCallback(async (): Promise<LinkInspectionFeeQuote> => {
    setFeeQuoteRefreshing(true);
    try {
      const quote = await loadNetworkFeeQuote();
      setFeeQuote(quote);
      return quote;
    } finally {
      setFeeQuoteRefreshing(false);
    }
  }, [loadNetworkFeeQuote]);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    let timer: number | undefined;
    const refresh = async () => {
      if (cancelled || inFlight) return;
      if (document.visibilityState !== 'visible') {
        timer = window.setTimeout(() => { void refresh(); }, FEE_QUOTE_REFRESH_INTERVAL_MS);
        return;
      }
      inFlight = true;
      const quote = await loadNetworkFeeQuote();
      inFlight = false;
      if (cancelled) return;
      setFeeQuote(quote);
      timer = window.setTimeout(() => { void refresh(); }, FEE_QUOTE_REFRESH_INTERVAL_MS);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !inFlight) {
        if (timer) window.clearTimeout(timer);
        void refresh();
      }
    };
    void refresh();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [loadNetworkFeeQuote]);

  const postPiPayment = async (path: string, payload: Record<string, unknown>) => {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) {
      throw new Error(typeof data.error === 'string' ? data.error.slice(0, 240) : copy.inspectFailed);
    }
    return data;
  };

  const runPaidInspection = async (paymentId: string, requestId: string) => {
    const response = await fetch('/api/links/analyze', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: url.trim(), paymentId, requestId }),
      cache: 'no-store',
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.ok !== true) {
      const retryAfter = response.headers.get('retry-after');
      const serverError = typeof payload.error === 'string' ? payload.error.trim().slice(0, 240) : '';
      throw new Error(serverError || copy.inspectFailed + (retryAfter ? copy.retryAfter + retryAfter + ' seconds.' : ''));
    }
    setReport(payload.report as InspectionReport);
    setMessage(locale === 'ar'
      ? 'اكتمل الفحص. تكلفة الاستخدام: 0.00003 Pi.'
      : 'Inspection completed. Usage charge: 0.00003 Pi.');
  };

  const startPaidInspection = async (requestId: string) => {
    const auth = await authenticateWithPi(['username', 'payments']);
    const interrupted = auth.incompletePayment as IncompletePiPayment | null;
    if (interrupted?.identifier && interrupted.transaction?.txid && isLinkInspectionPayment(interrupted)) {
      await postPiPayment('/api/pi/services/link-inspection/complete', {
        paymentId: interrupted.identifier,
        txid: interrupted.transaction.txid,
      });
      await runPaidInspection(interrupted.identifier, requestId);
      return;
    }
    if (interrupted?.identifier && interrupted.transaction?.txid && interrupted.metadata?.planKey === 'monthly-30d') {
      await postPiPayment('/api/pi/subscriptions/complete', {
        paymentId: interrupted.identifier,
        txid: interrupted.transaction.txid,
      });
    }
    if (!window.Pi) throw new Error(copy.piBrowserFirst);

    // Re-quote after Pi authentication and immediately before opening the wallet.
    const currentFeeQuote = await refreshNetworkFeeQuote();
    if (
      currentFeeQuote.status !== 'available' ||
      !currentFeeQuote.expiresAtMs ||
      currentFeeQuote.expiresAtMs <= Date.now()
    ) throw new Error(copy.feeQuoteUnavailable);
    if (currentFeeQuote.paymentViable === false) {
      throw new Error(copy.networkFeeWarning);
    }
    setMessage(locale === 'ar'
      ? 'افتح محفظة Pi لتأكيد دفع 0.00003 Pi لهذا الفحص. سيظهر رسم الشبكة منفصلاً في المحفظة.'
      : 'Confirm the 0.00003 Pi service price in Pi Wallet. The network fee is separate and will be shown by the wallet.');

    await new Promise<void>((resolve, reject) => {
      let finished = false;
      const finish = (callback: () => void) => {
        if (finished) return;
        finished = true;
        callback();
      };

      const approvalCallback = createRetryablePiPaymentCallback(async (paymentId: string) => {
        try {
          await postPiPayment('/api/pi/services/link-inspection/approve', { paymentId });
          setMessage(locale === 'ar'
            ? 'تم اعتماد طلب الدفع خادمياً. أكمل التأكيد في محفظة Pi.'
            : 'Payment approved by the server. Confirm it in Pi Wallet.');
        } catch (error) {
          setMessage(locale === 'ar'
            ? 'تعذّر اعتماد الدفع مؤقتاً؛ سيحاول Pi إكمال الاعتماد مجدداً.'
            : 'Payment approval is temporarily unavailable; Pi will retry the callback.');
          throw error instanceof Error ? error : new Error(copy.inspectFailed);
        }
      });

      const completionCallback = createRetryablePiPaymentCallback(async (paymentId: string, txid: string) => {
        try {
          await postPiPayment('/api/pi/services/link-inspection/complete', { paymentId, txid });
          await runPaidInspection(paymentId, requestId);
          finish(resolve);
        } catch (error) {
          setMessage(locale === 'ar'
            ? 'جارٍ إعادة محاولة إكمال الدفع والتحقق منه؛ لم يُسجّل الفحص نجاحاً بعد.'
            : 'Payment completion or inspection is being retried; no successful report has been recorded yet.');
          throw error instanceof Error ? error : new Error(copy.inspectFailed);
        }
      });

      window.Pi!.createPayment({
        amount: LINK_INSPECTION_AMOUNT_PI,
        memo: LINK_INSPECTION_MEMO,
        metadata: LINK_INSPECTION_METADATA,
      }, {
        onReadyForServerApproval: approvalCallback,
        onReadyForServerCompletion: completionCallback,
        onCancel: () => finish(() => reject(new Error(
          locale === 'ar' ? 'تم إلغاء الدفع؛ لم يتم تنفيذ الفحص.' : 'Payment cancelled; no inspection was performed.'
        ))),
        onError: () => finish(() => reject(new Error(copy.inspectFailed))),
      });
    });
  };

  const inspect = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!hasPiSession || !url.trim() || busy) return;
    setBusy(true);
    setMessage('');
    setReport(null);
    setRoadmap(null);
    setIdeasError('');
    try {
      const preflight = await fetch('/api/links/preflight', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim() }),
        cache: 'no-store',
      });
      const preflightPayload = await preflight.json().catch(() => ({}));
      if (!preflight.ok || preflightPayload.ok !== true) {
        throw new Error(typeof preflightPayload.error === 'string' ? preflightPayload.error : copy.inspectFailed);
      }

      if (!window.crypto?.randomUUID) throw new Error(
        locale === 'ar' ? 'تعذر إنشاء معرّف آمن للفحص على هذا الجهاز.' : 'This device cannot create a secure inspection request ID.'
      );
      const requestId = window.crypto.randomUUID();

      const creditsResponse = await fetch('/api/pi/services/link-inspection/credits', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const creditsPayload = await creditsResponse.json().catch(() => ({}));
      if (!creditsResponse.ok || creditsPayload.ok !== true) {
        throw new Error(typeof creditsPayload.error === 'string' ? creditsPayload.error : copy.inspectFailed);
      }
      const availableCredits = Array.isArray(creditsPayload.credits) ? creditsPayload.credits : [];
      const existingCredit = availableCredits.find((credit: { paymentId?: unknown }) =>
        typeof credit?.paymentId === 'string' && /^[A-Za-z0-9_-]{8,160}$/.test(credit.paymentId)
      );

      if (existingCredit) {
        setMessage(locale === 'ar' ? 'يتم استخدام رصيد فحص مدفوع سابقاً...' : 'Using your previously completed inspection credit...');
        await runPaidInspection(existingCredit.paymentId, requestId);
      } else {
        if (creditsPayload.purchaseEnabled !== true) throw new Error(copy.purchaseUnavailable);
        await startPaidInspection(requestId);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : copy.inspectFailed);
    } finally {
      setBusy(false);
    }
  };

  const generateRoadmap = async () => {
    if (!report || !hasPiSession || ideasBusy) return;
    setIdeasBusy(true);
    setIdeasError('');
    setRoadmap(null);
    try {
      const response = await fetch('/api/links/ideas', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locale,
          report: {
            requestedHost: report.requestedHost,
            status: report.status,
            httpStatus: report.httpStatus,
            transport: report.transport,
            securityHeaders: report.securityHeaders,
            appSignals: report.appSignals,
            recommendations: report.recommendations,
          },
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.ok !== true) {
        const serverError = typeof payload.error === 'string' ? payload.error.trim().slice(0, 240) : '';
        throw new Error(serverError || copy.roadmapFailed);
      }
      setRoadmap(payload.suggestions as AiRoadmap);
    } catch (cause) {
      setIdeasError(cause instanceof Error ? cause.message : copy.roadmapFailed);
    } finally {
      setIdeasBusy(false);
    }
  };

  return (
    <section
      id="link-analyzer"
      aria-labelledby="link-scanner-heading"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="mx-4 my-4 rounded-2xl border border-cyan-400/20 bg-[#0B1220] p-4 shadow-xl md:mx-6 md:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl border border-cyan-300/20 bg-cyan-300/10 p-3 text-cyan-200">
            <ScanSearch className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h2 id="link-scanner-heading" className="text-lg font-bold text-white">{copy.inspectTitle}</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-white/60">{copy.description}</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs text-emerald-200">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />{copy.passiveCheck}
        </span>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <div className="flex items-center gap-2 text-sm text-white/75">
          <LockKeyhole className="h-4 w-4 text-cyan-200" aria-hidden="true" />
          {hasPiSession ? copy.verified + ' ' + username : copy.signInRequired}
        </div>
        {hasPiSession ? <span className="text-xs font-semibold text-emerald-200">{copy.signedIn}</span> : <span className="text-xs text-white/45">{locale === 'ar' ? 'استخدم زر حساب Pi في الشريط العلوي لتسجيل الدخول إلى التطبيق.' : 'Use the Pi account control in the app header to sign in once.'}</span>}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-violet-300/20 bg-violet-300/[0.05] px-3 py-2.5">
        <span className="text-xs text-white/65">{locale === 'ar' ? 'رسوم فحص الرابط لكل استخدام' : 'Link inspection price per use'}</span>
        <strong className="text-sm font-bold tabular-nums text-violet-100">0.00003 Pi</strong>
        <p className="basis-full text-[10px] leading-5 text-white/45">
          {locale === 'ar'
            ? 'كل دفعة تمنح رصيد فحص واحداً. إذا تعذر إكمال الفحص بسبب مشكلة في الهدف أو الخدمة، يُحرَّر الحجز ويبقى الرصيد متاحاً لإعادة المحاولة؛ ولا يعني ذلك استرداد معاملة Pi.'
            : 'Each payment grants one inspection credit. If a target or service issue prevents completion, the reservation is released and the credit remains available for a retry; this does not reverse the Pi payment.'}
        </p>
      </div>
      <form onSubmit={inspect} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="application-url" className="sr-only">{copy.applicationUrl}</label>
        <div className="relative min-w-0 flex-1">
          <Globe className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" aria-hidden="true" />
          <input
            id="application-url"
            type="url"
            inputMode="url"
            autoComplete="url"
            maxLength={2048}
            required
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://your-app.example"
            className="w-full rounded-lg border border-white/15 bg-black/30 py-3 pl-10 pr-3 text-sm text-white outline-none placeholder:text-white/30 focus:border-cyan-300/70"
          />
        </div>
        <button
          type="submit"
          disabled={!hasPiSession || busy || !url.trim()}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ScanSearch className="h-4 w-4" aria-hidden="true" />}
          {busy ? copy.inspecting : copy.inspect}
        </button>
      </form>


      <div className="mt-4 rounded-xl border border-cyan-300/15 bg-cyan-300/[0.035] p-3" aria-live="polite">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <p className="text-[10px] text-white/50">{copy.servicePrice}</p>
            <p className="mt-1 text-sm font-bold text-white">0.00003 Pi</p>
          </div>
          <div>
            <p className="text-[10px] text-white/50">{copy.networkFeeEstimate}</p>
            <p className="mt-1 text-sm font-semibold text-white">
              {feeQuote.status === 'loading' ? copy.feeQuoteLoading : feeQuote.status === 'available' ? feeQuote.networkFeePi + ' Pi' : copy.feeQuoteUnavailable}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-white/50">{copy.estimatedTotal}</p>
            <p className="mt-1 text-sm font-semibold text-white">
              {feeQuote.status === 'available' ? feeQuote.totalUserOutlayPi + ' Pi' : '—'}
            </p>
          </div>
        </div>
        <p className="mt-3 text-[10px] leading-5 text-white/55">{copy.networkFeeNote}</p>
        {feeQuote.status === 'available' && feeQuote.paymentViable === false && (
          <p role="status" className="mt-2 rounded-md border border-amber-300/20 bg-amber-300/5 p-2 text-[10px] leading-relaxed text-amber-100">
            {copy.networkFeeWarning}
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {feeQuote.quotedAt && (
            <p className="text-[10px] text-white/40">
              {copy.feeQuoteUpdatedAt}: {new Date(feeQuote.quotedAt).toLocaleTimeString(locale)}
            </p>
          )}
          <button
            type="button"
            onClick={() => void refreshNetworkFeeQuote()}
            disabled={feeQuoteRefreshing}
            className="rounded-md border border-cyan-200/20 px-2.5 py-1.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-200/5 disabled:opacity-50"
          >
            {feeQuoteRefreshing ? copy.feeQuoteLoading : copy.refreshFeeQuote}
          </button>
        </div>
        {feeQuote.lastLedger && <p className="mt-1 text-[10px] text-white/40">{copy.feeEstimateLedger}: {feeQuote.lastLedger}</p>}
      </div>

      {message && <p role="status" className="mt-3 text-sm text-cyan-100/80">{message}</p>}

      {report && (
        <div className="mt-5 rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wide text-white/45">{copy.result}</p>
              <h3 className="mt-1 truncate font-semibold text-white">{report.appSignals.title || report.requestedHost}</h3>
              {report.appSignals.description && <p className="mt-1 text-xs text-white/55">{report.appSignals.description}</p>}
              <p className="mt-1 truncate text-xs text-white/45">{report.finalUrl}</p>
            </div>
            <span className={'rounded-full px-3 py-1 text-xs font-semibold ' + (report.status === 'reachable' ? 'bg-emerald-400/10 text-emerald-200' : 'bg-amber-400/10 text-amber-200')}>
              HTTP {report.httpStatus} · {report.status === 'reachable' ? copy.reachable : copy.httpError}
            </span>
          </div>

          <div className="grid gap-5 pt-4 lg:grid-cols-2">
            <div className="space-y-2">
              <h4 className="mb-2 text-sm font-bold text-white">{copy.transport}</h4>
              <StatusLine ok={report.transport.https} label={copy.https} />
              <StatusLine ok={report.securityHeaders.strictTransportSecurity} label="Strict-Transport-Security" />
              <StatusLine ok={report.securityHeaders.contentSecurityPolicy} label="Content-Security-Policy" />
              <StatusLine ok={report.securityHeaders.xContentTypeOptions} label="X-Content-Type-Options: nosniff" />
              <StatusLine ok={report.securityHeaders.frameProtection} label={copy.frameProtection} />
              <StatusLine ok={report.appSignals.hasViewport} label={copy.viewport} />
            </div>
            <div className="space-y-2">
              <h4 className="mb-2 text-sm font-bold text-white">{copy.piIndicators}</h4>
              <StatusLine ok={report.appSignals.hasPiSdk} label="Pi SDK script reference" />
              <StatusLine ok={report.appSignals.hasPiInit} label="Pi.init() reference" />
              <StatusLine ok={report.appSignals.hasPiAuthenticate} label="Pi.authenticate() reference" />
              <StatusLine ok={report.appSignals.hasPrivacyPolicy} label={copy.privacyPolicy} />
            </div>
          </div>

          {report.redirects.length > 0 && (
            <p className="mt-4 text-xs text-white/45">{copy.redirects} {report.redirects.map((item) => item.host).join(' → ')}</p>
          )}
          {report.recommendations.length > 0 && (
            <div className="mt-5 border-t border-white/10 pt-4">
              <h4 className="text-sm font-bold text-white">{copy.recommendations}</h4>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-white/65">
                {report.recommendations.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
          )}

          <div className="mt-5 border-t border-white/10 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-white">{locale === 'ar' ? 'تقدير اقتصاديات الخطة' : 'Plan cost / profit / loss estimator'}</h4>
                <p className="mt-1 text-xs text-white/45">{locale === 'ar' ? 'عدّل افتراضاتك للحصول على نقطة التعادل والسيناريوهات. لا توجد أسعار سوقية مباشرة أو عوائد مضمونة.' : 'Edit your assumptions to estimate break-even and scenarios. No live market prices or guaranteed returns.'}</p>
              </div>
              <select aria-label={locale === 'ar' ? 'عملة التقدير' : 'Estimate currency'} value={economicsCurrency} onChange={(event) => setEconomicsCurrency(event.target.value as 'USD' | 'PFO')} className="rounded-lg border border-white/15 bg-[#101827] px-3 py-2 text-xs text-white">
                <option value="USD">USD</option><option value="PFO">PFO</option>
              </select>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {[
                [locale === 'ar' ? 'استثمار تأسيسي' : 'Initial investment', initialInvestment, setInitialInvestment],
                [locale === 'ar' ? 'تكاليف ثابتة شهرية' : 'Monthly fixed costs', monthlyFixedCost, setMonthlyFixedCost],
                [locale === 'ar' ? 'سعر الوحدة / الخدمة' : 'Unit / service price', unitPrice, setUnitPrice],
                [locale === 'ar' ? 'تكلفة متغيرة للوحدة' : 'Variable cost per unit', variableCostPerUnit, setVariableCostPerUnit],
                [locale === 'ar' ? 'وحدات / مبيعات شهرية متوقعة' : 'Expected monthly units / sales', expectedMonthlyUnits, setExpectedMonthlyUnits],
              ].map(([label, value, setter]) => (
                <label key={String(label)} className="block text-xs text-white/65">
                  {String(label)}
                  <input type="number" min="0" max="1000000000" step="any" value={String(value)} onChange={(event) => (setter as (value: string) => void)(event.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-sm text-white" />
                </label>
              ))}
            </div>
            {economics.ok ? (
              <div className="mt-4 rounded-lg border border-emerald-300/15 bg-emerald-300/[0.035] p-3">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    [locale === 'ar' ? 'الإيراد الشهري المتوقع' : 'Expected monthly revenue', economics.base.revenue],
                    [locale === 'ar' ? 'صافي الشهر قبل الاستثمار' : 'Monthly net before investment', economics.base.monthlyNet],
                    [locale === 'ar' ? 'هامش صافي الشهر' : 'Monthly net margin', economics.base.marginPercent === null ? null : economics.base.marginPercent.toFixed(1) + '%'],
                    [locale === 'ar' ? 'تعادل تشغيلي / شهر' : 'Operating break-even units / month', economics.breakEvenMonthlyUnits],
                  ].map(([label, value]) => <div key={String(label)}><p className="text-[10px] text-white/45">{String(label)}</p><p className="mt-1 text-sm font-semibold text-white">{value === null ? '—' : String(value) + (typeof value === 'number' && !String(label).includes('margin') && !String(label).includes('هامش') ? ' ' + economics.currency : '')}</p></div>)}
                </div>
                <h5 className="mt-4 text-xs font-bold text-white">{locale === 'ar' ? 'سيناريوهات حجم المبيعات (50% / 100% / 150%)' : 'Sales-volume scenarios (50% / 100% / 150%)'}</h5>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {economics.scenarios.map((scenario) => <div key={scenario.factor} className="rounded-md border border-white/10 p-2 text-xs"><p className="text-white/45">{Math.round(scenario.factor * 100)}% · {scenario.units} {locale === 'ar' ? 'وحدة' : 'units'}</p><p className="mt-1 font-semibold text-white">{scenario.monthlyNet.toFixed(2)} {economics.currency} / {locale === 'ar' ? 'شهر' : 'month'}</p><p className="mt-1 text-white/55">{locale === 'ar' ? 'استرداد الاستثمار' : 'Payback'}: {scenario.paybackMonths === null ? '—' : scenario.paybackMonths.toFixed(1) + ' ' + (locale === 'ar' ? 'شهر' : 'months')}</p></div>)}
                </div>
                <p className="mt-3 text-[10px] leading-5 text-amber-100/60">{locale === 'ar' ? 'الحسابات مبنية حصراً على الأرقام التي أدخلتها؛ لا تمثل توقعاً للسوق أو ضماناً للربح.' : economics.disclaimer}</p>
              </div>
            ) : <p role="alert" className="mt-3 text-xs text-amber-200">{economics.error}</p>}
          </div>

          <div className="mt-5 border-t border-white/10 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-white">{copy.aiRoadmap}</h4>
                <p className="mt-1 text-xs text-white/45">{copy.aiDisclaimer}</p>
              </div>
              <button
                type="button"
                onClick={() => void generateRoadmap()}
                disabled={!hasPiSession || ideasBusy}
                className="rounded-lg border border-violet-300/30 bg-violet-300/10 px-3 py-2 text-xs font-semibold text-violet-100 disabled:opacity-40"
              >
                {ideasBusy ? copy.generating : copy.generateRoadmap}
              </button>
            </div>
            {ideasError && <p role="alert" className="mt-3 text-xs text-amber-200">{ideasError}</p>}
            {roadmap && (
              <div className="mt-3 space-y-4 rounded-lg border border-violet-300/20 bg-violet-300/[0.04] p-3">
                <p className="text-sm leading-6 text-white/80">{roadmap.executiveSummary}</p>
                <div className="grid gap-3 lg:grid-cols-2">
                  <div>
                    <h5 className="mb-2 text-xs font-bold text-white">{copy.priorityFixes}</h5>
                    {roadmap.priorityFixes.map((item, index) => (
                      <article key={item.title + index} className="mb-2 rounded-md border border-white/10 p-2">
                        <div className="flex items-center justify-between gap-2">
                          <strong className="text-xs text-white">{item.title}</strong>
                          <span className="text-[10px] text-amber-200">{item.priority}</span>
                        </div>
                        <p className="mt-1 text-[11px] leading-5 text-white/60">{item.reason}</p>
                        <ol className="mt-1 list-decimal pl-4 text-[11px] leading-5 text-white/65">
                          {item.steps.map((step, i) => <li key={i}>{step}</li>)}
                        </ol>
                      </article>
                    ))}
                  </div>
                  <div>
                    <h5 className="mb-2 text-xs font-bold text-white">{copy.productIdeas}</h5>
                    {roadmap.productIdeas.map((item, index) => (
                      <article key={item.name + index} className="mb-2 rounded-md border border-white/10 p-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-xs text-white">{item.name}</strong>
                          <span className="text-[10px] text-cyan-200">{item.priority} · {item.complexity}</span>
                        </div>
                        <p className="mt-1 text-[11px] leading-5 text-white/60">{item.problem}</p>
                        <p className="mt-1 text-[11px] leading-5 text-emerald-100/70">{item.benefit}</p>
                        <ul className="mt-1 list-disc pl-4 text-[11px] leading-5 text-white/65">
                          {item.features.map((feature, i) => <li key={i}>{feature}</li>)}
                        </ul>
                      </article>
                    ))}
                  </div>
                </div>
                {roadmap.caveats.length > 0 && (
                  <ul className="list-disc pl-4 text-[11px] leading-5 text-amber-100/70">
                    {roadmap.caveats.map((item, i) => <li key={i}>{item}</li>)}
                  </ul>
                )}
              </div>
            )}
            {roadmap && <PlanEconomicsEstimator locale={locale} />}
          </div>

          <div className="mt-5 border-t border-white/10 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white">{copy.recommendations}</h4>
              <span className="rounded-full border border-white/10 px-2 py-1 text-[10px] text-white/45">{copy.suggestionsOnly}</span>
            </div>
            <p className="mt-1 text-xs leading-5 text-white/45">{copy.blueprintDisclaimer}</p>
            <div className="mt-3 grid gap-3 xl:grid-cols-2">
              {buildIntegrationBlueprints(report, copy).map((blueprint, index) => (
                <article key={blueprint.title} className="rounded-lg border border-white/10 bg-white/[0.025] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="text-sm font-semibold text-white">{index + 1}. {blueprint.title}</h5>
                    <span className={'rounded-full px-2 py-0.5 text-[10px] ' + (blueprint.priority === 'high' ? 'bg-amber-400/10 text-amber-200' : blueprint.priority === 'medium' ? 'bg-cyan-400/10 text-cyan-200' : 'bg-violet-400/10 text-violet-200')}>
                      {blueprint.priority === 'high' ? copy.highPriority : blueprint.priority === 'medium' ? copy.review : copy.exploratory}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-white/55">{blueprint.why}</p>
                  <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs leading-5 text-white/70">
                    {blueprint.steps.map((step) => <li key={step}>{step}</li>)}
                  </ol>
                </article>
              ))}
            </div>
          </div>

          <p className="mt-4 text-xs leading-5 text-white/40">{copy.reportCaveat}</p>
          <a href={report.finalUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs text-cyan-200 underline underline-offset-4">
            <ExternalLink className="h-3 w-3" aria-hidden="true" />{copy.openTarget}
          </a>
        </div>
      )}
    </section>
  );
}
