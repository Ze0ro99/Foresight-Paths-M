import type { Metadata } from 'next';
import './globals.css';
import Script from 'next/script';
import { headers } from 'next/headers';
import { Analytics } from '@vercel/analytics/next';
import PiAppStudioSignIn from '@/components/PiAppStudioSignIn';

export const metadata: Metadata = {
  icons: { icon: '/logo.svg' },
  title: 'Foresight Paths — Global Intelligence & Strategic Analysis',
  description:
    'A source-attributed intelligence and research workspace for global events, geospatial mapping, evidence analysis, scenario forecasting, and AI-assisted project development.',
  openGraph: {
    title: 'Foresight Paths — Global Intelligence & Strategic Analysis',
    description:
      'Explore verified source signals, global event maps, evidence-based analysis, and AI-assisted scenarios.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Foresight Paths — Global Intelligence & Strategic Analysis',
    description:
      'Explore verified source signals, global event maps, evidence-based analysis, and AI-assisted scenarios.',
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <html lang="en" dir="ltr">
      <head>
        <Script
          id="pi-browser-sdk"
          src="https://sdk.minepi.com/pi-sdk.js"
          strategy="beforeInteractive"
          nonce={nonce}
        />
      </head>
      <body
        suppressHydrationWarning
        className="bg-[#07070B] text-[#F3F4F6] antialiased selection:bg-[#9333EA]/30 selection:text-white"
      >
        {children}
        <PiAppStudioSignIn />
        <Analytics />
      </body>
    </html>
  );
}
