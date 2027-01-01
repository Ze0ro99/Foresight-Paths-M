import type {NextConfig} from 'next';
import {resolveBuildSha} from './lib/build-fingerprint.mjs';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Build fingerprint (phase 27a): capture the CI commit SHA at build time
  // (Vercel / Workers Builds / GitHub Actions) and inline the validated
  // 12-char prefix as BUILD_SHA so /api/health can report exactly which
  // commit a surface was built from. 'unknown' when no CI SHA is present;
  // never a secret and never guessed.
  env: {
    BUILD_SHA: resolveBuildSha(process.env),
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  // Allow access to remote image placeholder.
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**', // This allows any path under the hostname
      },
    ],
  },
  async headers() {
    return [{
      // Version-pinned vendored assets (e.g. maplibre-gl-6.20.0.mjs, ~1.1 MB):
      // the filename carries the version, so cache immutably instead of
      // revalidating on every visit (phase 26g light client).
      source: '/vendor/:path*',
      headers: [
        { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
      ],
    }, {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
      ],
    }];
  },
  output: 'standalone',
  transpilePackages: ['motion'],
  webpack: (config, {dev}) => {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify—file watching is disabled to prevent flickering during agent edits.
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }
    return config;
  },
};

export default nextConfig;
