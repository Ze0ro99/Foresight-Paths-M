'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AppLocale } from '@/lib/types';
import { usePiSession } from '@/components/auth/PiSessionProvider';

type PromotionStatus = {
  status?: 'unavailable' | 'disabled' | 'not_started' | 'active' | 'ended' | 'reconciliation_pending' | string;
  enabled?: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  completedUses?: number;
  requiredUses?: number;
  rewardDays?: number;
  granted?: boolean;
  grant?: { grantId?: string; grantedAt?: string; rewardDays?: number } | null;
};

type Props = { locale: AppLocale };

function formatDate(value: string | null | undefined, locale: AppLocale) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(locale === 'ar' ? 'ar' : locale);
}

export default function ServiceFiveUsePromotionPanel({ locale }: Props) {
  const { status: sessionStatus } = usePiSession();
  const [promotion, setPromotion] = useState<PromotionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isArabic = locale === 'ar';

  const refresh = useCallback(async () => {
    if (sessionStatus !== 'authenticated') {
      setPromotion(null);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/pi/services/promotion/status', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      });
      const payload = await response.json().catch(() => null) as { ok?: boolean; promotion?: PromotionStatus } | null;
      if (!response.ok || payload?.ok !== true || !payload.promotion) {
        setError(isArabic ? 'تقدم الحملة غير متاح حالياً.' : 'Promotion progress is temporarily unavailable.');
        return;
      }
      setPromotion(payload.promotion);
      setError('');
    } catch {
      setError(isArabic ? 'تعذر الاتصال بدفتر مكافآت الخدمات.' : 'The service reward ledger could not be reached.');
    } finally {
      setBusy(false);
    }
  }, [isArabic, sessionStatus]);

  useEffect(() => {
    const initial = window.setTimeout(() => { void refresh(); }, 0);
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    window.addEventListener('foresight:entitlement-updated', onFocus);
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('foresight:entitlement-updated', onFocus);
    };
  }, [refresh]);

  if (sessionStatus !== 'authenticated') return null;

  const completed = Math.max(0, Math.min(5, Number(promotion?.completedUses ?? 0)));
  const granted = promotion?.granted === true;
  const active = promotion?.status === 'active';
  const notStarted = promotion?.status === 'not_started' && promotion?.enabled === true;
  const ended = promotion?.status === 'ended';
  const disabled = promotion?.enabled !== true && !granted && !ended;

  return (
    <section className="overflow-hidden rounded-2xl border border-amber-200/20 bg-[radial-gradient(ellipse_at_top_right,rgba(217,119,6,0.14),transparent_55%),linear-gradient(135deg,#101523,#151224)] p-4 text-white md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-200/70">SERVICE REWARD · 14 DAYS FREE</p>
          <h3 className="mt-1 text-base font-bold text-white">
            {isArabic ? 'مكافأة خمس خدمات' : 'Five-use service reward'}
          </h3>
          <p className="mt-1 max-w-2xl text-xs leading-6 text-slate-300">
            {isArabic
              ? 'أكمل خمس عمليات فحص Link Sentinel مدفوعة ومتحققاً من استخدامها خلال نافذة الحملة لتحصل على 14 يوماً مجانياً من Premium. يبدأ العداد عند أول استخدام مؤهل. الخدمات الأخرى لن تُحتسب حتى يرتبط استخدامها بدفتر إثبات مستقل.'
              : 'Complete and consume five paid Link Sentinel inspections during the seven-day campaign window to earn 14 free days of Premium. The window starts with the first eligible use. Other services will count only after their own verified usage ledgers are integrated.'}
          </p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={busy} className="rounded-lg border border-amber-100/15 px-3 py-2 text-[10px] font-semibold text-amber-100 hover:bg-amber-100/[0.05] disabled:opacity-40">
          {busy ? (isArabic ? 'جارٍ التحديث…' : 'Refreshing…') : (isArabic ? 'تحديث التقدم' : 'Refresh progress')}
        </button>
      </div>

      {error && <p role="status" className="mt-3 text-xs text-amber-100">{error}</p>}

      <div className="mt-4 flex gap-2" aria-label={isArabic ? 'عدد الاستخدامات المؤهلة' : 'Eligible completed uses'}>
        {Array.from({ length: 5 }, (_, index) => (
          <span key={index} className={'h-2.5 flex-1 rounded-full ' + (index < completed ? 'bg-amber-300 shadow-[0_0_12px_rgba(252,211,77,0.35)]' : 'bg-white/10')} />
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-amber-100">
          {completed}/5 {isArabic ? 'استخدامات مكتملة' : 'completed and consumed uses'}
        </span>
        {granted ? (
          <span className="rounded-full border border-emerald-200/25 bg-emerald-200/[0.08] px-3 py-1 text-emerald-100">
            {isArabic ? 'مكافأة 30 يوماً مُنحت' : '30-day reward granted'}
          </span>
        ) : ended ? (
          <span className="rounded-full border border-slate-200/15 px-3 py-1 text-slate-300">
            {isArabic ? 'انتهت الحملة' : 'Campaign ended'}
          </span>
        ) : active ? (
          <span className="rounded-full border border-amber-100/15 px-3 py-1 text-amber-100">
            {isArabic ? 'الحملة نشطة' : 'Campaign active'}
          </span>
        ) : notStarted ? (
          <span className="rounded-full border border-amber-100/15 px-3 py-1 text-amber-100">
            {isArabic ? 'بانتظار أول استخدام' : 'Waiting for first use'}
          </span>
        ) : disabled ? (
          <span className="rounded-full border border-white/10 px-3 py-1 text-slate-300">
            {isArabic ? 'الحملة غير مفعلة بعد' : 'Campaign not enabled'}
          </span>
        ) : null}
      </div>

      {(promotion?.startsAt || promotion?.endsAt) && (
        <div className="mt-3 grid gap-2 rounded-xl border border-white/[0.07] bg-black/20 p-3 text-[10px] text-slate-300 sm:grid-cols-2">
          <p>{isArabic ? 'بداية النافذة' : 'Window starts'}: <span className="text-white">{formatDate(promotion.startsAt, locale)}</span></p>
          <p>{isArabic ? 'نهاية النافذة' : 'Window ends'}: <span className="text-white">{formatDate(promotion.endsAt, locale)}</span></p>
        </div>
      )}

      {granted && promotion?.grant?.grantedAt && (
        <p className="mt-3 text-[11px] leading-5 text-emerald-100">
          {isArabic ? 'تاريخ المنح' : 'Reward issued'}: {formatDate(promotion.grant.grantedAt, locale)} · {promotion.grant.rewardDays ?? 14} {isArabic ? 'يوماً' : 'days'}
        </p>
      )}

      <p className="mt-3 text-[10px] leading-5 text-slate-400">
        {isArabic
          ? 'يُحتسب كل paymentId مرة واحدة فقط بعد اكتمال الفحص واستهلاك الرصيد. تنتهي أهلية المنح بعد سبعة أيام؛ المكافآت التي مُنحت قبل الانتهاء تبقى صالحة لمدة 30 يوماً.'
          : 'Each verified payment ID counts once, only after the scan completes and its credit is consumed. No new reward is granted after seven days; rewards earned before expiry remain valid for 30 days.'}
      </p>
    </section>
  );
}
