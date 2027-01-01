'use client';

import { isRtlLocale } from '@/lib/i18n';

import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';

import { useCallback, useMemo, useRef, useState } from 'react';
import { formatNewsObservationAge, getNewsObservationState } from '@/lib/news-observability.mjs';
import {
  arabicLanguageLabel,
  deterministicArabicNewsLine,
  friendlyNewsSourceMessage,
  isArabicArticle,
} from '@/lib/news-compact.mjs';
import type { AppLocale } from '@/lib/types';
import { PORTAL_WIDGET_COPY, resolvePortalLocale } from '@/lib/portal-widget-i18n';
import { useVisibilityPolling } from '@/lib/use-visibility-polling';

type Article = {
  id: string;
  categoryLabel: string;
  title: string;
  url: string;
  observedAt: string;
  publishedAt?: string | null;
  summary?: string | null;
  source?: string;
  sourceDomain: string;
  language?: string | null;
  sourceCountry?: string | null;
};
type Payload = {
  fetchedAtUtc: string;
  latestObservedAtUtc?: string | null;
  observationAgeSeconds?: number | null;
  observationFreshness?: 'fresh' | 'aging' | 'stale' | 'unavailable';
  articles: Article[];
  note: string;
  source?: string;
  fallbackProvider?: string | null;
  status?: 'ok' | 'partial' | 'unavailable';
  persistence?: string;
  sourceError?: string | null;
  articlesOmittedByCompaction?: number;
};

const CATEGORIES = [
  'Disasters & Emergencies',
  'Conflict & Security',
  'Politics & Diplomacy',
  'Economy & Markets',
  'Health & Outbreaks',
  'Cybersecurity',
  'Science & Technology',
  'Energy & Infrastructure',
  'Other News',
] as const;

const DATE_LOCALE: Record<AppLocale, string> = withLocaleTreeFallback({
  en: 'en-US',
  ar: 'ar',
  fr: 'fr-FR',
  id: 'id-ID',
  vi: 'vi-VN',
});

const FRESHNESS_COPY: Record<AppLocale, {
  latest: string;
  fresh: string;
  aging: string;
  stale: string;
  unavailable: string;
}> = withLocaleTreeFallback({
  en: {
    latest: 'Latest article observation',
    fresh: 'Recent source observations',
    aging: 'Observation data is aging',
    stale: 'Observation data is stale',
    unavailable: 'Observation age unavailable',
  },
  ar: {
    latest: 'أحدث وقت لرصد مقال',
    fresh: 'بيانات الرصد حديثة',
    aging: 'بيانات الرصد بدأت تتقادم',
    stale: 'بيانات الرصد قديمة',
    unavailable: 'عمر بيانات الرصد غير متاح',
  },
  fr: {
    latest: 'Dernière observation d’un article',
    fresh: 'Observations récentes',
    aging: 'Les observations commencent à dater',
    stale: 'Les observations sont anciennes',
    unavailable: 'Âge des observations indisponible',
  },
  id: {
    latest: 'Pengamatan artikel terbaru',
    fresh: 'Data pengamatan terbaru',
    aging: 'Data pengamatan mulai usang',
    stale: 'Data pengamatan sudah usang',
    unavailable: 'Usia data pengamatan tidak tersedia',
  },
  vi: {
    latest: 'Lần ghi nhận bài viết mới nhất',
    fresh: 'Dữ liệu ghi nhận mới',
    aging: 'Dữ liệu ghi nhận đang cũ đi',
    stale: 'Dữ liệu ghi nhận đã cũ',
    unavailable: 'Không có thông tin tuổi dữ liệu',
  },
});

export default function LiveNewsPanel({ locale }: { locale: AppLocale }) {
  const language = resolvePortalLocale(locale);
  const copy = PORTAL_WIDGET_COPY[language].news;
  const freshnessCopy = FRESHNESS_COPY[language];
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [staleIfError, setStaleIfError] = useState(false);
  const hasDataRef = useRef(false);
  const arabic = language === 'ar';

  const refresh = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    try {
      const response = await fetch('/api/news', { cache: 'default', signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error('NEWS_FEED_UNAVAILABLE');
      const payload = (await response.json()) as Payload;
      if (!Array.isArray(payload.articles) || typeof payload.fetchedAtUtc !== 'string') {
        throw new Error('INVALID_NEWS_RESPONSE');
      }
      setData(payload);
      hasDataRef.current = true;
      setStaleIfError(false);
      setError('');
      return true;
    } catch {
      // Stale-if-error, labelled: keep the last successful snapshot on
      // screen instead of blanking the panel on a 4G hiccup.
      setStaleIfError(hasDataRef.current);
      setError(hasDataRef.current
        ? (arabic
            ? 'تعذر التحديث الآن؛ تُعرض آخر نسخة ناجحة مع وقت رصدها كما هو.'
            : 'Refresh failed; showing the last successful snapshot with its original observation times.')
        : copy.failed);
      return false;
    } finally {
      setLoading(false);
    }
  }, [arabic, copy.failed]);

  // 2-minute cadence while visible/online; hidden/offline tabs make no
  // news requests and returning after the interval refreshes at once
  // instead of waiting for the next tick.
  useVisibilityPolling(refresh, 120000);

  // Observation-age clock: paused while hidden, refreshed on return
  // when due; local only, so it keeps ticking offline.
  useVisibilityPolling(
    () => { setClockNow(Date.now()); },
    30000,
    { runImmediately: false, pauseWhenOffline: false },
  );

  const observation = useMemo(
    () => getNewsObservationState(data?.latestObservedAtUtc ?? null, clockNow),
    [data?.latestObservedAtUtc, clockNow],
  );
  const observationAgeLabel = observation.ageSeconds === null
    ? copy.ageUnavailable
    : formatNewsObservationAge(observation.ageSeconds, DATE_LOCALE[language]);
  const sourceStatusLabel = data?.status === 'ok'
    ? copy.sourceHealthy
    : data?.status === 'partial'
      ? copy.sourcePartial
      : copy.sourceUnavailable;
  const sourceStatusTone = data?.status === 'ok'
    ? 'text-emerald-200'
    : data?.status === 'partial'
      ? 'text-amber-200'
      : 'text-slate-400';

  const groups = CATEGORIES
    .map((category) => ({
      key: category,
      label: copy.categories[category] ?? category,
      items: (data?.articles ?? []).filter((article) => article.categoryLabel === category),
    }))
    .filter((group) => group.items.length > 0);

  const formatDate = (value: string) => new Date(value).toLocaleString(DATE_LOCALE[language], {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const freshnessLabel = freshnessCopy[observation.freshness];

  return (
    <section
      id="global-news"
      aria-label={copy.aria}
      dir={isRtlLocale(locale) ? 'rtl' : 'ltr'}
      className="mx-4 my-4 rounded-xl border border-cyan-400/15 bg-[#0C111B] p-4 md:mx-6"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-white">{copy.heading}</h2>
          <p className="mt-1 text-[11px] text-white/50">
            {data?.fallbackProvider
              ? copy.fallback
              : `${data?.source ?? copy.index} · ${copy.autoRefresh}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="inline-flex min-h-11 items-center rounded border border-cyan-300/20 px-3 py-1.5 text-xs text-cyan-100 disabled:opacity-50"
        >
          {loading ? copy.refreshing : copy.refresh}
        </button>
      </div>

      {error && <p role="status" className="mb-2 text-xs text-amber-200">{error}</p>}
      {data?.sourceError && (
        <p role="status" className="mb-2 text-xs leading-relaxed text-amber-200">
          {friendlyNewsSourceMessage(data.sourceError, arabic)}
        </p>
      )}
      {staleIfError && data && (
        <p role="status" className="mb-2 text-xs text-amber-200">
          {arabic ? 'هذه آخر نسخة ناجحة؛ قد لا تشمل أحدث الأخبار.' : 'This is the last successful snapshot; it may not include the newest stories.'}
        </p>
      )}
      {data?.status === 'unavailable' && data.articles.length === 0 && (
        <p role="status" className="mb-3 text-xs text-amber-200">{copy.unavailable} {copy.noSynthetic}</p>
      )}

      {!data && loading && (
        <div aria-busy="true" aria-label={copy.refreshing} className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((slot) => (
            <div key={slot} aria-hidden="true" className="space-y-2">
              <div className="h-3 w-1/3 rounded bg-white/10 motion-safe:animate-pulse" />
              <div className="h-3 w-full rounded bg-white/[0.07] motion-safe:animate-pulse" />
              <div className="h-3 w-5/6 rounded bg-white/[0.07] motion-safe:animate-pulse" />
              <div className="h-3 w-2/3 rounded bg-white/[0.05] motion-safe:animate-pulse" />
            </div>
          ))}
          <p role="status" className="text-xs text-white/50">{copy.refreshing}</p>
        </div>
      )}
      {!data && !loading && (
        <p role="status" className="text-xs leading-relaxed text-white/60">
          {copy.noArticles}{' '}
          {arabic ? 'جرّب زر التحديث بعد قليل.' : 'Try the refresh button again shortly.'}
        </p>
      )}
      {data && (
        <>
          <p className="mb-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10px] text-white/45">
            <span>{copy.articles}: {data.articles.length}</span>
            {(data.articlesOmittedByCompaction ?? 0) > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{arabic
                  ? `يُعرض الأحدث في كل فئة؛ ${data.articlesOmittedByCompaction} مقالاً إضافياً في الخلاصة الكاملة`
                  : `Newest per category shown; ${data.articlesOmittedByCompaction} more in the full feed`}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{copy.apiRead}: {new Date(data.fetchedAtUtc).toLocaleTimeString(DATE_LOCALE[language], {
              timeZone: 'UTC',
              timeZoneName: 'short',
            })} UTC</span>
            <span aria-hidden="true">·</span>
            <span className={sourceStatusTone}>{sourceStatusLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{copy.storage}: {data.persistence ?? '—'}</span>
          </p>
          <p className="mb-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10px] text-white/45">
            <span>{freshnessCopy.latest}: {data.latestObservedAtUtc ? `${formatDate(data.latestObservedAtUtc)} UTC` : '—'}</span>
            <span aria-hidden="true">·</span>
            <span>{copy.latestAge}: {observationAgeLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{freshnessLabel}</span>
          </p>
          {groups.length === 0 ? (
            <p className="text-xs text-white/50">{copy.noArticles}</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {groups.map((group) => (
                <div key={group.key}>
                  <h3 className="mb-2 border-b border-white/10 pb-1 text-xs font-semibold text-cyan-100">
                    {group.label}
                  </h3>
                  <ul className="space-y-2">
                    {group.items.slice(0, 5).map((article) => {
                      const showArabicLine = arabic && !isArabicArticle(article);
                      const languageLabel = showArabicLine ? arabicLanguageLabel(article.language) : null;
                      return (
                      <li key={article.id} className="text-xs">
                        {showArabicLine && (
                          <p className="mb-1 text-[11px] font-medium leading-relaxed text-cyan-100/90">
                            {deterministicArabicNewsLine(article, group.label)}
                          </p>
                        )}
                        {showArabicLine && (
                          <p className="text-[10px] text-white/40">
                            {languageLabel ? `العنوان الأصلي بال${languageLabel}:` : 'العنوان الأصلي:'}
                          </p>
                        )}
                        <a
                          href={article.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          lang={article.language ?? undefined}
                          className="inline-flex min-h-11 items-center py-1 leading-relaxed text-white/85 hover:text-cyan-200 hover:underline"
                        >
                          {article.title}
                        </a>
                        {article.summary && (showArabicLine ? (
                          <details className="mt-1">
                            <summary className="inline-flex min-h-11 cursor-pointer items-center text-[11px] text-cyan-100/70">
                              الملخص الأصلي{languageLabel ? ` بال${languageLabel}` : ''}
                            </summary>
                            <p lang={article.language ?? undefined} className="text-[11px] leading-relaxed text-white/55">{article.summary}</p>
                          </details>
                        ) : (
                          <p className="mt-1 text-[11px] leading-relaxed text-white/55">{article.summary}</p>
                        ))}
                        <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-1 text-[10px] text-white/40">
                          <span>{article.source ?? article.sourceDomain}</span>
                          <span>{article.sourceDomain}</span>
                          {article.publishedAt
                            ? <time dateTime={article.publishedAt}>{copy.published} {formatDate(article.publishedAt)} UTC</time>
                            : <span>{copy.noPublisherDate}</span>}
                          <time dateTime={article.observedAt}>{copy.observed} {formatDate(article.observedAt)} UTC</time>
                        </div>
                      </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
          <p className="mt-4 border-t border-white/10 pt-3 text-[10px] leading-relaxed text-white/40">
            {copy.sourceLanguage} {copy.coverageNote}
          </p>
        </>
      )}
    </section>
  );
}
