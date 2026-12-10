'use client';

import { useEffect, useState } from 'react';
import { X, Sparkles, Radio, MapPinned, Activity } from 'lucide-react';
import type { AppLocale } from '@/lib/types';

const STORAGE_KEY = 'foresight-release-notice-2.0.21';
const DISPLAY_MS = 72 * 60 * 60 * 1000;

export default function ReleaseNotice72h({ locale }: { locale: AppLocale }) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let hideTimer: number | undefined;
    try {
      const now = Date.now();
      const dismissed = window.localStorage.getItem(STORAGE_KEY + ':dismissed');
      const firstSeenRaw = window.localStorage.getItem(STORAGE_KEY + ':firstSeen');
      const firstSeen = Number(firstSeenRaw);
      const startedAt = Number.isFinite(firstSeen) && firstSeen > 0 ? firstSeen : now;
      if (!firstSeenRaw || !Number.isFinite(firstSeen) || firstSeen <= 0) {
        window.localStorage.setItem(STORAGE_KEY + ':firstSeen', String(now));
      }
      const remainingMs = Math.max(0, DISPLAY_MS - (now - startedAt));
      if (dismissed === 'true' || remainingMs === 0) {
        hideTimer = window.setTimeout(() => setVisible(false), 0);
      } else {
        hideTimer = window.setTimeout(() => setVisible(false), remainingMs);
      }
    } catch {
      // Keep the announcement visible when browser storage is unavailable.
    }
    return () => {
      if (hideTimer !== undefined) window.clearTimeout(hideTimer);
    };
  }, []);

  if (!visible) return null;
  const ar = locale === 'ar';
  return (
    <aside
      role="status"
      aria-live="polite"
      dir={ar ? 'rtl' : 'ltr'}
      className="mx-4 mt-3 rounded-2xl border border-cyan-300/25 bg-gradient-to-r from-cyan-950/60 via-slate-950 to-violet-950/50 p-4 shadow-lg md:mx-6"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-xl bg-cyan-300/10 p-2 text-cyan-200"><Sparkles size={20} /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-white">{ar ? 'تحديث جديد في Foresight Paths' : 'New Foresight Paths update'}</h2>
            <span className="rounded-full border border-cyan-300/30 px-2 py-0.5 text-[10px] text-cyan-200">{ar ? 'إعلان لمدة 72 ساعة' : '72-hour announcement'}</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-200">
            {ar ? 'تحسينات في تجربة الخريطة والرصد والأخبار ومؤشرات التحليل. أصبحت حالة تغطية المصادر وحدود الأدلة أوضح؛ وتظل التوقعات والتفسيرات منفصلة عن الوقائع المرصودة.' : 'Updates to the map, monitoring, news coverage and analytical indicators. Source coverage and evidence limits are clearer; forecasts and interpretations remain separate from observed facts.'}
          </p>
          <ul className="mt-3 grid gap-2 text-xs text-slate-100 sm:grid-cols-3">
            <li className="flex items-center gap-2"><MapPinned size={14} className="text-cyan-200" />{ar ? 'طبقات ومصادر جغرافية' : 'Geospatial layers & sources'}</li>
            <li className="flex items-center gap-2"><Radio size={14} className="text-cyan-200" />{ar ? 'تغطية أخبار متعددة' : 'Multi-source news coverage'}</li>
            <li className="flex items-center gap-2"><Activity size={14} className="text-cyan-200" />{ar ? 'مؤشرات موضحة المصدر' : 'Source-aware indicators'}</li>
          </ul>
          <p className="mt-2 text-[10px] text-slate-400">{ar ? 'الأخبار والمؤشرات أدوات بحثية؛ قد تكون التغطية جزئية أو متأخرة، ولا تمثل تنبيهاً طارئاً أو توصية مالية.' : 'News and indicators are research aids; coverage may be partial or delayed and is not an emergency alert or financial advice.'}</p>
        </div>
        <button type="button" aria-label={ar ? 'إغلاق الإعلان' : 'Dismiss announcement'} onClick={() => { try { window.localStorage.setItem(STORAGE_KEY + ':dismissed', 'true'); } catch {} setVisible(false); }} className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"><X size={18} /></button>
      </div>
    </aside>
  );
}
