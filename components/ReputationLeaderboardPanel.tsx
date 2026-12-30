import {
  REPUTATION_EVENT_POINTS,
  teamLeaderboard,
  weeklyLeaderboard,
} from '@/lib/reputation-teams.mjs';
import type { AppLocale } from '@/lib/types';

/**
 * Weekly reputation / teams board. Scores come ONLY from verified community
 * events fed to lib/reputation-teams.mjs. No verified-event source is wired
 * to production yet, so the board renders its honest empty state and the
 * published scoring rules — never estimated or fabricated points, and never
 * a Pi/PFO payout promise.
 */
const COPY = {
  en: {
    title: 'Weekly reputation & teams',
    empty: 'No verified community events this week yet — the board stays empty until real, reviewed contributions are recorded. No score is estimated or fabricated.',
    teamsEmpty: 'No team has verified points this week yet.',
    rules: 'How points are earned (verified events only)',
    note: 'Points are a display score only. They are not Pi, not PFO, and carry no payout promise. Issuance starts after verified events, anti-abuse review and an appeal path are operating.',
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

function currentWeekStartIso(now = new Date()): string {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = start.getUTCDay();
  start.setUTCDate(start.getUTCDate() - ((day + 6) % 7));
  return start.toISOString();
}

export default function ReputationLeaderboardPanel({ locale }: { locale: AppLocale }) {
  const copy = locale === 'ar' ? COPY.ar : COPY.en;
  const weekStart = currentWeekStartIso();
  // No production verified-event feed is wired yet: pass none, render empty.
  const board = weeklyLeaderboard([], weekStart);
  const teams = teamLeaderboard([], [], weekStart);
  return (
    <section aria-label={copy.title} className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
      <h2 className="text-base font-bold text-white">{copy.title}</h2>
      {board.length === 0 ? (
        <p className="mt-3 text-sm leading-6 text-slate-300">{copy.empty}</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {board.map((row) => (
            <li key={row.piUid} className="flex items-center justify-between text-sm text-slate-200">
              <span>#{row.rank} · {row.level}</span>
              <span>{row.points}</span>
            </li>
          ))}
        </ol>
      )}
      {teams.length === 0 && (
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
