'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { usePiSession } from '@/components/auth/PiSessionProvider';
import type { AppLocale } from '@/lib/types';

type CampaignStatus = {
  campaignActive?: boolean;
  endsAt?: string;
  serverNow?: string;
  nominatedCount?: number;
  confirmedCount?: number;
  confirmedReferrerUid?: string | null;
  rewarded?: boolean;
  rewardDays?: number;
  subscriptionExpiresAt?: string | null;
};

const words = {
  ar: {
    title: 'حملة تعويض المجتمع — لمدة 30 ساعة',
    intro: 'هذه حملة تعويض استثنائية لمرة واحدة. أدخل مُعرّفات Pi الخمسة للأشخاص الذين أحلتهم، وعلى كل واحد منهم تسجيل الدخول وتأكيد أن إحالتك كانت سبب انضمامه.',
    timer: 'الوقت المتبقي',
    nominate: 'إرسال المعرّفات الخمسة',
    referred: 'مُعرّفات Pi للأشخاص الخمسة',
    confirmTitle: 'تأكيد الشخص الذي أحالك',
    confirmHelp: 'أدخل مُعرّف Pi للشخص الذي أحالك. يجب أن يكون قد أضاف مُعرّفك ضمن قائمته أولاً.',
    referrer: 'مُعرّف Pi للمُحيل',
    confirm: 'تأكيد الإحالة',
    progress: 'تقدم التأكيدات',
    reward: 'مكافأة 45 يومًا',
    awarded: 'اكتملت المطابقة وسُجّل للمُحيل استحقاق مجاني لمدة 45 يومًا.',
    expiry: 'انتهاء الاستحقاق',
    submitted: 'تم تسجيل قائمتك. ننتظر تأكيد الأشخاص الخمسة من حساباتهم.',
    confirmed: 'تم تسجيل تأكيدك مرة واحدة.',
    closed: 'انتهت نافذة الحملة.',
    signin: 'سجّل الدخول عبر Pi للمشاركة في حملة التعويض.',
    saveError: 'تعذر حفظ الطلب. لم تُمنح أي مكافأة؛ أعد المحاولة.',
    exactlyFive: 'أدخل خمسة مُعرّفات مختلفة.',
    alreadyConfirmed: 'تم تسجيل تأكيدك مسبقًا ولا يمكن تكراره.',
    mismatch: 'سجل الإحالة السابق يربط حسابك بمُحيل آخر؛ لا يمكن تغيير الإحالة ضمن حملة التعويض.',
    oneTime: 'مسموح بإرسال قائمة واحدة لكل مُحيل، ولكل مُحال تأكيد واحد فقط. لا تُحتسب الإحالات دون تطابق الطرفين.',
    loading: 'جارٍ التحقق من الحملة…',
  },
  en: {
    title: 'Community compensation — 30-hour window',
    intro: 'This is a one-time compensation campaign. A referrer submits five Pi UIDs; each of those five people must sign in and confirm from their own Pi account that this person referred them.',
    timer: 'Time remaining',
    nominate: 'Submit five UIDs',
    referred: 'Pi UIDs of the five people you referred',
    confirmTitle: 'Confirm who referred you',
    confirmHelp: 'Enter the Pi UID of the person who referred you. They must first have submitted your UID in their list.',
    referrer: 'Referrer Pi UID',
    confirm: 'Confirm referral',
    progress: 'Confirmation progress',
    reward: '45-day reward',
    awarded: 'All five matches are verified. A 45-day free entitlement has been recorded for the referrer.',
    expiry: 'Entitlement expiry',
    submitted: 'Your list is recorded. We are waiting for the five people to confirm from their own accounts.',
    confirmed: 'Your confirmation was recorded once.',
    closed: 'The campaign window has closed.',
    signin: 'Sign in with Pi to join the compensation campaign.',
    saveError: 'Could not save the request. No reward was granted; please retry.',
    exactlyFive: 'Enter five distinct Pi UIDs.',
    alreadyConfirmed: 'Your confirmation is already recorded and cannot be repeated.',
    mismatch: 'Your existing referral record points to a different referrer. The original attribution cannot be changed in this compensation campaign.',
    oneTime: 'One list per referrer and one confirmation per referred user. Rewards require both sides to match.',
    loading: 'Checking campaign…',
  },
} as const;

function formatRemaining(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
}

export default function CommunityCompensationCampaign({ locale }: { locale: AppLocale }) {
  const { status: sessionStatus, user } = usePiSession();
  const copy = words[locale === 'ar' ? 'ar' : 'en'];
  const [campaign, setCampaign] = useState<CampaignStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [now, setNow] = useState(0);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [uids, setUids] = useState(['', '', '', '', '']);
  const [referrerUid, setReferrerUid] = useState('');

  const refresh = useCallback(async () => {
    if (sessionStatus !== 'authenticated' || !user) return;
    try {
      const response = await fetch('/api/pi/community-compensation', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || copy.saveError);
      setCampaign(payload as CampaignStatus);
      const serverNow = Date.parse(String(payload.serverNow ?? ''));
      if (Number.isFinite(serverNow)) setServerOffsetMs(serverNow - Date.now());
      setNow(Date.now());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.saveError);
    } finally {
      setLoading(false);
    }
  }, [copy.saveError, sessionStatus, user]);

  useEffect(() => {
    if (sessionStatus !== 'authenticated' || !user) return;
    let active = true;
    void fetch('/api/pi/community-compensation', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || copy.saveError);
        return payload as CampaignStatus;
      })
      .then((payload) => {
        if (!active) return;
        setCampaign(payload);
        const serverNow = Date.parse(String(payload.serverNow ?? ''));
        if (Number.isFinite(serverNow)) setServerOffsetMs(serverNow - Date.now());
        setNow(Date.now());
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : copy.saveError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [copy.saveError, sessionStatus, user]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const remaining = useMemo(() => {
    if (!campaign?.endsAt) return 0;
    return Math.max(0, Date.parse(campaign.endsAt) - (now + serverOffsetMs));
  }, [campaign?.endsAt, now, serverOffsetMs]);

  async function send(action: 'submit_nominations' | 'confirm_referrer') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const body = action === 'submit_nominations'
        ? { action, referredUids: uids.map((value) => value.trim()) }
        : { action, referrerUid: referrerUid.trim() };
      const response = await fetch('/api/pi/community-compensation', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
      });
      const payload = await response.json();
      if (!response.ok || payload.ok !== true) {
        const status = String(payload.status || '');
        if (status === 'exactly_five_distinct_pi_uids_required') throw new Error(copy.exactlyFive);
        if (status === 'already_confirmed_for_another_referrer') throw new Error(copy.alreadyConfirmed);
        if (status === 'existing_referral_attribution_mismatch') throw new Error(copy.mismatch);
        throw new Error(payload.error || copy.saveError);
      }
      setNotice(action === 'submit_nominations' ? copy.submitted : copy.confirmed);
      if (action === 'submit_nominations') setUids(['', '', '', '', '']);
      if (action === 'confirm_referrer') setReferrerUid('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.saveError);
    } finally {
      setBusy(false);
    }
  }

  if (sessionStatus !== 'authenticated' || !user || loading || !campaign?.campaignActive || remaining <= 0) return null;

  const nominated = Number(campaign.nominatedCount ?? 0);
  const confirmed = Number(campaign.confirmedCount ?? 0);
  const alreadyConfirmed = Boolean(campaign.confirmedReferrerUid);
  const rtl = locale === 'ar';

  return (
    <section className="mb-5 rounded-2xl border border-amber-300/25 bg-gradient-to-br from-amber-300/[0.09] via-[#111322] to-cyan-300/[0.04] p-4 shadow-xl sm:p-6" dir={rtl ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex rounded-full border border-amber-200/25 bg-amber-100/10 px-3 py-1 text-[11px] font-semibold text-amber-100">{copy.reward}</span>
          <h2 className="mt-3 text-lg font-bold text-white sm:text-xl">{copy.title}</h2>
          <p className="mt-2 max-w-4xl text-sm leading-7 text-slate-300">{copy.intro}</p>
        </div>
        <div className="min-w-28 rounded-xl border border-amber-200/20 bg-black/25 px-4 py-3 text-center">
          <div className="text-[10px] text-slate-400">{copy.timer}</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-100">{formatRemaining(remaining)}</div>
        </div>
      </div>

      {campaign.rewarded ? (
        <div className="mt-5 rounded-xl border border-emerald-300/20 bg-emerald-300/[0.08] p-4">
          <p className="text-sm font-semibold text-emerald-100">{copy.awarded}</p>
          {campaign.subscriptionExpiresAt && <p className="mt-1 text-xs text-emerald-100/70">{copy.expiry}: {new Date(campaign.subscriptionExpiresAt).toLocaleString(rtl ? 'ar' : 'en')}</p>}
        </div>
      ) : (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <h3 className="text-sm font-semibold text-white">{copy.referred}</h3>
            <div className="mt-3 grid gap-2">
              {uids.map((value, index) => (
                <input key={index} value={value} onChange={(event) => setUids((current) => current.map((item, i) => i === index ? event.target.value : item))} placeholder={`Pi UID ${index + 1}`} className="min-h-10 w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm text-white outline-none focus:border-cyan-200/50" maxLength={160} />
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-400">{copy.progress}: {nominated}/5 · {confirmed}/5</span>
              <button type="button" disabled={busy || nominated === 5 || uids.some((value) => !value.trim())} onClick={() => void send('submit_nominations')} className="min-h-10 rounded-lg bg-cyan-200 px-4 text-xs font-bold text-slate-950 disabled:opacity-40">{copy.nominate}</button>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <h3 className="text-sm font-semibold text-white">{copy.confirmTitle}</h3>
            <p className="mt-2 text-xs leading-6 text-slate-400">{copy.confirmHelp}</p>
            <input value={referrerUid} onChange={(event) => setReferrerUid(event.target.value)} placeholder={copy.referrer} className="mt-3 min-h-10 w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm text-white outline-none focus:border-cyan-200/50" maxLength={160} disabled={alreadyConfirmed} />
            <button type="button" disabled={busy || alreadyConfirmed || !referrerUid.trim()} onClick={() => void send('confirm_referrer')} className="mt-3 min-h-10 rounded-lg border border-amber-200/30 px-4 text-xs font-semibold text-amber-100 disabled:opacity-40">{alreadyConfirmed ? copy.alreadyConfirmed : copy.confirm}</button>
          </div>
        </div>
      )}

      {error && <p role="alert" className="mt-3 text-xs text-rose-300">{error}</p>}
      {notice && <p role="status" className="mt-3 text-xs text-emerald-200">{notice}</p>}
      <p className="mt-4 border-t border-white/10 pt-3 text-[11px] leading-6 text-slate-500">{copy.oneTime}</p>
    </section>
  );
}
