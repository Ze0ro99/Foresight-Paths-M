'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BadgeCheck,
  CalendarClock,
  Check,
  CircleAlert,
  Copy,
  Crown,
  Gift,
  ShieldCheck,
  UserRound,
  Wallet,
} from 'lucide-react';
import { usePiSession } from '@/components/auth/PiSessionProvider';
import type { AppLocale } from '@/lib/types';
import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';

type MembershipState = 'loading' | 'active' | 'inactive' | 'unavailable' | 'signed_out';

type MembershipSnapshot = {
  state: MembershipState;
  expiresAt: string | null;
};

type MembershipResponse = {
  authenticated?: boolean;
  active?: boolean;
  status?: string;
  planKey?: string | null;
  expiresAt?: string | null;
};

const COPY: Record<AppLocale, {
  eyebrow: string;
  title: string;
  subtitle: string;
  piAccount: string;
  verified: string;
  signedOut: string;
  accountName: string;
  membership: string;
  checking: string;
  premiumActive: string;
  expires: string;
  inactive: string;
  unavailable: string;
  signIn: string;
  retry: string;
  reputation: string;
  reputationPending: string;
  reputationExplanation: string;
  wallet: string;
  walletDescription: string;
  referrals: string;
  referralsDescription: string;
  privacy: string;
  privacyDescription: string;
  noUid: string;
  walletAddress: string;
  revealWalletAddress: string;
  copyWalletAddress: string;
  walletAddressCopied: string;
  walletAddressFailed: string;
  kycUnavailable: string;
}> = withLocaleTreeFallback({
  en: {
    eyebrow: 'ACCOUNT & IDENTITY',
    title: 'Your Pi profile',
    subtitle: 'A single account view for your verified Pi session, membership and Foresight services.',
    piAccount: 'Pi account',
    verified: 'Pi identity verified by the platform',
    signedOut: 'Sign in with Pi to load your private account status.',
    accountName: 'Pi username',
    membership: 'Premium membership',
    checking: 'Checking the server-side entitlement ledger…',
    premiumActive: 'Premium access is active',
    expires: 'Valid until',
    inactive: 'No active Premium entitlement was found for this account.',
    unavailable: 'Membership status cannot be verified right now. No badge or paid access is assumed.',
    signIn: 'Sign in with Pi',
    retry: 'Refresh status',
    reputation: 'Contribution reputation',
    reputationPending: 'Not issued yet',
    reputationExplanation: 'Reputation and contribution badges will appear only after verified community events, anti-abuse review and an appeal process are operating. No score is estimated or fabricated.',
    wallet: 'Foresight wallet',
    walletDescription: 'Open your read-only Pi receipt, membership and internal PFO/PFOs account view.',
    referrals: 'Referral rewards',
    referralsDescription: 'Review referral eligibility and any server-verified rewards.',
    privacy: 'Profile privacy',
    privacyDescription: 'This page does not expose your Pi UID, private wallet credentials or payment identifiers.',
    noUid: 'Private Pi identifiers are not displayed here.',
    walletAddress: 'Pi wallet address',
    revealWalletAddress: 'Reveal wallet address',
    copyWalletAddress: 'Copy address',
    walletAddressCopied: 'Wallet address copied.',
    walletAddressFailed: 'Pi did not return a wallet address for this request. Open the Wallet portal or try again.',
    kycUnavailable: 'KYC status is not provided by this verified identity response and is not inferred here.',
  },
  ar: {
    eyebrow: 'الحساب والهوية',
    title: 'ملفك الشخصي على Pi',
    subtitle: 'واجهة موحدة لحالة جلسة Pi الموثقة وعضويتك وخدمات Foresight.',
    piAccount: 'حساب Pi',
    verified: 'تم التحقق من هوية Pi عبر المنصة',
    signedOut: 'سجّل الدخول عبر Pi لعرض حالة حسابك الخاصة.',
    accountName: 'اسم مستخدم Pi',
    membership: 'العضوية المميزة',
    checking: 'يجري التحقق من سجل الاستحقاق على الخادم…',
    premiumActive: 'العضوية المميزة نشطة',
    expires: 'صالحة حتى',
    inactive: 'لا يوجد استحقاق Premium نشط لهذا الحساب.',
    unavailable: 'تعذر التحقق من حالة العضوية حالياً. لن نفترض وجود شارة أو صلاحية مدفوعة.',
    signIn: 'تسجيل الدخول عبر Pi',
    retry: 'تحديث الحالة',
    reputation: 'سمعة المساهمات',
    reputationPending: 'لم تُحتسب بعد',
    reputationExplanation: 'لن تظهر السمعة وشارات المساهمة إلا بعد تفعيل أحداث مجتمع موثقة ومراجعة إساءة الاستخدام ومسار الاعتراض. لا نعرض نقاطاً تقديرية أو مختلقة.',
    wallet: 'محفظة Foresight',
    walletDescription: 'افتح عرض إيصالات Pi والعضوية وحساب نقاط PFO/PFOs للقراءة فقط.',
    referrals: 'مكافآت الإحالة',
    referralsDescription: 'راجع أهلية الإحالات وأي مكافآت تحقق منها الخادم.',
    privacy: 'خصوصية الملف الشخصي',
    privacyDescription: 'لا تعرض هذه الصفحة معرّف Pi أو بيانات اعتماد المحفظة الخاصة أو معرفات المدفوعات.',
    noUid: 'لا نعرض معرّفات Pi الخاصة هنا.',
    walletAddress: 'عنوان محفظة Pi',
    revealWalletAddress: 'إظهار عنوان المحفظة',
    copyWalletAddress: 'نسخ العنوان',
    walletAddressCopied: 'تم نسخ عنوان المحفظة.',
    walletAddressFailed: 'لم يُرجع Pi عنوان محفظة لهذا الطلب. افتح بوابة المحفظة أو حاول مجدداً.',
    kycUnavailable: 'حالة KYC غير متاحة في استجابة الهوية الموثقة هذه، ولا نستنتجها أو نضع لها شارة.',
  },
  fr: {
    eyebrow: 'COMPTE ET IDENTITÉ',
    title: 'Votre profil Pi',
    subtitle: 'Un espace unifié pour votre session Pi vérifiée, votre adhésion et les services Foresight.',
    piAccount: 'Compte Pi',
    verified: 'Identité Pi vérifiée par la plateforme',
    signedOut: 'Connectez-vous avec Pi pour consulter votre statut privé.',
    accountName: 'Nom d’utilisateur Pi',
    membership: 'Adhésion Premium',
    checking: 'Vérification des droits côté serveur…',
    premiumActive: 'Accès Premium actif',
    expires: 'Valide jusqu’au',
    inactive: 'Aucun droit Premium actif trouvé pour ce compte.',
    unavailable: 'Le statut ne peut pas être vérifié. Aucun badge ni accès payant n’est supposé.',
    signIn: 'Se connecter avec Pi',
    retry: 'Actualiser le statut',
    reputation: 'Réputation des contributions',
    reputationPending: 'Pas encore attribuée',
    reputationExplanation: 'Les badges ne seront affichés qu’après la vérification des événements communautaires, la lutte contre les abus et un processus d’appel.',
    wallet: 'Portefeuille Foresight',
    walletDescription: 'Consultez vos reçus Pi, votre adhésion et vos comptes internes PFO/PFOs.',
    referrals: 'Récompenses de parrainage',
    referralsDescription: 'Consultez votre admissibilité et les récompenses vérifiées côté serveur.',
    privacy: 'Confidentialité du profil',
    privacyDescription: 'Cette page ne révèle ni UID Pi, ni identifiants privés de portefeuille ou de paiement.',
    noUid: 'Les identifiants Pi privés ne sont pas affichés.',
    walletAddress: 'Adresse du portefeuille Pi',
    revealWalletAddress: 'Afficher l’adresse du portefeuille',
    copyWalletAddress: 'Copier l’adresse',
    walletAddressCopied: 'Adresse du portefeuille copiée.',
    walletAddressFailed: 'Pi n’a pas renvoyé d’adresse pour cette demande. Ouvrez le portefeuille ou réessayez.',
    kycUnavailable: 'Le statut KYC ne figure pas dans cette réponse d’identité vérifiée et n’est pas déduit ici.',
  },
});

function formatExpiry(value: string | null, locale: AppLocale) {
  if (!value) return null;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || timestamp <= Date.now()) return null;
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(timestamp);
  } catch {
    return new Date(timestamp).toISOString().slice(0, 10);
  }
}

export default function PiProfileOverview({ locale }: { locale: AppLocale }) {
  const copy = COPY[locale];
  const { status: sessionStatus, user, signIn, busy, authenticateWithPi } = usePiSession();
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletNotice, setWalletNotice] = useState('');
  const [membership, setMembership] = useState<MembershipSnapshot>({
    state: 'loading',
    expiresAt: null,
  });

  const refreshMembership = useCallback(async (signal?: AbortSignal) => {
    if (sessionStatus !== 'authenticated' || !user?.uid) return;

    try {
      const response = await fetch('/api/pi/subscriptions/status', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal,
      });
      const payload = await response.json().catch(() => ({})) as MembershipResponse;
      if (signal?.aborted) return;

      const expiry = typeof payload.expiresAt === 'string' ? payload.expiresAt : null;
      const expiryTimestamp = expiry ? Date.parse(expiry) : Number.NaN;
      const confirmedActive =
        response.ok &&
        payload.authenticated === true &&
        payload.active === true &&
        payload.planKey === 'monthly-30d' &&
        Number.isFinite(expiryTimestamp) &&
        expiryTimestamp > Date.now();

      if (confirmedActive) {
        setMembership({ state: 'active', expiresAt: expiry });
      } else if (response.status === 401 || payload.authenticated === false) {
        setMembership({ state: 'signed_out', expiresAt: null });
      } else if (response.ok && payload.authenticated === true && payload.active === false) {
        setMembership({ state: 'inactive', expiresAt: null });
      } else {
        setMembership({ state: 'unavailable', expiresAt: null });
      }
    } catch {
      if (!signal?.aborted) setMembership({ state: 'unavailable', expiresAt: null });
    }
  }, [sessionStatus, user?.uid]);

  useEffect(() => {
    if (sessionStatus !== 'authenticated' || !user?.uid) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void refreshMembership(controller.signal);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [refreshMembership, sessionStatus, user?.uid]);

  const expiryLabel = useMemo(
    () => formatExpiry(membership.expiresAt, locale),
    [membership.expiresAt, locale],
  );

  const revealWalletAddress = async () => {
    if (!signedIn || walletBusy) return;
    setWalletBusy(true);
    setWalletNotice('');
    try {
      const result = await authenticateWithPi(['wallet_address']);
      const address = result.user.wallet_address;
      if (typeof address !== 'string' || !address.trim()) {
        throw new Error('wallet_address scope returned no address');
      }
      setWalletAddress(address.trim());
    } catch {
      setWalletNotice(copy.walletAddressFailed);
    } finally {
      setWalletBusy(false);
    }
  };

  const copyWalletAddress = async () => {
    if (!walletAddress) return;
    try {
      await navigator.clipboard.writeText(walletAddress);
      setWalletNotice(copy.walletAddressCopied);
    } catch {
      setWalletNotice(copy.walletAddressFailed);
    }
  };

  const signedIn = sessionStatus === 'authenticated' && Boolean(user?.uid);
  const displayMembershipState: MembershipState = sessionStatus === 'loading'
    ? 'loading'
    : sessionStatus !== 'authenticated'
      ? 'signed_out'
      : !user?.uid
        ? 'unavailable'
        : membership.state;
  const initials = (user?.username?.trim()?.[0] || 'π').toUpperCase();

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-3xl border border-cyan-300/15 bg-[radial-gradient(ellipse_at_top_left,_rgba(34,211,238,0.12),_transparent_55%),linear-gradient(145deg,#111827,#090d17)] p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex min-w-0 items-center gap-4">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl border border-cyan-200/25 bg-cyan-200/10 text-2xl font-bold text-cyan-100">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-[0.22em] text-cyan-200/70">{copy.eyebrow}</p>
              <h2 className="mt-1 truncate text-2xl font-bold text-white">{user?.username || copy.title}</h2>
              <p className="mt-1 text-xs leading-5 text-slate-300">{copy.subtitle}</p>
            </div>
          </div>
          {displayMembershipState === 'active' && expiryLabel && (
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-200/30 bg-amber-200/10 px-3 py-2 text-xs font-semibold text-amber-100">
              <Crown className="h-4 w-4" aria-hidden="true" />
              <span>Premium</span>
              <BadgeCheck className="h-4 w-4" aria-label={copy.premiumActive} />
            </div>
          )}
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
          {signedIn ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200/25 bg-emerald-200/[0.07] px-3 py-2 text-emerald-100">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {copy.verified}
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-2 text-slate-300">
              <UserRound className="h-4 w-4" aria-hidden="true" />
              {copy.signedOut}
            </span>
          )}
          <span className="text-[11px] text-slate-500">{copy.noUid}</span>
          <span className="text-[11px] text-slate-500">{copy.kycUnavailable}</span>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-5">
          <div className="flex items-center gap-2">
            <Crown className="h-5 w-5 text-amber-200" aria-hidden="true" />
            <h3 className="text-sm font-bold text-white">{copy.membership}</h3>
          </div>
          <div className="mt-4 min-h-16">
            {displayMembershipState === 'loading' && <p className="text-sm text-slate-300">{copy.checking}</p>}
            {displayMembershipState === 'active' && expiryLabel && (
              <div>
                <p className="font-semibold text-emerald-100">{copy.premiumActive}</p>
                <p className="mt-2 flex items-center gap-2 text-xs text-slate-300">
                  <CalendarClock className="h-4 w-4 text-cyan-200" aria-hidden="true" />
                  {copy.expires}: {expiryLabel}
                </p>
              </div>
            )}
            {displayMembershipState === 'inactive' && <p className="text-sm text-slate-300">{copy.inactive}</p>}
            {displayMembershipState === 'unavailable' && <p role="status" className="text-sm text-amber-100">{copy.unavailable}</p>}
            {displayMembershipState === 'signed_out' && <p className="text-sm text-slate-300">{copy.signedOut}</p>}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {!signedIn && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void signIn().catch(() => undefined)}
                className="min-h-10 rounded-lg border border-cyan-200/30 bg-cyan-200/[0.08] px-3 text-xs font-semibold text-cyan-100 hover:bg-cyan-200/[0.14] disabled:opacity-50"
              >
                {copy.signIn}
              </button>
            )}
            {signedIn && (
              <button
                type="button"
                onClick={() => {
                  setMembership({ state: 'loading', expiresAt: null });
                  void refreshMembership();
                }}
                className="min-h-10 rounded-lg border border-white/10 px-3 text-xs font-semibold text-slate-200 hover:bg-white/[0.06]"
              >
                {copy.retry}
              </button>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-violet-200/15 bg-violet-200/[0.035] p-5">
          <div className="flex items-center gap-2">
            <BadgeCheck className="h-5 w-5 text-violet-200" aria-hidden="true" />
            <h3 className="text-sm font-bold text-white">{copy.reputation}</h3>
          </div>
          <p className="mt-4 text-sm font-semibold text-violet-100">{copy.reputationPending}</p>
          <p className="mt-2 text-xs leading-6 text-slate-300">{copy.reputationExplanation}</p>
        </section>

        <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-5">
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-cyan-200" aria-hidden="true" />
            <h3 className="text-sm font-bold text-white">{copy.wallet}</h3>
          </div>
          <p className="mt-3 text-xs leading-6 text-slate-300">{copy.walletDescription}</p>
          <p className="mt-4 text-xs font-semibold text-slate-200">{copy.walletAddress}</p>
          {walletAddress ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded-lg border border-white/10 bg-black/20 p-2 text-[11px] text-cyan-100">{walletAddress}</code>
              <button type="button" onClick={() => void copyWalletAddress()} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs font-semibold text-slate-200 hover:bg-white/[0.06]">
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {copy.copyWalletAddress}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={!signedIn || walletBusy}
              onClick={() => void revealWalletAddress()}
              className="mt-2 min-h-10 rounded-lg border border-cyan-200/25 bg-cyan-200/[0.06] px-3 text-xs font-semibold text-cyan-100 hover:bg-cyan-200/[0.12] disabled:opacity-50"
            >
              {walletBusy ? copy.checking : copy.revealWalletAddress}
            </button>
          )}
          {walletNotice && <p role="status" className="mt-2 text-xs text-slate-300">{walletNotice}</p>}
          <Link href="/portals/wallet" className="mt-4 inline-flex min-h-9 items-center text-xs font-semibold text-cyan-200 hover:text-cyan-100">
            {copy.wallet}
          </Link>
        </section>

        <Link href="/portals/referral-rewards" className="group rounded-2xl border border-white/10 bg-white/[0.025] p-5 transition hover:border-cyan-200/30 hover:bg-white/[0.045]">
          <div className="flex items-center gap-2">
            <Gift className="h-5 w-5 text-cyan-200" aria-hidden="true" />
            <h3 className="text-sm font-bold text-white">{copy.referrals}</h3>
          </div>
          <p className="mt-3 text-xs leading-6 text-slate-300">{copy.referralsDescription}</p>
        </Link>
      </div>

      <section className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        <div>
          <h3 className="text-xs font-semibold text-slate-200">{copy.privacy}</h3>
          <p className="mt-1 text-xs leading-6 text-slate-400">{copy.privacyDescription}</p>
        </div>
      </section>
    </div>
  );
}
