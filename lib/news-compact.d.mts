export const NEWS_COMPACT_PER_CATEGORY: number;
export const NEWS_COMPACT_SUMMARY_CHARS: number;
export function normalizedNewsTitleKey(title?: string | null): string | null;
export function compactNewsPayload<T extends { articles?: unknown[] }>(
  payload: T,
  options?: { perCategory?: number; summaryChars?: number },
): T & {
  articlesBeforeCompaction?: number;
  articlesOmittedByCompaction?: number;
  articlesDuplicatesRemoved?: number;
};
export function arabicLanguageLabel(language?: string | null): string | null;
export function isArabicArticle(article?: { language?: string | null } | null): boolean;
export function deterministicArabicNewsLine(
  article: {
    source?: string | null;
    sourceDomain?: string | null;
    sourceCountry?: string | null;
    publishedAt?: string | null;
    observedAt?: string | null;
  } | null | undefined,
  categoryLabelAr?: string,
): string;
export function friendlyNewsSourceMessage(
  code?: string | null,
  arabic?: boolean,
): string | null;
