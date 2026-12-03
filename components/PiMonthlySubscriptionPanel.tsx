'use client';

import { useCallback, useEffect, useState } from 'react';
import { initializePiSdk } from '@/lib/pi-sdk-client';

type PaymentRecord = {
  identifier?: string;
  transaction?: { txid?: string } | null;
};

type PaymentEntitlement = {
  authenticated?: boolean;
  active?: boolean;
  status?: string;
  expiresAt?: string | null;
  paymentsReady?: boolean;
  features?: string[];
};

type Props = { locale: string };

const PLAN_AMOUNT = 0.0001;
const PLAN_MEMO = 'Foresight Paths Premium — 30 days';
const PLAN_METADATA = {
  app: 'foresight-paths-mainnet',
  planKey: 'monthly-30d',
  durationDays: 30,
  schemaVersion: 1,
};

export default function PiMonthlySubscriptionPanel({ locale }: Props) {
  const ar = locale === 'ar';
  const [state, setState] = useState<PaymentEntitlement | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(true);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch('/api/pi/subscriptions/status', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const payload = await response.json().catch(() => ({}));
      setState(payload);
      if (!response.ok && response.status !== 401) {
        setError(ar ? 'تعذر التحقق من حالة الاشتراك حالياً.' : 'Subscription status is temporarily unavailable.');
      }
    } catch {
      setError(ar ? 'تعذر الاتصال بخدمة الاشتراكات.' : 'Could not reach the subscription service.');
    } finally {
      setRefreshing(false);
    }
  }, [ar]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/pi/subscriptions/status', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (cancelled) return;
        setState(payload);
        if (!response.ok && response.status !== 401) {
          setError(ar ? 'تعذر التحقق من حالة الاشتراك حالياً.' : 'Subscription status is temporarily unavailable.');
        }
      })
      .catch(() => {
        if (!cancelled) setError(ar ? 'تعذر الاتصال بخدمة الاشتراكات.' : 'Could not reach the subscription service.');
      })
      .finally(() => {
        if (!cancelled) setRefreshing(false);
      });
    return () => { cancelled = true; };
  }, [ar]);

  async function postPayment(path: string, accessToken: string, payload: Record<string, unknown>) {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) {
      throw new Error(typeof data.error === 'string' ? data.error : 'Pi payment processing failed.');
    }
    return data;
  }

  async function completeInterruptedPayment(payment: PaymentRecord, accessToken: string) {
    const paymentId = payment.identifier;
    const txid = payment.transaction?.txid;
    if (!paymentId || !txid) {
      throw new Error(ar
        ? 'وجدنا دفعة غير مكتملة لكن لا يوجد رقم معاملة صالح. يرجى التواصل مع الدعم قبل بدء دفعة جديدة.'
        : 'An incomplete payment was found without a transaction ID. Contact support before starting another payment.');
    }
    await postPayment('/api/pi/subscriptions/complete', accessToken, { paymentId, txid });
    setMessage(ar ? 'تمت معالجة الدفعة السابقة وتفعيل الاشتراك.' : 'The previous payment was reconciled and the subscription is active.');
    await refresh();
  }

  async function buyMonthlyPass() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (!window.Pi) throw new Error(ar
        ? 'افتح التطبيق من متصفح Pi المحدث لإتمام الدفع.'
        : 'Open this app in an up-to-date Pi Browser to make a payment.');
      await initializePiSdk();

      let incompletePayment: PaymentRecord | null = null;
      let resolveAccessToken: (value: string) => void = () => {};
      const accessTokenReady = new Promise<string>((resolve) => { resolveAccessToken = resolve; });
      let incompletePaymentTask: Promise<void> = Promise.resolve();
      const auth = await window.Pi.authenticate(['username', 'payments'], (payment: unknown) => {
        incompletePayment = payment as PaymentRecord;
        incompletePaymentTask = accessTokenReady.then((token) => completeInterruptedPayment(incompletePayment as PaymentRecord, token));
      });
      const authToken = auth.accessToken;
      if (typeof authToken !== 'string' || authToken.length < 20) {
        throw new Error(ar ? 'لم يُرجع Pi رمز مصادقة صالحاً.' : 'Pi did not return a valid access token.');
      }
      resolveAccessToken(authToken);

      const sessionResponse = await fetch('/api/pi/auth', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken: authToken }),
        cache: 'no-store',
      });
      const sessionPayload = await sessionResponse.json().catch(() => ({}));
      if (!sessionResponse.ok || sessionPayload.authenticated !== true) {
        throw new Error(typeof sessionPayload.error === 'string'
          ? sessionPayload.error
          : 'The server could not establish the verified Pi session needed for subscription status.');
      }

      if (incompletePayment) await incompletePaymentTask;

      await new Promise<void>((resolve, reject) => {
        let finished = false;
        const finish = (fn: () => void) => {
          if (finished) return;
          finished = true;
          fn();
        };
        window.Pi!.createPayment({
          amount: PLAN_AMOUNT,
          memo: PLAN_MEMO,
          metadata: PLAN_METADATA,
        }, {
          onReadyForServerApproval: (paymentId: string) => {
            void postPayment('/api/pi/subscriptions/approve', authToken, { paymentId })
              .then(() => {
                setError('');
                setMessage(ar ? 'تم اعتماد الدفع؛ أكمل التأكيد داخل محفظة Pi.' : 'Payment approved. Confirm it in your Pi Wallet.');
              })
              .catch((reason: unknown) => {
                setError(reason instanceof Error ? reason.message : 'Pi approval is temporarily unavailable. Pi will retry.');
              });
          },
          onReadyForServerCompletion: (paymentId: string, txid: string) => {
            void postPayment('/api/pi/subscriptions/complete', authToken, { paymentId, txid })
              .then(async (result) => {
                const expiry = result.entitlement?.expiresAt;
                setError('');
                setMessage(ar
                  ? `تم تأكيد الدفع وتفعيل الاشتراك حتى ${typeof expiry === 'string' ? new Date(expiry).toLocaleString('ar') : 'تاريخ الانتهاء'}.`
                  : `Payment confirmed. Premium access is active until ${typeof expiry === 'string' ? new Date(expiry).toLocaleString() : 'the expiry date'}.`);
                await refresh();
                finish(resolve);
              })
              .catch((reason: unknown) => {
                setError(reason instanceof Error ? reason.message : 'Pi completion is temporarily unavailable. Pi will retry.');
              });
          },
          onCancel: () => finish(() => reject(new Error(ar ? 'تم إلغاء الدفع. لم يتم تفعيل الاشتراك.' : 'Payment was cancelled. No subscription was activated.'))),
          onError: (reason: Error) => finish(() => reject(new Error(reason?.message || 'Pi payment failed.'))),
        });
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : (ar ? 'تعذر إتمام الاشتراك.' : 'Could not complete the subscription.'));
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  const expires = state?.expiresAt ? new Date(state.expiresAt) : null;
  const active = state?.active === true;

  return (
    <section className="mx-4 my-4 rounded-xl border border-cyan-300/20 bg-[#0B1120] p-4 shadow-lg shadow-black/20 md:mx-6 md:p-5" aria-labelledby="pi-monthly-pass-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-200/75">{ar ? 'عضوية المرصد' : 'Observatory membership'}</p>
          <h2 id="pi-monthly-pass-title" className="mt-1 text-lg font-bold text-white">{ar ? 'الاشتراك المميز لمدة 30 يوماً' : '30-day premium access'}</h2>
          <p className="mt-1 text-sm text-slate-300">{ar ? '0.0001 Pi لكل فترة مدتها 30 يوماً. التجديد يدوي من خلال Pi Wallet.' : '0.0001 Pi for each 30-day period. Renew manually through Pi Wallet.'}</p>
        </div>
        <div className="rounded-lg border border-cyan-300/20 bg-cyan-300/[0.06] px-3 py-2 text-right">
          <p className="text-2xl font-bold text-white">0.0001 <span className="text-sm text-cyan-100">Pi</span></p>
          <p className="text-[10px] text-slate-400">{ar ? 'دفع لمرة واحدة / 30 يوماً' : 'One-time payment / 30 days'}</p>
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-white/10 bg-white/[0.025] p-3">
        {active ? (
          <div>
            <p className="text-sm font-semibold text-emerald-200">{ar ? 'اشتراكك نشط' : 'Your subscription is active'}</p>
            <p className="mt-1 text-xs text-slate-300">{ar ? 'ينتهي في: ' : 'Expires: '}{expires?.toLocaleString(ar ? 'ar' : 'en')}</p>
          </div>
        ) : (
          <p className="text-sm text-slate-300">
            {refreshing ? (ar ? 'جارٍ التحقق من حالة الاشتراك…' : 'Checking subscription status…')
              : state?.status === 'signed_out' ? (ar ? 'سجّل الدخول بحساب Pi أولاً.' : 'Sign in with Pi first.')
              : ar ? 'لا يوجد اشتراك نشط على هذا الحساب حالياً.' : 'There is no active subscription on this account.'}
          </p>
        )}
        {state?.paymentsReady !== true && (
          <p role="status" className="mt-2 text-xs text-amber-200">
            {ar
              ? 'الدفع على Mainnet مغلق لحين إكمال اعتماد محفظة التطبيق وIncoming Multisig في بوابة Pi.'
              : 'Mainnet checkout remains closed until the Pi App Wallet and Incoming Multisig are approved and connected.'}
          </p>
        )}
      </div>

      {message && <p role="status" className="mt-3 text-xs text-emerald-200">{message}</p>}
      {error && <p role="alert" className="mt-3 rounded-lg border border-rose-400/30 bg-rose-950/20 p-3 text-xs text-rose-200">{error}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void buyMonthlyPass()} disabled={busy || state?.paymentsReady !== true} className="rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? (ar ? 'جارٍ فتح محفظة Pi…' : 'Opening Pi Wallet…') : active ? (ar ? 'تجديد 30 يوماً' : 'Renew for 30 days') : (ar ? 'اشترك عبر Pi Wallet' : 'Subscribe with Pi Wallet')}
        </button>
        <button type="button" onClick={() => void refresh()} disabled={refreshing} className="rounded-lg border border-white/15 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/5 disabled:opacity-50">
          {ar ? 'تحديث الحالة' : 'Refresh status'}
        </button>
        <span className="text-[10px] text-slate-500">{ar ? 'يُمنح الوصول بعد تأكيد Pi من الخادم فقط. لا يوجد تجديد تلقائي.' : 'Access is granted only after server-confirmed Pi completion. No automatic renewal.'}</span>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {(ar
          ? ['تحليلات AI متقدمة للأحداث والخرائط', 'اقتراحات تحسين التطبيقات بالذكاء الاصطناعي', 'مساحة عمل متقدمة للوكلاء', 'محتوى عام وقوالب العقود تبقى متاحة للمعاينة']
          : ['Advanced AI event and map analysis', 'AI application improvement recommendations', 'Advanced agent workbench access', 'Public agent and contract drafts remain available as previews']
        ).map((feature) => (
          <div key={feature} className="rounded-lg border border-white/10 bg-white/[0.025] p-2.5 text-xs text-slate-200">{feature}</div>
        ))}
      </div>
    </section>
  );
}
