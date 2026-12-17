import type { AppLocale } from './types';

type DeepLocaleFallback<T> =
  T extends readonly unknown[]
    ? T
    : T extends Record<string, unknown>
      ? (T extends { en: infer EnglishCopy }
          ? { [K in keyof T]: DeepLocaleFallback<T[K]> } &
            Record<AppLocale, DeepLocaleFallback<EnglishCopy>>
          : { [K in keyof T]: DeepLocaleFallback<T[K]> })
      : T;

type EnglishCopy<T> = T extends { en: infer Copy } ? Copy : T[keyof T];

/**
 * Expands a partial locale dictionary to every supported application locale.
 * Missing locales use the English entry. Nested dictionaries receive the same
 * fallback, so specialist panels can be localized incrementally without
 * producing undefined labels.
 */
export declare function withLocaleTreeFallback<
  T extends Partial<Record<AppLocale, unknown>>
>(value: T): DeepLocaleFallback<T> & Record<AppLocale, DeepLocaleFallback<NonNullable<EnglishCopy<T>>>>;

/**
 * Recursively adds locale fallbacks inside non-locale dictionaries such as
 * portal-keyed maps.
 */
export declare function withLocaleTreeFallback<T extends Record<string, unknown>>(
  value: T,
): DeepLocaleFallback<T>;
