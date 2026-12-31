'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Check, LogOut, ShieldCheck, UserRound, Wallet } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';
import {
  getServerLocaleSnapshot,
  getStoredLocaleSnapshot,
  isRtlLocale,
  LOCALE_OPTIONS,
  setStoredLocale,
  subscribeToLocale,
} from '@/lib/i18n';
import { usePiSession } from '@/components/auth/PiSessionProvider';

const PREFERENCES_KEY = 'foresight-paths.settings.v1';

type MotionPreference = 'system' | 'reduce';
type TextScale = '100' | '110';
type ThemePreference = 'dark' | 'light';

type LocalPreferences = {
  motion: MotionPreference;
  textScale: TextScale;
  theme: ThemePreference;
};

const DEFAULT_PREFERENCES: LocalPreferences = {
  motion: 'system',
  textScale: '100',
  theme: 'dark',
};

let inMemoryPreferences: LocalPreferences = DEFAULT_PREFERENCES;

function readPreferences(): LocalPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return inMemoryPreferences;
    const value = JSON.parse(raw) as Partial<LocalPreferences>;
    return {
      motion: value.motion === 'reduce' ? 'reduce' : 'system',
      textScale: value.textScale === '110' ? '110' : '100',
      theme: value.theme === 'light' ? 'light' : 'dark',
    };
  } catch {
    return inMemoryPreferences;
  }
}

function getPreferencesSnapshot() {
  return JSON.stringify(readPreferences());
}

function getServerPreferencesSnapshot() {
  return JSON.stringify(DEFAULT_PREFERENCES);
}

function subscribeToPreferences(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener('foresight-paths:settings-updated', onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener('foresight-paths:settings-updated', onChange);
  };
}

export const ACCOUNT_SETTINGS_COPY: Record<AppLocale, {
  title: string;
  subtitle: string;
  appearance: string;
  themeDark: string;
  themeLight: string;
  themeHelp: string;
  language: string;
  languageHelp: string;
  accessibility: string;
  motion: string;
  motionSystem: string;
  motionReduce: string;
  textSize: string;
  normal: string;
  large: string;
  account: string;
  verified: string;
  signedOut: string;
  checking: string;
  profile: string;
  wallet: string;
  security: string;
  noPassphrase: string;
  noSigning: string;
  localOnly: string;
  saved: string;
  sessionOnly: string;
  signOut: string;
  signingOut: string;
  signOutFailed: string;
}> = withLocaleTreeFallback({
  en: {
    title: 'Account & app settings',
    subtitle: 'Manage your appearance, language, accessibility and the security of your Pi session.',
    appearance: 'Appearance',
    themeDark: 'Dark tactical theme',
    themeLight: 'Light shell theme',
    themeHelp: 'The light theme changes the platform shell and shared portal surfaces. Tactical maps and charts keep their dark visualization palette for legibility.',
    language: 'Application language',
    languageHelp: 'The selected language is used across Foresight Paths.',
    accessibility: 'Accessibility',
    motion: 'Motion',
    motionSystem: 'Follow device setting',
    motionReduce: 'Reduce animations',
    textSize: 'Text size',
    normal: 'Standard',
    large: 'Large (110%)',
    account: 'Pi account session',
    verified: 'Pi identity verified by the platform',
    signedOut: 'No active Pi session',
    checking: 'Checking Pi session…',
    profile: 'Open profile',
    wallet: 'Open wallet',
    security: 'Security boundaries',
    noPassphrase: 'Foresight never asks for your Pi wallet passphrase or private key.',
    noSigning: 'App-side wallet signing, withdrawals and A2U payouts are disabled.',
    localOnly: 'Preferences are saved on this device only; they are not account or payment records.',
    saved: 'Saved on this device',
    sessionOnly: 'Saved for this tab only; browser storage is unavailable.',
    signOut: 'Sign out of Foresight',
    signingOut: 'Signing out…',
    signOutFailed: 'Sign-out could not be confirmed. Check your connection and retry.',
  },
  ar: {
    title: 'إعدادات الحساب والتطبيق',
    subtitle: 'تحكم بمظهر التطبيق ولغته وإمكانية الوصول وأمان جلسة Pi الخاصة بك.',
    appearance: 'مظهر التطبيق',
    themeDark: 'المظهر التكتيكي الداكن',
    themeLight: 'المظهر الفاتح للواجهة',
    themeHelp: 'يغيّر المظهر الفاتح غلاف المنصة والبوابات المشتركة؛ وتبقى الخرائط والرسوم التكتيكية بلوحة داكنة للحفاظ على وضوحها.',
    language: 'لغة التطبيق',
    languageHelp: 'تُستخدم اللغة المختارة في جميع أقسام Foresight Paths.',
    accessibility: 'إمكانية الوصول',
    motion: 'الحركة والمؤثرات',
    motionSystem: 'اتباع إعداد الجهاز',
    motionReduce: 'تقليل الحركة والرسوم المتحركة',
    textSize: 'حجم النص',
    normal: 'قياسي',
    large: 'كبير (110%)',
    account: 'جلسة حساب Pi',
    verified: 'تم التحقق من هوية Pi عبر المنصة',
    signedOut: 'لا توجد جلسة Pi نشطة',
    checking: 'يجري التحقق من جلسة Pi…',
    profile: 'فتح الملف الشخصي',
    wallet: 'فتح المحفظة',
    security: 'حدود الأمان',
    noPassphrase: 'لا تطلب Foresight مطلقًا عبارة مرور محفظة Pi أو مفتاحها الخاص.',
    noSigning: 'توقيع المحفظة من الخادم والسحب ومدفوعات A2U معطلة.',
    localOnly: 'تُحفظ التفضيلات على هذا الجهاز فقط، ولا تُعد سجلات حساب أو مدفوعات.',
    saved: 'محفوظ على هذا الجهاز',
    sessionOnly: 'تم الحفظ لهذه الصفحة فقط؛ تخزين المتصفح غير متاح.',
    signOut: 'تسجيل الخروج من Foresight',
    signingOut: 'جارٍ تسجيل الخروج…',
    signOutFailed: 'تعذر تأكيد تسجيل الخروج. تحقق من الاتصال ثم أعد المحاولة.',
  },
  fr: {
    title: 'Paramètres du compte et de l’application',
    subtitle: 'Gérez l’apparence, la langue, l’accessibilité et la sécurité de votre session Pi.',
    appearance: 'Apparence',
    themeDark: 'Thème tactique sombre',
    themeLight: 'Interface claire',
    themeHelp: 'Le thème clair modifie l’enveloppe de la plateforme et les surfaces partagées. Les cartes et graphiques tactiques conservent leur palette sombre.',
    language: 'Langue de l’application',
    languageHelp: 'La langue choisie est utilisée dans Foresight Paths.',
    accessibility: 'Accessibilité',
    motion: 'Animations',
    motionSystem: 'Suivre le réglage de l’appareil',
    motionReduce: 'Réduire les animations',
    textSize: 'Taille du texte',
    normal: 'Standard',
    large: 'Grand (110 %)',
    account: 'Session du compte Pi',
    verified: 'Identité Pi vérifiée par la plateforme',
    signedOut: 'Aucune session Pi active',
    checking: 'Vérification de la session Pi…',
    profile: 'Ouvrir le profil',
    wallet: 'Ouvrir le portefeuille',
    security: 'Limites de sécurité',
    noPassphrase: 'Foresight ne demande jamais la phrase secrète ni la clé privée du portefeuille Pi.',
    noSigning: 'La signature côté application, les retraits et les paiements A2U sont désactivés.',
    localOnly: 'Les préférences sont enregistrées sur cet appareil uniquement.',
    saved: 'Enregistré sur cet appareil',
    sessionOnly: 'Enregistré uniquement dans cet onglet ; stockage du navigateur indisponible.',
    signOut: 'Se déconnecter de Foresight',
    signingOut: 'Déconnexion…',
    signOutFailed: 'La déconnexion n’a pas pu être confirmée. Réessayez.',
  },
  id: {
    title: 'Pengaturan akun dan aplikasi',
    subtitle: 'Atur tampilan, bahasa, aksesibilitas, dan keamanan sesi Pi Anda.',
    appearance: 'Tampilan',
    themeDark: 'Tema taktis gelap',
    themeLight: 'Tampilan terang',
    themeHelp: 'Tema terang mengubah kerangka platform dan permukaan portal bersama. Peta dan grafik taktis tetap menggunakan palet gelap.',
    language: 'Bahasa aplikasi',
    languageHelp: 'Bahasa pilihan digunakan di seluruh Foresight Paths.',
    accessibility: 'Aksesibilitas',
    motion: 'Gerakan',
    motionSystem: 'Ikuti pengaturan perangkat',
    motionReduce: 'Kurangi animasi',
    textSize: 'Ukuran teks',
    normal: 'Standar',
    large: 'Besar (110%)',
    account: 'Sesi akun Pi',
    verified: 'Identitas Pi diverifikasi oleh platform',
    signedOut: 'Tidak ada sesi Pi aktif',
    checking: 'Memeriksa sesi Pi…',
    profile: 'Buka profil',
    wallet: 'Buka dompet',
    security: 'Batas keamanan',
    noPassphrase: 'Foresight tidak pernah meminta frasa sandi atau kunci pribadi dompet Pi.',
    noSigning: 'Penandatanganan dompet oleh aplikasi, penarikan, dan pembayaran A2U dinonaktifkan.',
    localOnly: 'Preferensi hanya disimpan di perangkat ini.',
    saved: 'Tersimpan di perangkat ini',
    sessionOnly: 'Disimpan hanya untuk tab ini; penyimpanan browser tidak tersedia.',
    signOut: 'Keluar dari Foresight',
    signingOut: 'Sedang keluar…',
    signOutFailed: 'Keluar belum dapat dikonfirmasi. Periksa koneksi lalu coba lagi.',
  },
  vi: {
    title: 'Cài đặt tài khoản và ứng dụng',
    subtitle: 'Quản lý giao diện, ngôn ngữ, trợ năng và bảo mật phiên Pi của bạn.',
    appearance: 'Giao diện',
    themeDark: 'Chủ đề chiến thuật tối',
    themeLight: 'Giao diện sáng',
    themeHelp: 'Giao diện sáng thay đổi khung nền tảng và các bề mặt cổng dùng chung. Bản đồ và biểu đồ chiến thuật vẫn giữ bảng màu tối.',
    language: 'Ngôn ngữ ứng dụng',
    languageHelp: 'Ngôn ngữ đã chọn được sử dụng trong Foresight Paths.',
    accessibility: 'Trợ năng',
    motion: 'Chuyển động',
    motionSystem: 'Theo cài đặt thiết bị',
    motionReduce: 'Giảm hoạt ảnh',
    textSize: 'Cỡ chữ',
    normal: 'Tiêu chuẩn',
    large: 'Lớn (110%)',
    account: 'Phiên tài khoản Pi',
    verified: 'Danh tính Pi đã được nền tảng xác minh',
    signedOut: 'Không có phiên Pi đang hoạt động',
    checking: 'Đang kiểm tra phiên Pi…',
    profile: 'Mở hồ sơ',
    wallet: 'Mở ví',
    security: 'Giới hạn bảo mật',
    noPassphrase: 'Foresight không bao giờ yêu cầu cụm mật khẩu hoặc khóa riêng ví Pi.',
    noSigning: 'Ký ví phía ứng dụng, rút tiền và thanh toán A2U đã bị tắt.',
    localOnly: 'Tùy chọn chỉ được lưu trên thiết bị này.',
    saved: 'Đã lưu trên thiết bị này',
    sessionOnly: 'Chỉ lưu trong tab này; bộ nhớ trình duyệt không khả dụng.',
    signOut: 'Đăng xuất khỏi Foresight',
    signingOut: 'Đang đăng xuất…',
    signOutFailed: 'Chưa xác nhận được đăng xuất. Hãy kiểm tra kết nối và thử lại.',
  },
});

export default function AccountSettingsPanel({ embedded = false }: { embedded?: boolean } = {}) {
  const locale = useSyncExternalStore(
    subscribeToLocale,
    getStoredLocaleSnapshot,
    getServerLocaleSnapshot,
  );
  const copy = ACCOUNT_SETTINGS_COPY[locale];
  const { status, user, busy, signOut } = usePiSession();
  const preferencesSnapshot = useSyncExternalStore(
    subscribeToPreferences,
    getPreferencesSnapshot,
    getServerPreferencesSnapshot,
  );
  const preferences = JSON.parse(preferencesSnapshot) as LocalPreferences;
  const [notice, setNotice] = useState('');
  const [signOutError, setSignOutError] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const applyMotion = () => {
      const reduced = preferences.motion === 'reduce' ||
        (preferences.motion === 'system' && media.matches);
      if (reduced) document.documentElement.setAttribute('data-motion', 'reduce');
      else document.documentElement.removeAttribute('data-motion');
    };
    applyMotion();
    media.addEventListener?.('change', applyMotion);
    return () => {
      media.removeEventListener?.('change', applyMotion);
      document.documentElement.removeAttribute('data-motion');
    };
  }, [preferences.motion]);

  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme;
  }, [preferences.theme]);

  useEffect(() => {
    document.documentElement.style.fontSize = preferences.textScale === '110' ? '110%' : '';
    return () => {
      document.documentElement.style.fontSize = '';
    };
  }, [preferences.textScale]);

  const updatePreferences = useCallback((next: Partial<LocalPreferences>) => {
    const merged = { ...readPreferences(), ...next };
    inMemoryPreferences = merged;
    let persisted = false;
    try {
      window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(merged));
      persisted = true;
    } catch {
      // The updated preference still applies to this tab while storage is restricted.
    }
    window.dispatchEvent(new Event('foresight-paths:settings-updated'));
    setNotice(persisted ? copy.saved : copy.sessionOnly);
  }, [copy.saved, copy.sessionOnly]);

  const handleSignOut = async () => {
    setSignOutError(false);
    try {
      await signOut();
    } catch {
      setSignOutError(true);
    }
  };

  const rtl = isRtlLocale(locale);

  return (
    <div dir={rtl ? 'rtl' : 'ltr'} className="settings-panel space-y-5">
      {embedded ? (
        <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-white">{copy.security}</h2>
          <p className="mt-2 text-xs leading-6 text-slate-300">{copy.noPassphrase}</p>
          <p className="mt-1 text-xs leading-6 text-slate-300">{copy.noSigning}</p>
        </section>
      ) : (
      <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
        <div className="rounded-2xl border border-cyan-200/15 bg-gradient-to-br from-cyan-950/35 via-black/35 to-violet-950/20 p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-cyan-200/20 bg-cyan-200/[0.08] text-cyan-100">
              <UserRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-slate-400">{copy.account}</p>
              <p className="mt-1 truncate text-base font-semibold text-white">
                {status === 'authenticated' ? user?.username || 'Pi Pioneer' : status === 'loading' ? copy.checking : copy.signedOut}
              </p>
            </div>
          </div>
          <p className="mt-4 flex items-center gap-2 text-xs text-slate-300">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
            <span>{status === 'authenticated' ? copy.verified : copy.noPassphrase}</span>
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/portals/profile" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 px-3 text-xs font-semibold text-slate-100 transition hover:border-cyan-200/35 hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200">
              <UserRound className="h-4 w-4" aria-hidden="true" /> {copy.profile} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link href="/portals/wallet" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 px-3 text-xs font-semibold text-slate-100 transition hover:border-cyan-200/35 hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200">
              <Wallet className="h-4 w-4" aria-hidden="true" /> {copy.wallet} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {status === 'authenticated' && (
            <button type="button" onClick={() => void handleSignOut()} disabled={busy} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-rose-300/20 bg-rose-300/[0.06] px-3 text-xs font-semibold text-rose-100 transition hover:bg-rose-300/[0.12] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {busy ? copy.signingOut : copy.signOut}
            </button>
          )}
          {signOutError && <p role="alert" className="mt-2 text-xs text-rose-200">{copy.signOutFailed}</p>}
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-white">{copy.security}</h2>
          <p className="mt-3 text-xs leading-6 text-slate-300">{copy.noPassphrase}</p>
          <p className="mt-2 text-xs leading-6 text-slate-300">{copy.noSigning}</p>
        </div>
      </section>
      )}

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4 sm:p-5">
          <label htmlFor="account-settings-language" className="block text-sm font-semibold text-white">{copy.language}</label>
          <select id="account-settings-language" value={locale} onChange={(event) => setStoredLocale(event.target.value as AppLocale)} className="mt-3 min-h-11 w-full rounded-xl border border-white/15 bg-[#0B0D17] px-3 text-sm text-white outline-none focus:border-cyan-200/60 focus:ring-2 focus:ring-cyan-200/15">
            {LOCALE_OPTIONS.map((option) => <option key={option.code} value={option.code}>{option.nativeLabel}</option>)}
          </select>
          <p className="mt-2 text-xs leading-5 text-slate-500">{copy.languageHelp}</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-white">{copy.appearance}</h2>
          <label htmlFor="account-settings-theme" className="mt-3 block text-xs text-slate-300">{copy.appearance}</label>
          <select id="account-settings-theme" value={preferences.theme} onChange={(event) => updatePreferences({ theme: event.target.value as ThemePreference })} className="mt-2 min-h-11 w-full rounded-xl border border-white/15 bg-[#0B0D17] px-3 text-sm text-white outline-none focus:border-cyan-200/60 focus:ring-2 focus:ring-cyan-200/15">
            <option value="dark">{copy.themeDark}</option>
            <option value="light">{copy.themeLight}</option>
          </select>
          <p className="mt-2 text-xs leading-5 text-slate-500">{copy.themeHelp}</p>
          <h2 className="mt-5 text-sm font-semibold text-white">{copy.accessibility}</h2>
          <label htmlFor="account-settings-motion" className="mt-3 block text-xs text-slate-300">{copy.motion}</label>
          <select id="account-settings-motion" value={preferences.motion} onChange={(event) => updatePreferences({ motion: event.target.value as MotionPreference })} className="mt-2 min-h-11 w-full rounded-xl border border-white/15 bg-[#0B0D17] px-3 text-sm text-white outline-none focus:border-cyan-200/60 focus:ring-2 focus:ring-cyan-200/15">
            <option value="system">{copy.motionSystem}</option>
            <option value="reduce">{copy.motionReduce}</option>
          </select>
          <label htmlFor="account-settings-text-size" className="mt-4 block text-xs text-slate-300">{copy.textSize}</label>
          <select id="account-settings-text-size" value={preferences.textScale} onChange={(event) => updatePreferences({ textScale: event.target.value as TextScale })} className="mt-2 min-h-11 w-full rounded-xl border border-white/15 bg-[#0B0D17] px-3 text-sm text-white outline-none focus:border-cyan-200/60 focus:ring-2 focus:ring-cyan-200/15">
            <option value="100">{copy.normal}</option>
            <option value="110">{copy.large}</option>
          </select>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 px-4 py-3">
        <p className="text-xs text-slate-400">{copy.localOnly}</p>
        <p role="status" aria-live="polite" className="inline-flex items-center gap-1.5 text-xs text-cyan-100">
          {notice && <><Check className="h-3.5 w-3.5" aria-hidden="true" />{notice}</>}
        </p>
      </div>
    </div>
  );
}
