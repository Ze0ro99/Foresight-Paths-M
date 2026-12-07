'use client';

import Link from 'next/link';
import { Activity, ArrowUpRight, MapPinned, Network, ShieldCheck, Store, Wallet } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import {
  OBSERVATORY_SOURCE_LABELS,
  type ObservatorySourceKey,
  type ObservatoryTelemetry,
} from '@/lib/obsidian/canvas-mapper';
import TelemetryNode from './TelemetryNode';

type Props = {
  telemetry: ObservatoryTelemetry;
  locale: AppLocale;
  onFocusMapEvent?: () => void;
};

const SOURCE_ORDER: ObservatorySourceKey[] = [
  'usgs', 'nasaEonet', 'nasaFirms', 'gdacs',
  'gdelt', 'cisaKev', 'who', 'cneos',
];

const SOURCE_NOTE: Record<ObservatorySourceKey, Record<'ar' | 'en', string>> = {
  usgs: { ar: 'الزلازل المرصودة ضمن التغذية الحالية', en: 'Earthquakes returned by the current feed' },
  nasaEonet: { ar: 'الأحداث الطبيعية المفتوحة من NASA', en: 'Open natural events from NASA' },
  nasaFirms: { ar: 'يتطلب سجلات FIRMS مؤكدة', en: 'Requires verified FIRMS records' },
  gdacs: { ar: 'يتطلب سجلات إنذار GDACS مؤكدة', en: 'Requires verified GDACS records' },
  gdelt: { ar: 'أخبار منسوبة صراحةً إلى GDELT أو BBC', en: 'News explicitly attributed to GDELT or BBC' },
  cisaKev: { ar: 'ثغرات مستغلة مؤكدة من CISA KEV', en: 'Known exploited vulnerabilities from CISA KEV' },
  who: { ar: 'أحداث صحية منسوبة إلى WHO', en: 'Events attributed to WHO' },
  cneos: { ar: 'بيانات الأجسام القريبة من الأرض من NASA', en: 'Near-Earth object data from NASA' },
};

function sourceValue(count: number, status: string, locale: AppLocale): string {
  if (status === 'unknown' || status === 'registered') return '—';
  if (status === 'unavailable') return locale === 'ar' ? 'غير متاح' : 'Unavailable';
  return String(count);
}

function localStatus(status: string): 'live' | 'cached' | 'registered' | 'unavailable' | 'unknown' {
  if (status === 'live' || status === 'cached' || status === 'registered' || status === 'unavailable') return status;
  return 'unknown';
}

export default function DynamicNeuralGraph({ telemetry, locale, onFocusMapEvent }: Props) {
  const ar = locale === 'ar';
  const risk = Math.max(0, Math.min(1, telemetry.metrics.rNext));
  const totalSignals = Object.values(telemetry.sources).reduce((sum, n) => sum + Math.max(0, n), 0);
  const edgeWidth = 1.3 + risk * 3 + Math.min(1.8, Math.log1p(totalSignals) * 0.28);
  const edgeOpacity = 0.38 + risk * 0.55;
  const edgeColor = risk >= 0.66 ? '#F59E0B' : '#A855F7';
  const format = (value: number) => Number.isFinite(value) ? value.toFixed(2) : '0.00';

  return (
    <section
      aria-labelledby="dynamic-neural-graph-title"
      dir={ar ? 'rtl' : 'ltr'}
      className="overflow-hidden rounded-2xl border border-violet-300/20 bg-[#090D18] shadow-2xl shadow-black/20"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-4 md:px-5">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-violet-300/80">
            {ar ? 'المشهد التشغيلي الموحد' : 'Unified operational view'}
          </p>
          <h2 id="dynamic-neural-graph-title" className="mt-1 flex items-center gap-2 text-lg font-bold text-white">
            <Network className="h-5 w-5 text-violet-300" aria-hidden="true" />
            {ar ? 'الشبكة العصبية الديناميكية' : 'Dynamic Neural Graph'}
          </h2>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-400">
            {ar
              ? 'العقد تعرض السجلات المتاحة فعلياً وحالة التغطية؛ المؤشرات مشتقة محلياً ولا تمثل احتمالات معايرة.'
              : 'Nodes show records actually available and source coverage; indicators are derived locally and are not calibrated probabilities.'}
          </p>
        </div>
        {telemetry.mapFocus && onFocusMapEvent && (
          <button
            type="button"
            onClick={onFocusMapEvent}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-300/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            <MapPinned className="h-4 w-4" aria-hidden="true" />
            {ar ? 'التركيز على حدث الخريطة' : 'Focus on Map Event'}
          </button>
        )}
      </div>

      <div className="overflow-x-auto p-3 md:p-5">
        <div className="relative mx-auto h-[500px] min-w-[1180px] max-w-[1180px]">
          <svg
            aria-hidden="true"
            viewBox="0 0 1180 500"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <defs>
              <filter id="neural-edge-glow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation={risk > 0.55 ? 4 : 2} result="blur" />
                <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>
            {[65, 185, 305, 425].map((y) => (
              <g key={'left-' + y}>
                <path d={'M 590 250 C 470 250, 405 ' + y + ', 270 ' + y} fill="none" stroke={edgeColor} strokeWidth={edgeWidth} strokeOpacity={edgeOpacity} filter="url(#neural-edge-glow)" />
                <path d={'M 590 250 C 710 250, 775 ' + y + ', 910 ' + y} fill="none" stroke={edgeColor} strokeWidth={edgeWidth} strokeOpacity={edgeOpacity} filter="url(#neural-edge-glow)" />
              </g>
            ))}
            <circle cx="590" cy="250" r={12 + Math.min(14, totalSignals * 0.45)} fill={edgeColor} opacity="0.12" />
            <circle cx="590" cy="250" r="5" fill={edgeColor} />
          </svg>

          {SOURCE_ORDER.map((key, index) => {
            const isLeft = index < 4;
            const row = index % 4;
            const status = localStatus(telemetry.sourceStatus[key]);
            const x = isLeft ? 10 : 920;
            return (
              <div key={key} className="absolute h-[90px] w-[250px]" style={{ left: x, top: 20 + row * 120 }}>
                <TelemetryNode
                  locale={locale}
                  title={OBSERVATORY_SOURCE_LABELS[key]}
                  value={sourceValue(telemetry.sources[key], status, locale)}
                  status={status}
                  accent={status === 'live' || status === 'cached' ? 'gold' : 'neutral'}
                  note={SOURCE_NOTE[key][ar ? 'ar' : 'en']}
                />
              </div>
            );
          })}

          <div className="absolute left-[410px] top-[145px] w-[360px] rounded-2xl border border-violet-300/40 bg-[#15102A]/95 p-5 text-center shadow-[0_0_45px_rgba(168,85,247,0.18)]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-300/30 bg-violet-300/10 text-violet-200">
              <Activity className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-base font-bold text-white">
              {ar ? 'مركز تحليل الإشارات' : 'Signal Analysis Core'}
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              {ar ? 'حسابات محلية قابلة لإعادة الإنتاج' : 'Reproducible client-side calculations'}
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="rounded-lg bg-white/[0.05] p-2">
                <p className="text-[10px] text-slate-400">Φπ</p>
                <p className="mt-1 text-sm font-bold tabular-nums text-violet-200">{format(telemetry.metrics.phiPi)}</p>
              </div>
              <div className="rounded-lg bg-white/[0.05] p-2">
                <p className="text-[10px] text-slate-400">Hπ</p>
                <p className="mt-1 text-sm font-bold tabular-nums text-violet-200">{format(telemetry.metrics.entropyHpi)}</p>
              </div>
              <div className="rounded-lg bg-white/[0.05] p-2">
                <p className="text-[10px] text-slate-400">Rnext</p>
                <p className="mt-1 text-sm font-bold tabular-nums text-amber-200">{format(telemetry.metrics.rNext * 100)}%</p>
              </div>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full transition-all" style={{ width: (risk * 100) + '%', backgroundColor: edgeColor }} />
            </div>
            <p className="mt-2 text-[10px] text-slate-500">
              {totalSignals} {ar ? 'سجل مصدر متاح' : 'available source records'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 border-t border-white/10 p-4 sm:grid-cols-2 xl:grid-cols-4 md:p-5">
        <Link href="/portals/agent-contract-studio" className="group rounded-xl border border-white/10 bg-white/[0.035] p-3 transition hover:border-violet-300/30 hover:bg-violet-300/[0.06]">
          <div className="flex items-center justify-between"><Network className="h-4 w-4 text-violet-200" /><ArrowUpRight className="h-3.5 w-3.5 text-slate-500 group-hover:text-white" /></div>
          <p className="mt-2 text-xs font-semibold text-white">{ar ? 'استوديو الوكلاء والعقود' : 'Agent & contract studio'}</p>
          <p className="mt-1 text-[10px] text-slate-400">
            {ar ? 'الوكلاء النشطون' : 'Active agents'}: {telemetry.metricAvailability.activeAgents === 'available' ? telemetry.metrics.activeAgents : '—'}
            <span className="px-1">·</span>
            {ar ? 'مسودات العقود' : 'Contract drafts'}: {telemetry.metricAvailability.draftContracts === 'available' ? telemetry.metrics.draftContracts : '—'}
          </p>
          <p className="mt-1 text-[10px] text-slate-500">{ar ? 'المسودات تتطلب مراجعة بشرية' : 'Drafts require human review'}</p>
        </Link>
        <Link href="/portals/agent-marketplace" className="group rounded-xl border border-white/10 bg-white/[0.035] p-3 transition hover:border-violet-300/30 hover:bg-violet-300/[0.06]">
          <div className="flex items-center justify-between"><Store className="h-4 w-4 text-violet-200" /><ArrowUpRight className="h-3.5 w-3.5 text-slate-500 group-hover:text-white" /></div>
          <p className="mt-2 text-xs font-semibold text-white">{ar ? 'سوق الوكلاء وموارد Hermes' : 'Agent marketplace & Hermes resources'}</p>
          <p className="mt-1 text-[10px] text-slate-400">{ar ? 'كتالوج الموارد المتاحة' : 'Available resource catalog'}</p>
        </Link>
        <Link href="/portals/cyber-defense" className="group rounded-xl border border-white/10 bg-white/[0.035] p-3 transition hover:border-amber-300/30 hover:bg-amber-300/[0.06]">
          <div className="flex items-center justify-between"><ShieldCheck className="h-4 w-4 text-amber-200" /><ArrowUpRight className="h-3.5 w-3.5 text-slate-500 group-hover:text-white" /></div>
          <p className="mt-2 text-xs font-semibold text-white">{ar ? 'الدفاع السيبراني وفحص الروابط' : 'Cyber defense & link checks'}</p>
          <p className="mt-1 text-[10px] text-slate-400">{ar ? 'نتائج الفحص وملاحظات الأدلة' : 'Inspection results and evidence notes'}</p>
        </Link>
        <Link href="/#premium-membership" className="group rounded-xl border border-white/10 bg-white/[0.035] p-3 transition hover:border-amber-300/30 hover:bg-amber-300/[0.06]">
          <div className="flex items-center justify-between"><Wallet className="h-4 w-4 text-amber-200" /><ArrowUpRight className="h-3.5 w-3.5 text-slate-500 group-hover:text-white" /></div>
          <p className="mt-2 text-xs font-semibold text-white">{ar ? 'عضوية Pi Premium' : 'Pi Premium membership'}</p>
          <p className="mt-1 text-[10px] text-slate-400">{ar ? 'إدارة العضوية الحالية' : 'Manage current membership'}</p>
        </Link>
      </div>
    </section>
  );
}
