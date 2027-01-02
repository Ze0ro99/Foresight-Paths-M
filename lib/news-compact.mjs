/**
 * Phase 29c: mobile/4G compaction + honest Arabic presentation helpers for
 * the public news feed.
 *
 * Measured live 2027-01-01: /api/news sent 50 articles (~39.6 KB raw,
 * ~10.7 KB gzip) while the panel renders at most 5 per category (31 of
 * the 50). Summaries alone were ~10.3k characters, almost all English.
 * Compaction caps each category at what the UI can show and bounds
 * summary length; it never invents, translates or drops a whole
 * category, and it reports how many articles were omitted so counts
 * stay honest. `?full=1` on the route bypasses it for export tooling.
 */

export const NEWS_COMPACT_PER_CATEGORY = 5;
export const NEWS_COMPACT_SUMMARY_CHARS = 240;

/**
 * Syndicated wire stories arrive once per publisher domain with the
 * identical headline (measured live 2027-01-01: the same Stormont story
 * on three domains took 2 of the 5 politics slots in the compact feed).
 * URL-only dedup upstream cannot catch that, and rows already cached
 * keep the duplicates, so collapse exact normalized headlines here,
 * before the per-category cap, keeping the first (newest-ordered) copy
 * — except that a disasters copy always wins over a non-disaster copy
 * of the same headline, so disaster coverage is never deduped away.
 * Short/generic headlines are never collapsed: distinct events can
 * legitimately share a brief title.
 */
export function normalizedNewsTitleKey(title) {
  if (typeof title !== 'string') return null;
  const key = title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  if (key.length < 20 || key.split(' ').length < 4) return null;
  return key;
}

function truncateAtWord(text, maxChars) {
  if (typeof text !== 'string') return text ?? null;
  const clean = text.trim();
  if (clean.length <= maxChars) return clean || null;
  const cut = clean.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxChars * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd() + '…';
}

export function compactNewsPayload(payload, options = {}) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.articles)) {
    return payload;
  }
  const perCategory = Number.isSafeInteger(options.perCategory) && options.perCategory > 0
    ? options.perCategory
    : NEWS_COMPACT_PER_CATEGORY;
  const summaryChars = Number.isSafeInteger(options.summaryChars) && options.summaryChars > 0
    ? options.summaryChars
    : NEWS_COMPACT_SUMMARY_CHARS;

  const seenPerCategory = new Map();
  // titleKey -> index into `articles` of the copy currently kept.
  const keptIndexByTitleKey = new Map();
  let articlesDuplicatesRemoved = 0;
  const articles = [];
  for (const article of payload.articles) {
    const category = typeof article?.category === 'string' ? article.category : 'other';
    const seen = seenPerCategory.get(category) ?? 0;
    if (seen >= perCategory) continue;
    // Dedup after the cap check so a headline is only claimed by a copy
    // that will actually be shown; a removed duplicate frees its slot
    // for the next distinct story in the category.
    const titleKey = normalizedNewsTitleKey(article?.title);
    if (titleKey && keptIndexByTitleKey.has(titleKey)) {
      const keptIndex = keptIndexByTitleKey.get(titleKey);
      const keptCategory = typeof articles[keptIndex]?.category === 'string'
        ? articles[keptIndex].category
        : 'other';
      // Disaster coverage must never be the copy a global headline
      // dedupe deletes: when the same story was first claimed by a
      // non-disaster category (e.g. "other"), the disasters copy
      // replaces it in place, freeing the other category's slot for a
      // later distinct story. The reverse never happens.
      if (category === 'disasters' && keptCategory !== 'disasters') {
        seenPerCategory.set(keptCategory, (seenPerCategory.get(keptCategory) ?? 1) - 1);
        seenPerCategory.set(category, seen + 1);
        articles[keptIndex] = {
          ...article,
          summary: truncateAtWord(article.summary, summaryChars),
        };
      }
      articlesDuplicatesRemoved += 1;
      continue;
    }
    if (titleKey) keptIndexByTitleKey.set(titleKey, articles.length);
    seenPerCategory.set(category, seen + 1);
    articles.push({
      ...article,
      summary: truncateAtWord(article.summary, summaryChars),
    });
  }

  const categoryCounts = Object.fromEntries(
    Object.keys(payload.categoryCounts ?? {}).map((category) => [category, 0]),
  );
  for (const article of articles) {
    const category = typeof article?.category === 'string' ? article.category : 'other';
    categoryCounts[category] = (categoryCounts[category] ?? 0) + 1;
  }

  return {
    ...payload,
    articles,
    categoryCounts,
    articlesBeforeCompaction: payload.articles.length,
    articlesOmittedByCompaction: payload.articles.length - articles.length,
    articlesDuplicatesRemoved,
  };
}

const LANGUAGE_LABELS_AR = Object.freeze({
  en: 'الإنجليزية', english: 'الإنجليزية',
  ar: 'العربية', arabic: 'العربية',
  fr: 'الفرنسية', french: 'الفرنسية',
  es: 'الإسبانية', spanish: 'الإسبانية',
  it: 'الإيطالية', italian: 'الإيطالية',
  de: 'الألمانية', german: 'الألمانية',
  id: 'الإندونيسية', indonesian: 'الإندونيسية',
  vi: 'الفيتنامية', vietnamese: 'الفيتنامية',
  pt: 'البرتغالية', portuguese: 'البرتغالية',
  ru: 'الروسية', russian: 'الروسية',
  zh: 'الصينية', chinese: 'الصينية',
  hi: 'الهندية', hindi: 'الهندية',
  tr: 'التركية', turkish: 'التركية',
  ur: 'الأردية', urdu: 'الأردية',
  fa: 'الفارسية', persian: 'الفارسية',
});

export function arabicLanguageLabel(language) {
  if (typeof language !== 'string' || !language.trim()) return null;
  return LANGUAGE_LABELS_AR[language.trim().toLowerCase()] ?? null;
}

export function isArabicArticle(article) {
  const language = typeof article?.language === 'string'
    ? article.language.trim().toLowerCase()
    : '';
  return language === 'ar' || language === 'arabic';
}

/**
 * Deterministic Arabic summary line built ONLY from fields the feed
 * already carries (category, source, place, time). No translation is
 * invented: the original title stays visible, labelled with its
 * language, and this line just orients an Arabic reader.
 */
export function deterministicArabicNewsLine(article, categoryLabelAr) {
  const parts = [];
  if (typeof categoryLabelAr === 'string' && categoryLabelAr.trim()) {
    parts.push(categoryLabelAr.trim());
  }
  const source = typeof article?.source === 'string' && article.source.trim()
    ? article.source.trim()
    : typeof article?.sourceDomain === 'string' && article.sourceDomain.trim()
      ? article.sourceDomain.trim()
      : null;
  if (source) parts.push('المصدر: ' + source);
  if (typeof article?.sourceCountry === 'string' && article.sourceCountry.trim()) {
    parts.push('بلد المصدر: ' + article.sourceCountry.trim());
  }
  const when = typeof article?.publishedAt === 'string' && article.publishedAt
    ? article.publishedAt
    : typeof article?.observedAt === 'string' ? article.observedAt : null;
  if (when && Number.isFinite(Date.parse(when))) {
    const label = article?.publishedAt ? 'نُشر' : 'رُصد';
    parts.push(label + ': ' + new Date(when).toLocaleString('ar', {
      timeZone: 'UTC', day: 'numeric', month: 'short',
      hour: '2-digit', minute: '2-digit',
    }) + ' UTC');
  }
  return parts.join(' · ');
}

/**
 * Human wording for source diagnostics. Raw codes such as
 * GDELT_RATE_LIMITED are developer terms and must never reach the UI.
 */
export function friendlyNewsSourceMessage(code, arabic) {
  if (typeof code !== 'string' || !code) return null;
  const rateLimited = /RATE_LIMIT/i.test(code);
  const unavailable = /UNAVAILABLE|TIMEOUT|FAILED|EMPTY|MISSING/i.test(code);
  if (arabic) {
    if (rateLimited) {
      return 'أحد مصادر الأخبار بلغ حدّ الطلبات مؤقتاً، فتُعرض الأخبار المتاحة من بقية المصادر دون حذف أو اختراع.';
    }
    if (unavailable) {
      return 'أحد مصادر الأخبار غير متاح مؤقتاً، فتُعرض الأخبار المتاحة من بقية المصادر.';
    }
    return 'بعض مصادر الأخبار واجهت مشكلة مؤقتة، فتُعرض الأخبار المتاحة حالياً.';
  }
  if (rateLimited) {
    return 'One news source hit its temporary request limit, so available stories from the other sources are shown.';
  }
  if (unavailable) {
    return 'One news source is temporarily unavailable, so available stories from the other sources are shown.';
  }
  return 'Some news sources hit a temporary problem, so the currently available stories are shown.';
}
