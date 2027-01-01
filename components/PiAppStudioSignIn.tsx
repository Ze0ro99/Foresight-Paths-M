'use client';

import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';

import { usePiSession } from '@/components/auth/PiSessionProvider';
import type { AppLocale } from '@/lib/types';
import { LogIn, LogOut, UserRound } from 'lucide-react';

type Props = { locale?: AppLocale; compact?: boolean };

const COPY: Record<AppLocale, { signIn: string; working: string; signOut: string; unavailable: string; oauth: string; loading: string }> = withLocaleTreeFallback({
  ar: { signIn: 'الدخول عبر Pi', working: 'جارٍ التحقق…', signOut: 'خروج', unavailable: 'افتح التطبيق داخل Pi Browser', oauth: 'Pi OAuth', loading: 'التحقق من الجلسة' },
  en: { signIn: 'Sign in with Pi', working: 'Verifying…', signOut: 'Sign out', unavailable: 'Open this app in Pi Browser', oauth: 'Pi OAuth', loading: 'Checking session' },
  fr: { signIn: 'Connexion avec Pi', working: 'Vérification…', signOut: 'Déconnexion', unavailable: 'Ouvrez l’application dans Pi Browser', oauth: 'Pi OAuth', loading: 'Vérification de session' },
  id: { signIn: 'Masuk dengan Pi', working: 'Memverifikasi…', signOut: 'Keluar', unavailable: 'Buka aplikasi di Pi Browser', oauth: 'Pi OAuth', loading: 'Memeriksa sesi' },
  vi: { signIn: 'Đăng nhập bằng Pi', working: 'Đang xác minh…', signOut: 'Đăng xuất', unavailable: 'Mở ứng dụng trong Pi Browser', oauth: 'Pi OAuth', loading: 'Đang kiểm tra phiên' },
});

export default function PiAppStudioSignIn({ locale = 'en', compact = false }: Props) {
  const copy = COPY[locale] ?? COPY.en;
  const { status, user, busy, error, signIn, signInWithOAuth, signOut, clearError } = usePiSession();
  const buttonBase = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200 disabled:cursor-wait disabled:opacity-60';

  if (status === 'loading') {
    return <span aria-live="polite" aria-label={copy.loading} className={buttonBase + ' border-white/10 bg-white/[0.03] text-slate-400'}><UserRound className="h-3.5 w-3.5" aria-hidden="true" /><span className={compact ? 'hidden min-[480px]:inline' : undefined}>{copy.loading}</span></span>;
  }

  if (status === 'authenticated' && user) {
    return (
      <div className="inline-flex min-w-0 items-center gap-1.5">
        <span className="inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg border border-emerald-300/20 bg-emerald-300/[0.06] px-2.5 text-[11px] font-semibold text-emerald-100" title={user.username}>
          <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="max-w-16 truncate sm:max-w-36">π {user.username}</span>
        </span>
        <button type="button" disabled={busy} onClick={() => { clearError(); void signOut(); }} aria-label={copy.signOut} title={copy.signOut} className={buttonBase + ' border-white/10 bg-white/[0.025] text-slate-300 hover:border-rose-300/40 hover:text-rose-100'}>
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          {!compact && <span className="hidden md:inline">{copy.signOut}</span>}
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col items-end gap-1">
      <div className="flex items-center gap-1.5">
        <button type="button" disabled={busy} aria-label={busy ? copy.working : copy.signIn} title={busy ? copy.working : copy.signIn} onClick={() => { clearError(); void signIn().catch(() => undefined); }} className={buttonBase + ' border-violet-300/30 bg-violet-300/[0.09] text-violet-100 hover:border-violet-200/60 hover:bg-violet-300/[0.15]'}>
          <LogIn className="h-3.5 w-3.5" aria-hidden="true" /><span className={compact ? 'hidden min-[480px]:inline' : undefined}>{busy ? copy.working : copy.signIn}</span>
        </button>
        {process.env.NEXT_PUBLIC_PI_OAUTH_CLIENT_ID && process.env.NEXT_PUBLIC_PI_OAUTH_REDIRECT_URI && (
          <button type="button" disabled={busy} onClick={() => { clearError(); void signInWithOAuth().catch(() => undefined); }} className={buttonBase + ' border-white/10 bg-white/[0.025] text-slate-300 hover:border-cyan-200/40 hover:text-cyan-100'} title={copy.oauth}>
            <span>{copy.oauth}</span>
          </button>
        )}
      </div>
      {error && <span role="alert" className="max-w-[220px] text-end text-[10px] text-rose-300">{error || copy.unavailable}</span>}
    </div>
  );
}
