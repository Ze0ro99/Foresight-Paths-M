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

/**
 * Expands a partial locale dictionary to every supported application locale.
 * Missing locales resolve to the English copy. Nested dictionaries receive
 * the same fallback so translations can be completed incrementally.
 */
export declare function withLocaleTreeFallback<
  T extends Partial<Record<AppLocale, unknown>>
>(
  value: T,
): T & Record<AppLocale, DeepLocaleFallback<NonNullable<T['en']>>>;

/**
 * Recursively adds locale fallbacks inside dictionaries keyed by portal IDs
 * or other domain identifiers rather than locale codes.
 */
export declare function withLocaleTreeFallback<T extends Record<string, unknown>>(
  value: T,
): DeepLocaleFallback<T>;
