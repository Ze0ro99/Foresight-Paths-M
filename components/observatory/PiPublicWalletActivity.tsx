'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type PiWalletPayment = {
  operationId: string;
  transactionHash: string;
  createdAtUtc: string;
  amountPi: string;
  senderMasked: string | null;
  asset: 'Pi';
  direction: 'incoming';
  onChainSuccessful: true;
};

type PiWalletActivityPayload = {
  ok: boolean;
  status: string;
  network?: string;
  source?: string;
  fetchedAtUtc?: string;
  data?: PiWalletPayment[];
  pagination?: {
    pageSize: number;
    nextCursor: string | null;
    hasMore: boolean;
    completeHistoricalArchive: false;
  };
  verification?: {
    sourceConfirmedOnChain: boolean;
    piPlatformPaymentVerified: boolean;
    appPaymentIntentMatched: boolean;
    subscriptionEntitlementVerified: boolean;
    automaticEntitlementGrant: boolean;
    note: string;
  };
};

const LABELS = {
  en: {
    title: 'App wallet activity · public chain',
    subtitle: 'Incoming native Pi payments read directly from Pi Mainnet Horizon.',
    source: 'Source: Pi Mainnet Horizon',
    latest: 'Latest confirmed incoming payments',
    amount: 'Amount',
    date: 'UTC date',
    transaction: 'Transaction',
    refresh: 'Refresh',
    older: 'Load older activity',
    loading: 'Loading public wallet activity…',
    unavailable: 'Public wallet activity is temporarily unavailable.',
    empty: 'No successful incoming native Pi payments are available on this page.',
    notComplete: 'This is a cursor-paginated public activity feed, not a complete historical archive.',
    verification: 'Chain confirmation only. Pi Platform receipt matching and subscription entitlement verification require the private app ledger.',
    onChain: 'On-chain successful',
  },
  ar: {
    title: 'نشاط محفظة التطبيق · السلسلة العامة',
    subtitle: 'المدفوعات الواردة بعملة Pi من Pi Mainnet Horizon مباشرةً.',
    source: 'المصدر: Pi Mainnet Horizon',
    latest: 'أحدث المدفوعات الواردة المؤكدة',
    amount: 'المبلغ',
    date: 'التاريخ UTC',
    transaction: 'المعاملة',
    refresh: 'تحديث',
    older: 'تحميل نشاط أقدم',
    loading: 'جارٍ تحميل نشاط المحفظة العام…',
    unavailable: 'نشاط المحفظة العام غير متاح مؤقتًا.',
    empty: 'لا توجد مدفوعات Pi أصلية واردة وناجحة في هذه الصفحة.',
    notComplete: 'هذا سجل عام بصفحات متتابعة، وليس أرشيفًا تاريخيًا كاملًا.',
    verification: 'هذا يؤكد العملية على السلسلة فقط. مطابقة إيصال Pi Platform والتحقق من الاشتراك يتطلبان دفتر التطبيق الخاص.',
    onChain: 'ناجحة على السلسلة',
  },
};

function formatDate(value: string, locale: string) {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '—';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(timestamp);
}

export default function PiPublicWalletActivity({ locale }: { locale: string }) {
  const language = locale === 'ar' ? 'ar' : 'en';
  const copy = LABELS[language];
  const dateLocale = language === 'ar' ? 'ar-JO' : 'en-GB';
  const [payload, setPayload] = useState<PiWalletActivityPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const inFlightRef = useRef(false);

  const loadPage = useCallback(async (cursor?: string, append = false) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    try {
      const query = cursor ? '?cursor=' + encodeURIComponent(cursor) : '';
      const response = await fetch('/api/pi/public-wallet-activity' + query, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      const value = await response.json() as PiWalletActivityPayload;
      if (!response.ok || value.ok !== true || !Array.isArray(value.data) || !value.pagination) {
        throw new Error('public_wallet_activity_unavailable');
      }
      setPayload((current) => {
        if (!append || !current) return value;
        const known = new Set((current.data || []).map((item) => item.operationId));
        const older = value.data!.filter((item) => !known.has(item.operationId));
        return {
          ...value,
          data: [...(current.data || []), ...older],
        };
      });
      setError(false);
    } catch {
      setError(true);
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => {
      void loadPage();
    }, 0);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadPage();
    }, 300000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(timer);
    };
  }, [loadPage]);

  const payments = payload?.data || [];
  const pagination = payload?.pagination;

  return (
    <section className="rounded-2xl border border-cyan-300/15 bg-[#101722] p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200">{copy.source}</div>
          <h2 className="mt-2 text-lg font-semibold text-white">{copy.title}</h2>
          <p className="mt-1 text-xs leading-5 text-slate-400">{copy.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => void loadPage()}
          disabled={loading}
          className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/5 disabled:opacity-50"
        >
          {loading ? copy.loading : copy.refresh}
        </button>
      </header>

      {error ? <p role="alert" className="mt-4 rounded-lg border border-amber-300/20 bg-amber-300/5 p-3 text-sm text-amber-100">{copy.unavailable}</p> : null}

      <div className="mt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">{copy.latest}</h3>
          <span className="text-[11px] text-slate-500">{pagination ? payments.length.toLocaleString(dateLocale) : '—'}</span>
        </div>

        {payments.length ? (
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full min-w-[570px] text-left text-xs">
              <thead className="bg-white/[0.04] text-slate-400">
                <tr>
                  <th className="px-3 py-3 font-medium">{copy.amount}</th>
                  <th className="px-3 py-3 font-medium">{copy.date}</th>
                  <th className="px-3 py-3 font-medium">{copy.transaction}</th>
                  <th className="px-3 py-3 font-medium">{copy.onChain}</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.operationId} className="border-t border-white/10 text-slate-200">
                    <td className="whitespace-nowrap px-3 py-3 font-semibold tabular-nums">{payment.amountPi} Pi</td>
                    <td className="whitespace-nowrap px-3 py-3 text-slate-400">{formatDate(payment.createdAtUtc, dateLocale)}</td>
                    <td className="px-3 py-3 font-mono text-slate-400">{payment.transactionHash.slice(0, 12)}…</td>
                    <td className="px-3 py-3 text-emerald-300">{copy.onChain}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">
            {loading ? copy.loading : copy.empty}
          </p>
        )}
      </div>

      {pagination?.hasMore && pagination.nextCursor ? (
        <button
          type="button"
          onClick={() => void loadPage(pagination.nextCursor || undefined, true)}
          disabled={loading}
          className="mt-4 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-4 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-300/15 disabled:opacity-50"
        >
          {loading ? copy.loading : copy.older}
        </button>
      ) : null}

      <p className="mt-4 text-xs leading-5 text-slate-400">{copy.notComplete}</p>
      <p className="mt-2 text-xs leading-5 text-amber-200/80">{payload?.verification?.note || copy.verification}</p>
    </section>
  );
}
