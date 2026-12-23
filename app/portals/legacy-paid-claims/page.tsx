'use client';

import React, { useEffect, useState } from 'react';
import { usePiSession } from '@/components/auth/PiSessionProvider';
import type { AppLocale } from '@/lib/types';
import PortalFrame from '@/components/PortalFrame';

type LegacyRow = { piUid: string; walletAddress: string; paymentId: string };
const emptyRows = (): LegacyRow[] => Array.from({ length: 18 }, () => ({ piUid: '', walletAddress: '', paymentId: '' }));

export default function LegacyPaidClaimsPage() {
  const { status, user, signIn } = usePiSession();
  const [rows, setRows] = useState<LegacyRow[]>(emptyRows);
  const [isAdmin, setIsAdmin] = useState(false);
  const [counts, setCounts] = useState({ importedCount: 0, claimedCount: 0, unclaimedCount: 0 });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (status !== 'authenticated' || !user) return;
    let active = true;
    void fetch('/api/pi/legacy-paid-claims', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'تعذر التحقق من صلاحية الإدارة.');
        if (!active) return;
        setIsAdmin(payload.admin === true);
        setCounts({
          importedCount: Number(payload.importedCount ?? 0),
          claimedCount: Number(payload.claimedCount ?? 0),
          unclaimedCount: Number(payload.unclaimedCount ?? 0),
        });
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'تعذر تحميل الحالة.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [status, user]);

  async function submit() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (rows.some((row) => !row.piUid.trim() || !row.walletAddress.trim() || !row.paymentId.trim())) {
        throw new Error('يجب إكمال الحقول الثلاثة في الصفوف الثمانية عشر.');
      }
      const response = await fetch('/api/pi/legacy-paid-claims', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: rows }),
        cache: 'no-store',
      });
      const payload = await response.json();
      if (!response.ok || payload.ok !== true) throw new Error(payload.error || payload.status || 'تعذر استيراد السجلات.');
      setMessage('تم التحقق من الإيصالات واستيراد الحسابات الثمانية عشر. سيُسجّل لكل حساب استحقاق 30 يومًا مرة واحدة عند تسجيل دخوله.');
      setCounts((current) => ({ ...current, importedCount: Number(payload.importedCount ?? 18), unclaimedCount: Number(payload.importedCount ?? 18) - current.claimedCount }));
      setRows(emptyRows());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر استيراد السجلات.');
    } finally {
      setBusy(false);
    }
  }

  const locale: AppLocale = 'ar';
  return (
    <PortalFrame locale={locale} portalId="legacy-paid-claims" title="استحقاقات الدافعين السابقين" description="استيراد آمن لمرة واحدة لإثبات 18 عملية دفع مكتملة سابقة.">
      {status === 'loading' ? (
        <p className="text-sm text-slate-300">جارٍ التحقق من جلسة Pi…</p>
      ) : status !== 'authenticated' ? (
        <section className="rounded-xl border border-white/10 bg-[#0D0D17] p-5 text-white">
          <p>سجّل الدخول بحساب Pi المصرح له بإدارة التعويضات.</p>
          <button type="button" onClick={() => void signIn().catch(() => undefined)} className="mt-3 rounded-lg bg-cyan-200 px-4 py-2 text-sm font-semibold text-slate-950">تسجيل الدخول عبر Pi</button>
        </section>
      ) : loading ? (
        <p className="text-sm text-slate-300">جارٍ التحقق من الصلاحيات…</p>
      ) : error ? (
        <section role="alert" className="rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-5 text-amber-100">{error} لم يتم تنفيذ أي استيراد.</section>
      ) : !isAdmin ? (
        <section className="rounded-xl border border-rose-300/20 bg-rose-300/[0.06] p-5 text-rose-100">هذا المسار مخصص لمعرّفات Pi المدرجة في PI_LEGACY_PAID_ADMIN_UIDS فقط.</section>
      ) : (
        <section className="rounded-2xl border border-white/10 bg-[#0D0D17] p-4 text-white sm:p-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-white/[0.04] p-3"><div className="text-xs text-slate-400">المستورد</div><div className="mt-1 text-2xl font-bold">{counts.importedCount}/18</div></div>
            <div className="rounded-xl bg-white/[0.04] p-3"><div className="text-xs text-slate-400">تمت المطالبة</div><div className="mt-1 text-2xl font-bold">{counts.claimedCount}</div></div>
            <div className="rounded-xl bg-white/[0.04] p-3"><div className="text-xs text-slate-400">بانتظار تسجيل الدخول</div><div className="mt-1 text-2xl font-bold">{counts.unclaimedCount}</div></div>
          </div>
          <div className="mt-5 rounded-xl border border-amber-200/20 bg-amber-200/[0.05] p-4 text-xs leading-6 text-amber-100">
            عنوان المحفظة وحده غير كافٍ. أدخل لكل شخص مُعرّف Pi، وعنوان المحفظة الذي ظهر كمرسل، ومعرّف عملية الدفع الأصلية. سيتحقق الخادم من إيصال Pi الرسمي قبل قبول الصف. لا تُدخل مفاتيح أو كلمات مرور أو عبارات استرداد.
          </div>
          <div className="mt-5 space-y-3">
            {rows.map((row, index) => (
              <div key={index} className="grid gap-2 rounded-xl border border-white/10 p-3 md:grid-cols-[50px_1fr_1fr_1fr]">
                <div className="self-center text-xs font-semibold text-slate-400">#{index + 1}</div>
                <input value={row.piUid} onChange={(event) => setRows((current) => current.map((item, i) => i === index ? { ...item, piUid: event.target.value } : item))} placeholder="Pi UID" className="min-h-10 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs text-white" maxLength={160} />
                <input value={row.walletAddress} onChange={(event) => setRows((current) => current.map((item, i) => i === index ? { ...item, walletAddress: event.target.value } : item))} placeholder="G... wallet address" className="min-h-10 rounded-lg border border-white/10 bg-white/[0.04] px-3 font-mono text-xs text-white" maxLength={56} />
                <input value={row.paymentId} onChange={(event) => setRows((current) => current.map((item, i) => i === index ? { ...item, paymentId: event.target.value } : item))} placeholder="Original Pi payment ID" className="min-h-10 rounded-lg border border-white/10 bg-white/[0.04] px-3 font-mono text-xs text-white" maxLength={160} />
              </div>
            ))}
          </div>
          {error && <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}
          {message && <p role="status" className="mt-4 text-sm text-emerald-200">{message}</p>}
          <button type="button" onClick={() => void submit()} disabled={busy || counts.importedCount === 18} className="mt-5 min-h-11 rounded-lg bg-cyan-200 px-5 text-sm font-bold text-slate-950 disabled:opacity-40">{busy ? 'جارٍ التحقق من 18 إيصالًا…' : 'التحقق والاستيراد الآمن'}</button>
        </section>
      )}
    </PortalFrame>
  );
}
