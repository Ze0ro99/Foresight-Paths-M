// Portal fault isolation copy (phase18c).
//
// A render/runtime failure inside one portal must stay inside that portal:
// the user gets a calm retry + a way back to the portal directory or home,
// and never sees developer information (no error message, stack or digest).
// Other portals are separate routes and keep working.

const COPY = {
  ar: {
    title: 'هذه البوابة توقفت مؤقتاً',
    body: 'حدث خلل أثناء تحميل هذه البوابة فقط. بقية البوابات والخدمات تعمل كالمعتاد، ولم يتأثر حسابك أو بياناتك.',
    retry: 'إعادة المحاولة',
    directory: 'كل البوابات',
    home: 'الصفحة الرئيسية',
  },
  en: {
    title: 'This portal paused for a moment',
    body: 'Something went wrong while loading this portal only. The other portals and services keep working as usual, and your account and data are unaffected.',
    retry: 'Try again',
    directory: 'All portals',
    home: 'Home',
  },
};

/** User-facing copy for an isolated portal fault. Arabic only for `ar`. */
export function portalFaultCopy(locale) {
  return locale === 'ar' ? COPY.ar : COPY.en;
}

/** Recovery destinations offered from the isolated fault screen. */
export const PORTAL_FAULT_RECOVERY = Object.freeze({
  directoryHref: '/portals',
  homeHref: '/',
});
