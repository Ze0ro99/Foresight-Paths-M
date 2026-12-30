import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Database } from 'lucide-react';
import GatewayNavigation from '@/components/GatewayNavigation';
import BrowserLocalAnalyticsWorkbench from '@/components/BrowserLocalAnalyticsWorkbench';

export const metadata: Metadata = {
  title: 'Browser-local analytics | Foresight Paths',
  description: 'Analyze CSV, JSON and Parquet files in a browser-local DuckDB session. Files and SQL stay on this device.',
};

export default function LocalAnalyticsPage() {
  return (
    <main dir="rtl" className="foresight-theme-surface min-h-screen bg-[#07070B] text-[#F3F4F6]">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090D17]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/portals" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-slate-200 transition hover:text-cyan-200">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            العودة إلى دليل البوابات
          </Link>
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-100">
            <Database className="h-4 w-4" aria-hidden="true" />
            Foresight · Local Data Lab
          </span>
        </div>
      </header>
      <GatewayNavigation locale="ar" />
      <div className="gateway-content-offset mx-auto max-w-[1600px] px-4 pb-24 pt-7 sm:px-6 sm:pt-10">
        <BrowserLocalAnalyticsWorkbench />
      </div>
    </main>
  );
}
