'use client';

import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isConfiguredSupabaseProjectUrl } from '../../supabase/functions/_shared/project-boundary.mjs';

type PiAccessTokenResponse = {
  accessToken?: unknown;
  expiresAt?: unknown;
};

type CachedPiToken = {
  value: string;
  expiresAt: number;
};

let singleton: SupabaseClient | null = null;
let cachedToken: CachedPiToken | null = null;
let listenerInstalled = false;

function clearCachedPiSupabaseToken() {
  cachedToken = null;
}

async function getPiSupabaseAccessToken(): Promise<string | null> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt > nowSeconds + 30) {
    return cachedToken.value;
  }

  const response = await fetch('/api/auth/supabase-token', {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });

  if (response.status === 401) {
    clearCachedPiSupabaseToken();
    return null;
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { error?: unknown };
    throw new Error(
      typeof payload.error === 'string'
        ? payload.error
        : 'The Pi identity bridge is temporarily unavailable.',
    );
  }

  const payload = await response.json() as PiAccessTokenResponse;
  if (
    typeof payload.accessToken !== 'string' ||
    payload.accessToken.length < 100 ||
    typeof payload.expiresAt !== 'number' ||
    !Number.isInteger(payload.expiresAt) ||
    payload.expiresAt <= nowSeconds
  ) {
    clearCachedPiSupabaseToken();
    throw new Error('The Pi identity bridge returned an invalid access token.');
  }

  cachedToken = {
    value: payload.accessToken,
    expiresAt: payload.expiresAt,
  };
  return cachedToken.value;
}

/**
 * Community-only Supabase client. It uses a short-lived, server-signed JWT
 * derived from the existing HttpOnly Pi session, not a second email session.
 */
export function createPiSupabaseBrowserClient(): SupabaseClient {
  if (typeof window === 'undefined') {
    throw new Error('The Pi Supabase client is browser-only.');
  }
  if (singleton) return singleton;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (
    !url ||
    !isConfiguredSupabaseProjectUrl(url, {
      NEXT_PUBLIC_PI_SANDBOX_MODE: process.env.NEXT_PUBLIC_PI_SANDBOX_MODE,
      NEXT_PUBLIC_PI_NETWORK: process.env.NEXT_PUBLIC_PI_NETWORK,
    }) ||
    !publishableKey
  ) {
    throw new Error('Supabase is not configured for the expected Pi network.');
  }

  if (!listenerInstalled) {
    window.addEventListener('foresight:pi-session-updated', clearCachedPiSupabaseToken);
    listenerInstalled = true;
  }

  singleton = createClient(url, publishableKey, {
    accessToken: getPiSupabaseAccessToken,
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
    global: {
      headers: {
        'X-Foresight-Identity': 'pi-network',
      },
    },
  });
  return singleton;
}
