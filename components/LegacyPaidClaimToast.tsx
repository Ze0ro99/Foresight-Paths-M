'use client';

import { useEffect, useState } from 'react';

type Notice = { rewardDays: number; subscriptionExpiresAt?: string };

export default function LegacyPaidClaimToast() {
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    const onGrant = (event: Event) => {
      const detail = (event as CustomEvent<Notice>).detail;
      if (!detail || detail.rewardDays !== 30) return;
      setNotice(detail);
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => setNotice(null), 14000);
    };
    window.addEventListener('foresight:legacy-paid-claim-granted', onGrant);
    return () => {
      window.removeEventListener('foresight:legacy-paid-claim-granted', onGrant);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, []);

  if (!notice) return null;
  return (
    <div className="fixed inset-x-3 top-16 z-[80] mx-auto max-w-xl" role="status" aria-live="polite" dir="auto">
      <div className="rounded-2xl border border-emerald-300/25 bg-[#0B1715]/95 p-4 shadow-2xl backdrop-blur-xl">
        <div className="text-sm font-bold text-emerald-100">تم تسجيل استحقاق شهر مجاني لحسابك</div>
        <p className="mt-1 text-xs leading-6 text-slate-200">تمت مطابقة عملية الدفع السابقة لدى Pi وتسجيل 30 يومًا كاستحقاق مجاني دون أي دفعة جديدة. سيُطبّق احتساب المدة عند استعادة التحقق من الاشتراكات على Mainnet.</p>
        {notice.subscriptionExpiresAt && <p className="mt-1 text-[10px] text-emerald-100/70">ينتهي الاستحقاق: {new Date(notice.subscriptionExpiresAt).toLocaleString('ar')}</p>}
      </div>
    </div>
  );
}
