'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { initializePiSdk } from '@/lib/pi-sdk-client';

const REFERRAL_STORAGE_KEY = 'foresight_pi_referral_code';
const OAUTH_STATE_KEY = 'pi_oauth_state';

export type PiSessionUser = { uid: string; username: string; wallet_address?: string };
export type PiSessionStatus = 'loading' | 'authenticated' | 'unauthenticated';

export type PiAuthenticationResult = {
  user: PiSessionUser;
  scopes: string[];
  incompletePayment: unknown | null;
};

type PiSessionContextValue = {
  status: PiSessionStatus;
  user: PiSessionUser | null;
  scopes: string[];
  busy: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  signIn: () => Promise<void>;
  signInWithOAuth: () => Promise<void>;
  authenticateWithPi: (
    scopes: string[],
    onIncompletePaymentFound?: (payment: unknown) => void,
  ) => Promise<PiAuthenticationResult>;
  signOut: () => Promise<void>;
  clearError: () => void;
};

const PiSessionContext = createContext<PiSessionContextValue | null>(null);

function captureReferralCode() {
  try {
    const code = new URLSearchParams(window.location.search).get('ref');
    if (code && /^[A-F0-9]{16}$/i.test(code.trim())) {
      window.sessionStorage.setItem(REFERRAL_STORAGE_KEY, code.trim().toUpperCase());
    }
  } catch {
    // Referral attribution is optional and never blocks authentication.
  }
}

async function enrollReferralAfterSignIn() {
  try {
    const referralCode = window.sessionStorage.getItem(REFERRAL_STORAGE_KEY);
    const response = await fetch('/api/pi/referrals', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ referralCode }),
      cache: 'no-store',
    });
    if (response.ok) window.sessionStorage.removeItem(REFERRAL_STORAGE_KEY);
  } catch {
    // The next authenticated refresh can retry enrollment.
  }
}

async function claimLegacyPaidEntitlementAfterSignIn() {
  try {
    const response = await fetch('/api/pi/legacy-paid-claims', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ action: 'claim' }),
    });
    if (!response.ok) return;
    const payload = await response.json().catch(() => null);
    if (payload?.admin === true || payload?.claim?.status !== 'granted') return;
    window.dispatchEvent(new CustomEvent('foresight:legacy-paid-claim-granted', {
      detail: {
        rewardDays: payload.claim.rewardDays,
        subscriptionExpiresAt: payload.claim.subscriptionExpiresAt,
      },
    }));
  } catch {
    // A later authenticated refresh can retry; sign-in must remain available.
  }
}

export function PiSessionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<PiSessionStatus>('loading');
  const [user, setUser] = useState<PiSessionUser | null>(null);
  const [scopes, setScopes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const oauthHandledRef = useRef(false);

  const acceptVerifiedSession = useCallback(async (token: string): Promise<PiSessionUser> => {
    const response = await fetch('/api/pi/auth', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: token }),
      cache: 'no-store',
    });
    const payload = await response.json().catch(() => ({})) as {
      authenticated?: boolean;
      user?: PiSessionUser;
      scopes?: string[];
      error?: string;
    };
    if (!response.ok || payload.authenticated !== true || typeof payload.user?.uid !== 'string') {
      throw new Error(payload.error || 'Pi could not verify this account.');
    }
    if (mountedRef.current) {
      setStatus('authenticated');
      setUser(payload.user);
      window.dispatchEvent(new CustomEvent('foresight:pi-session-updated', { detail: { authenticated: true } }));
      setScopes(Array.isArray(payload.scopes) ? payload.scopes : ['username']);
      setError(null);
      void enrollReferralAfterSignIn();
      void claimLegacyPaidEntitlementAfterSignIn();
    }
    return payload.user;
  }, []);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/pi/auth', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      const payload = await response.json().catch(() => ({})) as {
        authenticated?: boolean;
        user?: PiSessionUser;
        scopes?: string[];
      };
      if (response.ok && payload.authenticated === true && typeof payload.user?.uid === 'string') {
        if (!mountedRef.current) return;
        setStatus('authenticated');
        setUser(payload.user);
        setScopes(Array.isArray(payload.scopes) ? payload.scopes : ['username']);
        window.dispatchEvent(new CustomEvent('foresight:pi-session-updated', { detail: { authenticated: true } }));
        void enrollReferralAfterSignIn();
        void claimLegacyPaidEntitlementAfterSignIn();
        return;
      }
      if (response.status === 401) {
        if (!mountedRef.current) return;
        setStatus('unauthenticated');
        setUser(null);
        setScopes([]);
        window.dispatchEvent(new CustomEvent('foresight:pi-session-updated', { detail: { authenticated: false } }));
      } else if (!response.ok) {
        throw new Error('Pi session could not be checked.');
      }
    } catch {
      if (!mountedRef.current) return;
      // A temporary network failure must not erase an already verified session.
      setStatus((current) => current === 'loading' ? 'unauthenticated' : current);
    }
  }, []);

  const authenticateWithPi = useCallback(async (
    requestedScopes: string[],
    onIncompletePaymentFound?: (payment: unknown) => void,
  ): Promise<PiAuthenticationResult> => {
    if (!window.Pi) throw new Error('Open Foresight Paths in Pi Browser to sign in.');
    await initializePiSdk();
    const normalizedScopes = [...new Set(['username', ...requestedScopes])];
    let incompletePayment: unknown | null = null;
    const auth = await window.Pi.authenticate(normalizedScopes, (payment: unknown) => {
      incompletePayment = payment;
      onIncompletePaymentFound?.(payment);
    });
    if (!auth?.accessToken || auth.accessToken.length < 20) {
      throw new Error('Pi authentication did not return a valid access token.');
    }
    const verifiedUser = await acceptVerifiedSession(auth.accessToken);
    return {
      user: {
        ...verifiedUser,
        ...(typeof auth.user?.wallet_address === 'string' ? { wallet_address: auth.user.wallet_address } : {}),
      },
      scopes: normalizedScopes,
      incompletePayment,
    };
  }, [acceptVerifiedSession]);

  const signIn = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await authenticateWithPi(['username']);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Pi sign-in failed.';
      setError(message);
      throw cause;
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [authenticateWithPi]);

  const signInWithOAuth = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const clientId = process.env.NEXT_PUBLIC_PI_OAUTH_CLIENT_ID;
      const redirectUri = process.env.NEXT_PUBLIC_PI_OAUTH_REDIRECT_URI;
      if (!clientId || !redirectUri) throw new Error('Pi OAuth is not configured for this app.');
      const registeredRedirect = new URL(redirectUri);
      if (registeredRedirect.protocol !== 'https:' || registeredRedirect.origin !== window.location.origin) {
        throw new Error('Pi OAuth is only available on its registered HTTPS app origin.');
      }
      if (!window.Pi) throw new Error('Open Foresight Paths in Pi Browser to continue.');
      await initializePiSdk();
      if (!window.Pi.signIn) throw new Error('Pi OAuth is not available in this Pi SDK.');
      const state = window.crypto.randomUUID();
      window.sessionStorage.setItem(OAUTH_STATE_KEY, state);
      window.Pi.signIn({ clientId, redirectUri, scopes: ['username'], state });
    } catch (cause) {
      window.sessionStorage.removeItem(OAUTH_STATE_KEY);
      const message = cause instanceof Error ? cause.message : 'Pi OAuth could not start.';
      setError(message);
      setBusy(false);
      throw cause;
    }
  }, []);

  const signOut = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/pi/auth', {
        method: 'DELETE',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Pi sign-out could not be completed.');
      await fetch('/api/pi/oauth-auth', { method: 'DELETE', credentials: 'same-origin', cache: 'no-store' }).catch(() => undefined);
      setStatus('unauthenticated');
      setUser(null);
      setScopes([]);
      window.dispatchEvent(new CustomEvent('foresight:pi-session-updated', { detail: { authenticated: false } }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pi sign-out failed.');
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    captureReferralCode();

    if (!oauthHandledRef.current) {
      const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const oauthToken = params.get('access_token');
      const oauthError = params.get('error');
      if (oauthToken || oauthError) {
        oauthHandledRef.current = true;
        const expectedState = window.sessionStorage.getItem(OAUTH_STATE_KEY);
        window.sessionStorage.removeItem(OAUTH_STATE_KEY);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        void (async () => {
          try {
            if (oauthError) throw new Error('Pi OAuth sign-in was not completed.');
            if (!expectedState || params.get('state') !== expectedState) {
              throw new Error('Pi OAuth state validation failed. Start sign-in again.');
            }
            await acceptVerifiedSession(oauthToken as string);
          } catch (cause) {
            if (mountedRef.current) {
              setStatus('unauthenticated');
              setError(cause instanceof Error ? cause.message : 'Pi OAuth sign-in failed.');
            }
          } finally {
            if (mountedRef.current) setBusy(false);
          }
        })();
        return () => { mountedRef.current = false; };
      }
    }

    void refresh();
    return () => { mountedRef.current = false; };
  }, [acceptVerifiedSession, refresh]);

  const clearError = useCallback(() => setError(null), []);
  const value = useMemo<PiSessionContextValue>(() => ({
    status, user, scopes, busy, error,
    refresh, signIn, signInWithOAuth, authenticateWithPi, signOut, clearError,
  }), [status, user, scopes, busy, error, refresh, signIn, signInWithOAuth, authenticateWithPi, signOut, clearError]);

  return <PiSessionContext.Provider value={value}>{children}</PiSessionContext.Provider>;
}

export function usePiSession() {
  const value = useContext(PiSessionContext);
  if (!value) throw new Error('usePiSession must be used inside PiSessionProvider.');
  return value;
}
