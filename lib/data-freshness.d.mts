export declare const FRESH_WINDOW_MS: number;
export declare const STALE_WINDOW_MS: number;

export declare function freshnessState(
  iso: string | null | undefined,
  nowMs?: number,
): { state: 'fresh' | 'aging' | 'stale' | 'unknown'; ageMs: number | null };

export declare function formatAgeLabel(
  iso: string | null | undefined,
  ar: boolean,
  nowMs?: number,
): string | null;
