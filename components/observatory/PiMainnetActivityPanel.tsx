'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownUp, Blocks, RefreshCw, ShieldCheck } from 'lucide-react';
import type { AppLocale } from '@/lib/types';

type Props = { locale: AppLocale };
type Row = Record<string, unknown>;
type Payload = {
  status: string;
  network?: string;
  snapshot?: Row | null;
  latestLedger?: Row | null;
  transactions?: Row[];
  operations?: Row[];
  proposals?: Row[];
  unavailable?: string[];
  fetchedAtUtc?: string;
  safety?: Record<string, string>;
};

function text(value: unknown, fallback = '—') {
  if (typeof value === 'string' && value.length) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback;
}
function number(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
function shorten(value: unknown) {
  const s = text(value, '');
  return s.length > 18 ? s.slice(0, 9) + '…' + s.slice(-6) : s || '—';
}

export default function PiMainnetActivityPanel({ locale }: Props) {
  const ar = locale === 'ar';
  const [payload, setPayload] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/pi/mainnet-intelligence', {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      const next = await response.json().catch(() => null) as Payload | null;
      if (!response.ok || !next) throw new Error('MAINNET_INTELLIGENCE_UNAVAILABLE');
      setPayload(next);
      setError('');
    } catch {
      setError(ar ? 'تعذر جلب بيانات مؤشر الشبكة الآن.' : 'The Mainnet index is temporarily unavailable.');
    } finally {
      setLoading(false);
    }
  }, [ar]);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => { void refresh(); }, 0);
    const intervalTimer = window.setInterval(() => { void refresh(); }, 60_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalTimer);
    };
  }, [refresh, refreshKey]);

  const summary = useMemo(() => {
    const value = payload?.snapshot?.summary;
    return value && typeof value === 'object' ? value as Row : {};
  }, [payload]);

  const ledger = payload?.latestLedger;
  const transactions = payload?.transactions || [];
  const proposals = payload?.proposals || [];
  const statCards = [
    {
      label: ar ? 'المعاملات المرصودة خلال آخر ساعتين' : 'Observed transactions in rolling 2h',
      value: number(summary.observedTransactionCountInIndexedSet2h).toLocaleString(),
      icon: Activity,
    },
    {
      label: ar ? 'العمليات المفهرسة خلال آخر ساعتين' : 'Indexed operations in rolling 2h',
      value: number(summary.observedOperationCountInIndexedSet2h).toLocaleString(),
      icon: ArrowDownUp,
    },
    {
      label: ar ? 'عمليات دفع PI خلال آخر ساعتين' : 'Native Pi payments in rolling 2h',
      value: number(summary.paymentOperationCountInIndexedSet2h).toLocaleString(),
      icon: Blocks,
    },
    {
      label: ar ? 'حجم مدفوعات PI في العينة / ساعتين' : 'Sampled native Pi volume / 2h',
      value: text(summary.sampledNativePiPaymentVolumeInIndexedSet2h, '0') + ' PI',
      icon: ShieldCheck,
    },
  ];

  const statusText = payload?.status === 'connected'
    ? (ar ? 'متصل' : 'Connected')
    : payload?.status === 'partial'
      ? (ar ? 'اتصال جزئي' : 'Partial')
      : payload?.status === 'waiting_for_first_index'
        ? (ar ? 'بانتظار أول فهرسة' : 'Waiting for first index')
        : (ar ? 'غير متاح' : 'Unavailable');

  return (
    <section className="mx-auto w-full max-w-7xl px-4 pb-12 pt-8 sm:px-6 lg:px-8" dir={ar ? 'rtl' : 'ltr'}>
      <div className="overflow-hidden rounded-3xl border border-cyan-400/20 bg-[#0b1220]/95 shadow-[0_25px_90px_rgba(8,145,178,0.08)]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-5 sm:px-7">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-cyan-300">
              <span className="h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.8)]" />
              {ar ? 'مراقبة شبكة Pi الرئيسية' : 'Pi Mainnet observer'}
              <span className="rounded-full border border-cyan-300/20 bg-cyan-300/10 px-2 py-1 text-[10px] tracking-normal">
                {ar ? 'قراءة فقط' : 'READ ONLY'}
              </span>
            </div>
            <h2 className="text-xl font-semibold text-white sm:text-2xl">
              {ar ? 'محلل الدفاتر وتدفقات المعاملات' : 'Ledger & Transaction Flow Intelligence'}
            </h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-400">
              {ar
                ? 'قراءة مباشرة من Pi Mainnet Horizon، وحفظ مؤشرات حركة الشبكة، وإنشاء مقترحات وكلاء وعقود بصيغة مسودات للمراجعة.'
                : 'Reads Pi Mainnet Horizon, stores network-flow indicators, and creates agent and contract proposals as reviewable drafts.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => { setLoading(true); setRefreshKey((value) => value + 1); }}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm text-slate-100 transition hover:border-cyan-300/40 hover:bg-cyan-300/10"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            {ar ? 'تحديث' : 'Refresh'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-b border-white/10 px-5 py-3 text-xs text-slate-400 sm:px-7">
          <span className="rounded-full bg-emerald-400/10 px-3 py-1 text-emerald-300">{statusText}</span>
          <span>{ar ? 'المصدر:' : 'Source:'} api.mainnet.minepi.com</span>
          <span>{ar ? 'آخر دفتر:' : 'Latest ledger:'} {text(ledger?.sequence)}</span>
          <span>{ar ? 'البروتوكول:' : 'Protocol:'} {text(ledger?.protocol_version)}</span>
          <span>{ar ? 'آخر تحديث:' : 'Updated:'} {payload?.fetchedAtUtc ? new Date(payload.fetchedAtUtc).toLocaleTimeString(ar ? 'ar-JO' : 'en-GB', { timeZone: 'UTC' }) + ' UTC' : '—'}</span>
        </div>

        {error && <div className="px-5 py-3 text-sm text-amber-300 sm:px-7">{error}</div>}

        <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4 sm:p-7">
          {statCards.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
                <div className="flex items-center justify-between text-slate-400">
                  <span className="text-xs">{item.label}</span>
                  <Icon size={17} className="text-cyan-300" />
                </div>
                <div className="mt-3 break-all text-2xl font-semibold tabular-nums text-white">{item.value}</div>
              </div>
            );
          })}
        </div>

        <div className="grid gap-5 border-t border-white/10 p-5 lg:grid-cols-[1.1fr_0.9fr] sm:p-7">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-semibold text-white">{ar ? 'آخر المعاملات المفهرسة' : 'Latest indexed transactions'}</h3>
              <span className="text-xs text-slate-500">{transactions.length}</span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead className="bg-white/[0.04] text-slate-400">
                  <tr>
                    <th className="px-3 py-3 font-medium">{ar ? 'معرّف المعاملة' : 'Transaction hash'}</th>
                    <th className="px-3 py-3 font-medium">{ar ? 'الدفتر' : 'Ledger'}</th>
                    <th className="px-3 py-3 font-medium">{ar ? 'الوقت' : 'Time UTC'}</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((tx) => (
                    <tr key={String(tx.hash)} className="border-t border-white/5 text-slate-300">
                      <td className="px-3 py-3 font-mono">{shorten(tx.hash)}</td>
                      <td className="px-3 py-3 tabular-nums">{text(tx.ledger_sequence)}</td>
                      <td className="px-3 py-3">{typeof tx.created_at === 'string' ? new Date(tx.created_at).toLocaleTimeString(ar ? 'ar-JO' : 'en-GB', { timeZone: 'UTC' }) : '—'}</td>
                    </tr>
                  ))}
                  {!loading && transactions.length === 0 && (
                    <tr><td colSpan={3} className="px-3 py-6 text-center text-slate-500">{ar ? 'لم تُفهرس معاملات بعد.' : 'No indexed transactions yet.'}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-semibold text-white">{ar ? 'المقترحات الناتجة عن الرصد' : 'Observation-generated proposals'}</h3>
              <span className="text-xs text-slate-500">{proposals.length}</span>
            </div>
            <div className="space-y-3">
              {proposals.map((proposal) => {
                const spec = proposal.draft_spec && typeof proposal.draft_spec === 'object'
                  ? proposal.draft_spec as Row : {};
                const proposedFunctions = Array.isArray(spec.proposedFunctions)
                  ? (spec.proposedFunctions as unknown[]).filter((name): name is string => typeof name === 'string').slice(0, 4)
                  : [];
                const outputs = Array.isArray(spec.outputs)
                  ? (spec.outputs as unknown[]).filter((name): name is string => typeof name === 'string').slice(0, 3)
                  : [];
                const details = proposedFunctions.length ? proposedFunctions : outputs;
                return (
                <div key={String(proposal.id)} className="rounded-xl border border-white/10 bg-white/[0.035] p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-wider">
                    <span className="rounded-full bg-violet-400/10 px-2 py-1 text-violet-200">
                      {proposal.proposal_type === 'smart_contract' ? (ar ? 'مسودة عقد ذكي' : 'Smart contract draft') : (ar ? 'مسودة وكيل' : 'Agent draft')}
                    </span>
                    <span className="rounded-full bg-amber-400/10 px-2 py-1 text-amber-200">{text(proposal.status, 'draft')}</span>
                  </div>
                  <h4 className="text-sm font-semibold text-white">{text(proposal.title)}</h4>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{text(proposal.summary)}</p>
                  {details.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {details.map((detail) => (
                        <span key={detail} className="rounded-md border border-white/10 bg-black/20 px-2 py-1 font-mono text-[10px] text-slate-300">{detail}</span>
                      ))}
                    </div>
                  )}
                  <p className="mt-2 text-[10px] text-slate-500">
                    {ar ? 'بوابة النشر:' : 'Deployment gate:'} {text(proposal.deployment_gate)}
                  </p>
                </div>
                );
              })}
              {!loading && proposals.length === 0 && (
                <div className="rounded-xl border border-dashed border-white/10 p-5 text-sm text-slate-500">
                  {ar ? 'ستظهر المقترحات بعد تجاوز عينة الرصد حدّ التوليد.' : 'Drafts appear when the observed sample reaches the proposal threshold.'}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="border-t border-white/10 bg-black/20 px-5 py-4 text-xs leading-6 text-slate-400 sm:px-7">
          <p className="font-medium text-cyan-200">{ar ? 'ملاحظة مهمة حول التغطية' : 'Coverage note'}</p>
          <p>
            {ar
              ? 'هذه نافذة متحركة تحتفظ بسجلات الشبكة الخام لساعتين فقط. الأرقام وحجم PI تصف السجلات التي فهرسها الموصل فعلًا، وليست كامل تاريخ الشبكة أو إجماليًا شاملًا لكل معاملات الشبكة.'
              : 'This is a rolling two-hour sample. Counts and Pi volume describe the records actually retained by the indexer—not full historical totals or the entire chain history.'}
          </p>
          <p className="mt-1">
            {ar
              ? 'عناوين الحسابات معرّفات عامة مستعارة على السلسلة؛ لا تكشف وحدها هوية صاحب الحساب أو سبب الدفع. لا توجد عمليات توقيع أو تحويل أو نشر عقود ضمن هذا الموصل.'
              : 'Account addresses are public pseudonymous chain identifiers; they do not establish identity or payment purpose. This connector does not sign, transfer, or deploy contracts.'}
          </p>
        </div>
      </div>
    </section>
  );
}
