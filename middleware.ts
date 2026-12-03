import { NextRequest, NextResponse } from 'next/server';

export function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    `script-src 'self' 'nonce-${nonce}' https://sdk.minepi.com https://unpkg.com`,
    "style-src 'self' 'unsafe-inline' https://unpkg.com",
    "img-src 'self' data: blob: https:",
    "worker-src 'self' blob:",
    "font-src 'self' data: https://tiles.openfreemap.org",
    "connect-src 'self' https://socialchain.app https://api.minepi.com https://zbnhrfndkonltgvwsiev.supabase.co https://tiles.openfreemap.org https://gibs.earthdata.nasa.gov",
    "frame-ancestors 'self' https://appstudio-u7cm9zhmha0ruwv8.piappengine.com https://*.pinet.com https://*.minepi.com",
    "upgrade-insecure-requests",
  ].join('; ');

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return response;
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|pi-app-validation.txt|validation-key.txt).*)',
  ],
};
