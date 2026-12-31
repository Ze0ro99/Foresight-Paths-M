import { redirect } from 'next/navigation';

/**
 * Account settings now live inside the unified profile portal
 * (/portals/profile: identity, membership, reputation level, language,
 * preferences and security in one place). This legacy route redirects so
 * old links keep working without a duplicated settings surface.
 */
export default function AccountSettingsRedirectPage() {
  redirect('/portals/profile');
}
