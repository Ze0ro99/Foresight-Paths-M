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
 * Adds an English fallback to locale dictionaries at every nested level.
 * The returned type makes each supported locale available to TypeScript.
 */
export declare function withLocaleTreeFallback<T extends Record<string, unknown>>(
  value: T,
): DeepLocaleFallback<T>;
