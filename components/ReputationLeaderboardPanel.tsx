'use client';

import { useEffect, useState } from 'react';
import { REPUTATION_EVENT_POINTS } from '@/lib/reputation-teams.mjs';
import type { AppLocale } from '@/lib/types';

/**
 * Weekly reputation / teams board. Scores come ONLY from verified events
 * served by /api/community/reputation (today: published marketplace
 * listings). Until real verified events exist it renders its honest empty
 * state and the published scoring rules — never estimated or fabricated
 * points, and never a Pi/PFO payout promise.
 */
const COPY = {
  en: {
    title: 'Weekly reputation & teams',
    empty: 'No verified community events this week yet — the board stays empty until real, reviewed contributions are recorded. No score is estimated or fabricated.',
    teamsEmpty: 'No team has verified points this week yet.',
    rules: 'How points are earned (verified events only)',
    note: 'Points are a display score only. They are not Pi, not PFO, and carry no payout promise. Issuance starts after verified events, anti-abuse review and an appeal path are operating.',
    loading: 'Loading this week’s verified board…',
    loadError: 'The reputation board could not be loaded right now. That is not the same as an empty board — please try again later.',
    kinds: {
      verified_report: 'Verified report',
      evidence_review: 'Evidence review',
      proposal_supported: 'Proposal supported',
      listing_published: 'Listing published',
      help_answer_accepted: 'Accepted help answer',
      moderation_upheld: 'Moderation upheld',
      spam_confirmed: 'Confirmed spam',
    } as Record<string, string>,
  },
  ar: {
    title: 'السمعة الأسبوعية والفرق',
    empty: 'لا أحداث مجتمع موثقة هذا الأسبوع بعد — تبقى اللوحة فارغة حتى تُسجَّل مساهمات حقيقية مراجَعة. لا نقاط تقديرية أو مختلقة.',
    teamsEmpty: 'لا فريق لديه نقاط موثقة هذا الأسبوع بعد.',
    rules: 'كيف تُكتسب النقاط (أحداث موثقة فقط)',
    note: 'النقاط درجة عرض فقط. ليست Pi ولا PFO ولا تحمل أي وعد بالدفع. يبدأ الاحتساب بعد تشغيل الأحداث الموثقة ومراجعة إساءة الاستخدام ومسار الاعتراض.',
    loading: 'جارٍ تحميل لوحة هذا الأسبوع الموثقة…',
    loadError: 'تعذر تحميل لوحة السمعة الآن. هذا لا يعني أنها فارغة — أعد المحاولة لاحقاً.',
    kinds: {
      verified_report: 'تقرير موثق',
      evidence_review: 'مراجعة أدلة',
      proposal_supported: 'اقتراح مدعوم',
      listing_published: 'نشر إدراج',
      help_answer_accepted: 'جواب مساعدة مقبول',
      moderation_upheld: 'إشراف مؤيَّد',
      spam_confirmed: 'سبام مؤكد',
    } as Record<string, string>,
  },
};

export default function ReputationLeaderboardPanel({ locale }: { locale: AppLocale }) {
  const copy = locale === 'ar' ? COPY.ar : COPY.en;
  const [board, setBoard] = useState<Array<{ rank: number; label: string; points: number; level: string }>>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let cancelled = false;
    fetch('/api/community/reputation')
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('unavailable'))))
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data?.board)) { setBoard(data.board); setLoadState('ready'); }
        else setLoadState('error');
      })
      .catch(() => { if (!cancelled) setLoadState('error'); });
    return () => { cancelled = true; };
  }, []);
  return (
    <section aria-label={copy.title} className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
      <h2 className="text-base font-bold text-white">{copy.title}</h2>
      {loadState === 'loading' ? (
        <div aria-busy="true" aria-label={copy.loading} className="mt-3 space-y-2">
          <p className="text-sm text-slate-400">{copy.loading}</p>
          <div className="h-4 w-3/4 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
        </div>
      ) : loadState === 'error' ? (
        <p role="status" className="mt-3 rounded-xl border border-amber-300/25 bg-amber-300/[0.05] p-3 text-sm leading-6 text-amber-100">{copy.loadError}</p>
      ) : board.length === 0 ? (
        <p className="mt-3 text-sm leading-6 text-slate-300">{copy.empty}</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {board.map((row) => (
            <li key={`${row.rank}-${row.label}`} className="flex items-center justify-between text-sm text-slate-200">
              <span><span dir="ltr" className="tabular-nums [unicode-bidi:isolate]">#{row.rank}</span> · {row.label} · {row.level}</span>
              <span dir="ltr" className="tabular-nums [unicode-bidi:isolate]">{row.points}</span>
            </li>
          ))}
        </ol>
      )}
      {loadState === 'ready' && board.length === 0 && (
        <p className="mt-2 text-sm leading-6 text-slate-400">{copy.teamsEmpty}</p>
      )}
      <h3 className="mt-5 text-sm font-bold text-white">{copy.rules}</h3>
      <ul className="mt-2 grid gap-1 text-sm text-slate-300 sm:grid-cols-2">
        {Object.entries(REPUTATION_EVENT_POINTS).map(([kind, points]) => (
          <li key={kind} className="flex items-center justify-between gap-3">
            <span>{copy.kinds[kind] ?? kind}</span>
            <span dir="ltr">{points > 0 ? `+${points}` : points}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs leading-6 text-slate-400">{copy.note}</p>
    </section>
  );
}
