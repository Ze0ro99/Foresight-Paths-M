'use client';

import { isRtlLocale } from '@/lib/i18n';

import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';

import { useCallback, useEffect, useState } from 'react';
import { usePiSession } from '@/components/auth/PiSessionProvider';
import type { AppLocale } from '@/lib/types';
import { PORTAL_WIDGET_COPY, resolvePortalLocale } from '@/lib/portal-widget-i18n';
import { createRetryablePiPaymentCallback } from '@/lib/pi-payment-callbacks.mjs';

type PaymentRecord = {
  identifier?: string;
  transaction?: { txid?: string } | null;
  metadata?: Record<string, unknown> | null;
};

type PaymentEntitlement = {
  authenticated?: boolean;
  active?: boolean;
  status?: string;
  source?: string | null;
  expiresAt?: string | null;
  paymentsReady?: boolean;
  subscriptionsMaintenance?: boolean;
  subscriptionSalesState?: string;
  features?: string[];
};

type NetworkFeeQuote = {
  status: 'loading' | 'available' | 'unavailable';
  estimatePi?: string;
  totalUserOutlayPi?: string;
  paymentViable?: boolean;
  lastLedger?: string | null;
  estimateBasis?: 'p95' | 'p50' | 'base_fee';
  quotedAt?: string;
};

type Props = { locale: AppLocale };

const PLAN_AMOUNT_PI = '0.0001';
const NETWORK_FEE_REFRESH_INTERVAL_MS = 15_000;
const PLAN_AMOUNT = Number(PLAN_AMOUNT_PI);
const PLAN_MEMO = 'Foresight Paths Premium — 30 days';
const PLAN_METADATA = {
  app: 'foresight-paths-mainnet',
  planKey: 'monthly-30d',
  durationDays: 30,
  schemaVersion: 1,
};

const DATE_LOCALE: Record<AppLocale, string> = withLocaleTreeFallback({
  en: 'en-US',
  ar: 'ar',
  fr: 'fr-FR',
  id: 'id-ID',
  vi: 'vi-VN',
});

export default function PiMonthlySubscriptionPanel({ locale }: Props) {
  const language = resolvePortalLocale(locale);
  const copy = PORTAL_WIDGET_COPY[language].membership;
  const { status: piSessionStatus, authenticateWithPi } = usePiSession();
  const [state, setState] = useState<PaymentEntitlement | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(true);
  const [networkFeeQuote, setNetworkFeeQuote] = useState<NetworkFeeQuote>({ status: 'loading' });

  const loadNetworkFeeQuote = useCallback(async (): Promise<NetworkFeeQuote> => {
    try {
      const response = await fetch('/api/fees/quote', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountPi: PLAN_AMOUNT_PI }),
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      const payload = await response.json().catch(() => null) as {
        ok?: boolean;
        networkFee?: {
          status?: string;
          estimatePi?: string | null;
          totalUserOutlayPi?: string | null;
          paymentViable?: boolean;
          lastLedger?: string | null;
          estimateBasis?: 'p95' | 'p50' | 'base_fee';
        };
        quoteFreshness?: { quotedAt?: string; expiresAt?: string; validForSeconds?: number };
      } | null;
      const estimatePi = payload?.networkFee?.estimatePi;
      const totalUserOutlayPi = payload?.networkFee?.totalUserOutlayPi;
      const paymentViable = payload?.networkFee?.paymentViable;
      const freshness = payload?.quoteFreshness;
      const quotedAtMs = typeof freshness?.quotedAt === 'string' ? Date.parse(freshness.quotedAt) : NaN;
      const expiresAtMs = typeof freshness?.expiresAt === 'string' ? Date.parse(freshness.expiresAt) : NaN;
      const validForSeconds = freshness?.validForSeconds;
      const validPiAmount = (value: unknown): value is string =>
        typeof value === 'string' && /^(?:0|[1-9]\d*)(?:\.\d{1,7})?$/.test(value);
      if (
        !response.ok ||
        payload?.ok !== true ||
        payload.networkFee?.status !== 'available' ||
        !validPiAmount(estimatePi) ||
        !validPiAmount(totalUserOutlayPi) ||
        typeof paymentViable !== 'boolean' ||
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
        estimatePi,
        totalUserOutlayPi,
        paymentViable,
        lastLedger: typeof payload.networkFee.lastLedger === 'string'
          ? payload.networkFee.lastLedger
          : null,
        estimateBasis: payload.networkFee.estimateBasis,
        quotedAt: freshness!.quotedAt,
      };
    } catch {
      return { status: 'unavailable' };
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    const refreshQuote = async () => {
      if (cancelled || inFlight || document.visibilityState !== 'visible') return;
      inFlight = true;
      const quote = await loadNetworkFeeQuote();
      inFlight = false;
      if (!cancelled) setNetworkFeeQuote(quote);
    };
    void refreshQuote();
    const timer = window.setInterval(() => { void refreshQuote(); }, NETWORK_FEE_REFRESH_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void refreshQuote();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [loadNetworkFeeQuote]);

  const refresh = useCallback(async (): Promise<PaymentEntitlement | null> => {
    setRefreshing(true);
    try {
      const response = await fetch('/api/pi/subscriptions/status', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const payload = await response.json().catch(() => ({})) as PaymentEntitlement;
      setState(payload);
      if (response.status === 401 || response.ok) window.dispatchEvent(new Event('foresight:entitlement-updated'));
      if (!response.ok && response.status !== 401) setError(copy.statusUnavailable);
      else setError('');
      return payload;
    } catch {
      setError(copy.connectionUnavailable);
      return null;
    } finally {
      setRefreshing(false);
    }
  }, [copy.connectionUnavailable, copy.statusUnavailable]);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => { void refresh(); }, 0);
    const onSessionUpdated = () => { void refresh(); };
    window.addEventListener('foresight:pi-session-updated', onSessionUpdated);
    return () => {
      window.clearTimeout(initialRefresh);
      window.removeEventListener('foresight:pi-session-updated', onSessionUpdated);
    };
  }, [refresh]);

  async function postPayment(path: string, payload: Record<string, unknown>) {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) throw new Error(copy.paymentFailed);
    return data;
  }

  async function completeInterruptedPayment(payment: PaymentRecord) {
    const paymentId = payment.identifier;
    const txid = payment.transaction?.txid;
    if (!paymentId || !txid) throw new Error(copy.previousIncomplete);
    await postPayment('/api/pi/subscriptions/complete', { paymentId, txid });
    setMessage(copy.previousReconciled);
    await refresh();
  }

  async function authenticatePiSession(): Promise<{ recoveredIncomplete: boolean }> {
    const auth = await authenticateWithPi(['username', 'payments']);
    const interrupted = auth.incompletePayment as PaymentRecord | null;
    if (interrupted?.metadata?.planKey === 'monthly-30d') {
      // A known incomplete Premium payment must never be ignored just because
      // Pi has not attached its transaction ID yet. Block a new charge until
      // the original payment can be completed or reconciled.
      if (!interrupted.identifier) throw new Error(copy.previousIncomplete);
      await completeInterruptedPayment(interrupted);
      return { recoveredIncomplete: true };
    }
    return { recoveredIncomplete: false };
  }

  async function buyMonthlyPass() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const renewalRequested = active;
      const { recoveredIncomplete } = await authenticatePiSession();
      const current = await refresh();
      if (current?.authenticated !== true || current.status === 'ledger_unavailable') {
        throw new Error(copy.statusUnavailable);
      }
      if (current.subscriptionsMaintenance === true) {
        throw new Error(language === 'ar'
          ? 'مبيعات الاشتراك الشهري متوقفة مؤقتاً للصيانة. تبقى الاستحقاقات النشطة محفوظة، ويمكن استكمال الدفعات التي تمت الموافقة عليها مسبقاً.'
          : 'Monthly subscription sales are temporarily under maintenance. Existing entitlements remain valid, and previously approved payments can still be completed.');
      }
      if (current.paymentsReady !== true) {
        throw new Error(copy.readinessClosed);
      }
      if (current.active === true && (recoveredIncomplete || !renewalRequested)) {
        setMessage(copy.active);
        return;
      }

      // Refresh the advisory network-fee estimate immediately before the wallet opens.
      // Pi Wallet remains authoritative and this value is never added to PLAN_AMOUNT.
      const latestNetworkFeeQuote = await loadNetworkFeeQuote();
      setNetworkFeeQuote(latestNetworkFeeQuote);
      if (latestNetworkFeeQuote.status !== 'available') {
        throw new Error(copy.networkFeeUnavailable);
      }
      if (latestNetworkFeeQuote.paymentViable !== true) {
        throw new Error(copy.networkFeeWarning);
      }
      await new Promise<void>((resolve, reject) => {
        let finished = false;
        const finish = (fn: () => void) => {
          if (finished) return;
          finished = true;
          fn();
        };

        const approvalCallback = createRetryablePiPaymentCallback(async (paymentId: string) => {
          try {
            await postPayment('/api/pi/subscriptions/approve', { paymentId });
            setError('');
            setMessage(copy.approvalPending);
          } catch {
            setError(copy.paymentFailed);
            throw new Error(copy.paymentFailed);
          }
        });

        const completionCallback = createRetryablePiPaymentCallback(async (paymentId: string, txid: string) => {
          try {
            const result = await postPayment('/api/pi/subscriptions/complete', { paymentId, txid });
            const expiry = result.entitlement?.expiresAt;
            setError('');
            setMessage(
              typeof expiry === 'string'
                ? copy.paymentConfirmed + ' ' + new Date(expiry).toLocaleString(DATE_LOCALE[language]) + '.'
                : copy.previousReconciled
            );
            await refresh();
            finish(resolve);
          } catch {
            setError(copy.completionFailed);
            throw new Error(copy.completionFailed);
          }
        });

        window.Pi!.createPayment({
          amount: PLAN_AMOUNT,
          memo: PLAN_MEMO,
          metadata: PLAN_METADATA,
        }, {
          onReadyForServerApproval: approvalCallback,
          onReadyForServerCompletion: completionCallback,
          onCancel: async (paymentId: string) => {
            let cancellationIssue: string | null = null;
            try {
              const result = await postPayment('/api/pi/subscriptions/cancel', { paymentId });
              if (result.reconciliationRequired === true) cancellationIssue = copy.statusUnavailable;
            } catch {
              cancellationIssue = copy.paymentFailed;
            }
            finish(() => reject(new Error(cancellationIssue ?? copy.paymentCancelled)));
          },
          onError: () => finish(() => reject(new Error(copy.paymentFailed))),
        });
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : copy.paymentFailed);
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  const expires = state?.expiresAt ? new Date(state.expiresAt) : null;
  const active = state?.active === true;
  const hermesRewardMembership = active && state?.source === 'hermes_verified_runtime';

  return (
    <section
      className="mx-4 my-4 rounded-xl border border-cyan-300/20 bg-[#0B1120] p-4 shadow-lg shadow-black/20 md:mx-6 md:p-5"
      aria-labelledby="pi-monthly-pass-title"
      dir={isRtlLocale(locale) ? 'rtl' : 'ltr'}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-200/75">{copy.label}</p>
          <h2 id="pi-monthly-pass-title" className="mt-1 text-lg font-bold text-white">{copy.heading}</h2>
          <p className="mt-1 text-sm text-slate-300">{copy.summary}</p>
        </div>
        <div className="rounded-lg border border-cyan-300/20 bg-cyan-300/[0.06] px-3 py-2 text-end">
          <p className="text-2xl font-bold text-white">
            {hermesRewardMembership
              ? (language === 'ar' ? 'مجاناً' : 'FREE')
              : <>{PLAN_AMOUNT} <span className="text-sm text-cyan-100">Pi</span></>}
          </p>
          {hermesRewardMembership && <p className="text-[10px] text-cyan-100">{language === 'ar' ? 'مكافأة Hermes' : 'Hermes verified-task reward'}</p>}
          <p className="text-[10px] text-slate-400">{copy.period}</p>
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-white/10 bg-white/[0.025] p-3">
        {state?.authenticated !== true ? (
          <div><p className="text-sm text-slate-300">{copy.signIn}</p><p className="mt-1 text-xs text-slate-500">{language === 'ar' ? 'سجّل الدخول مرة واحدة من زر حساب Pi في الشريط العلوي.' : 'Sign in once using the Pi account control in the app header.'}</p></div>
        ) : active ? (
          <div>
            <p className="text-sm font-semibold text-emerald-200">{copy.active}</p>
            {hermesRewardMembership && <p className="mt-1 text-xs text-cyan-100">{language === 'ar' ? 'تم منح هذا الاشتراك مجاناً بعد إكمال مهام Hermes الموثقة.' : 'Earned free through independently verified Hermes tasks.'}</p>}
            <p className="mt-1 text-xs text-slate-300">
              {copy.expires}: {expires?.toLocaleString(DATE_LOCALE[language])}
            </p>
          </div>
        ) : (
          <p className="text-sm text-slate-300">
            {refreshing ? copy.checking : state?.status === 'signed_out' ? copy.signIn : copy.inactive}
          </p>
        )}
        {state?.subscriptionsMaintenance === true ? (
          <p role="status" className="mt-3 rounded-lg border border-amber-300/25 bg-amber-300/[0.05] p-3 text-xs leading-6 text-amber-100">
            {language === 'ar'
              ? 'صيانة الاشتراكات: أوقفنا شراء أو تجديد Premium مؤقتاً. لا تُلغى الاشتراكات الحالية، ولا تُفقد الأيام المتبقية. تستمر مدفوعات الخدمات المستقلة عند تفعيل مسارها.'
              : 'Subscription maintenance: new Premium purchases and renewals are paused. Existing subscriptions and remaining days are preserved. Independent service payments remain separate.'}
          </p>
        ) : state?.paymentsReady !== true ? (
          <p role="status" className="mt-2 text-xs text-amber-200">{copy.readinessClosed}</p>
        ) : null}
      </div>

      <div className="mt-3 rounded-lg border border-cyan-300/15 bg-cyan-300/[0.035] p-3" aria-live="polite">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-xs font-semibold text-cyan-100">{copy.networkFeeLabel}</p>
          <p className="text-sm font-semibold tabular-nums text-white">
            {networkFeeQuote.status === 'loading'
              ? copy.networkFeeLoading
              : networkFeeQuote.status === 'available'
                ? networkFeeQuote.estimatePi + ' Pi'
                : copy.networkFeeUnavailable}
          </p>
        </div>
        <p className="mt-1 text-[10px] leading-relaxed text-slate-400">{copy.networkFeeNote}</p>
        {networkFeeQuote.status === 'available' && networkFeeQuote.totalUserOutlayPi && (
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2 border-t border-white/10 pt-2">
            <p className="text-xs font-semibold text-cyan-100">{copy.networkFeeTotalLabel}</p>
            <p className="text-sm font-bold tabular-nums text-white">{networkFeeQuote.totalUserOutlayPi} Pi</p>
          </div>
        )}
        {networkFeeQuote.status === 'available' && networkFeeQuote.paymentViable === false && (
          <p role="status" className="mt-2 rounded-md border border-amber-300/20 bg-amber-300/5 p-2 text-[10px] leading-relaxed text-amber-100">
            {copy.networkFeeWarning}
          </p>
        )}
        {networkFeeQuote.status === 'available' && networkFeeQuote.lastLedger && (
          <p className="mt-1 text-[10px] text-slate-500">
            Horizon ledger: {networkFeeQuote.lastLedger}
            {networkFeeQuote.estimateBasis ? ' · ' + networkFeeQuote.estimateBasis.toUpperCase() : ''}
            {networkFeeQuote.quotedAt ? ' · ' + (language === 'ar' ? 'تحديث ' : 'Updated ') + new Date(networkFeeQuote.quotedAt).toLocaleTimeString() : ''}
          </p>
        )}
      </div>

      {message && <p role="status" className="mt-3 text-xs text-emerald-200">{message}</p>}
      {error && <p role="alert" className="mt-3 rounded-lg border border-rose-400/30 bg-rose-950/20 p-3 text-xs text-rose-200">{error}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {state?.subscriptionsMaintenance === true ? (
          <span className="rounded-lg border border-amber-300/25 px-4 py-2.5 text-xs font-semibold text-amber-100">
            {language === 'ar' ? 'الاشتراكات تحت الصيانة' : 'Premium sales under maintenance'}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => void buyMonthlyPass()}
            disabled={busy || refreshing || piSessionStatus !== 'authenticated' || state?.authenticated !== true || state.paymentsReady !== true}
            className="rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? copy.busy : active ? copy.renew : copy.subscribe}
          </button>
        )}
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={refreshing}
          className="rounded-lg border border-white/15 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/5 disabled:opacity-50"
        >
          {copy.refresh}
        </button>
        <span className="text-[10px] text-slate-500">{copy.accessRule}</span>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {copy.featureList.map((feature) => (
          <div key={feature} className="rounded-lg border border-white/10 bg-white/[0.025] p-2.5 text-xs text-slate-200">
            {feature}
          </div>
        ))}
      </div>
    </section>
  );
}
