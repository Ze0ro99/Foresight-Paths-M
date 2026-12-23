'use client';

import React, { useEffect, useState } from 'react';
import { usePiSession } from '@/components/auth/PiSessionProvider';

type ClaimPayload = {
  authenticated?: boolean;
  admin?: boolean;
  claim?: { status?: string; rewardDays?: number; subscriptionExpiresAt?: string };
};

export default function LegacyPaidClaimNotice() {
  const { status, user } = usePiSession();
  const [claim, setClaim] = useState<ClaimPayload['claim'] | null>(null);

  useEffect(() => {
    if (status !== 'authenticated' || !user) return;
    let active = true;
    void fetch('/api/pi/legacy-paid-claims', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    }).then(async (response) => {
      const payload = await response.json();
      if (!response.ok) return;
      if (active && !payload.admin) setClaim(payload.claim ?? null);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [status, user]);

  if (!claim || !['granted', 'already_claimed'].includes(String(claim.status))) return null;
  const granted = claim.status === 'granted';
  return (
    <section className="mb-5 rounded-xl border border-emerald-300/20 bg-emerald-300/[0.06] p-4" dir="auto">
      <h2 className="text-sm font-semibold text-emerald-100">{granted ? 'تم تفعيل شهر مجاني لحسابك' : 'استحقاقك السابق مسجّل'}</h2>
      <p className="mt-1 text-xs leading-6 text-slate-300">{granted ? 'تمت مطابقة عملية الدفع السابقة والتحقق منها لدى Pi، وأضيفت 30 يومًا مرة واحدة.' : 'تم استخدام مكافأة الدفع السابق لهذا الحساب بالفعل.'}</p>
      {claim.subscriptionExpiresAt && <p className="mt-1 text-[11px] text-slate-400">ينتهي الاستحقاق: {new Date(claim.subscriptionExpiresAt).toLocaleString('ar')}</p>}
    </section>
  );
}
