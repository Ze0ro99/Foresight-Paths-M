export interface AutoSyncNote {
  id: string;
  title: string;
  body: string;
  tags: string[];
  sourceUrl: string;
  createdAt: string;
  updatedAt: string;
}

export const AUTO_SYNC_NOTE_IDS: Readonly<{
  index: string;
  news: string;
  disasters: string;
  piNetwork: string;
}>;
export const AUTO_SYNC_PREF_KEY: string;
export const AUTO_SYNC_MIN_INTERVAL_MS: number;
export const AUTO_SYNC_METHOD: string;

export function normalizeAutoSyncArticles(newsPayload: unknown): Array<{
  title: string;
  summary: string;
  url: string;
  source: string;
  category: string;
  isDisaster: boolean;
  publishedMs: number | null;
}>;
export function tallyBy<T>(items: T[], keyOf: (item: T) => string): Array<{ key: string; count: number }>;
export function topKeywords(
  articles: Array<{ title: string; summary: string }>,
  limit?: number,
): Array<{ key: string; count: number }>;
export function buildAutoSyncNotes(options?: {
  newsPayload?: unknown;
  heartbeat?: unknown;
  now?: Date | string | number;
}): AutoSyncNote[];
export function mergeAutoSyncNotes(
  existingNotes: AutoSyncNote[],
  autoNotes: AutoSyncNote[],
): { notes: AutoSyncNote[]; keptAutoIds: string[]; droppedAutoIds: string[] };
export function shouldAutoSync(lastSyncMs: number, nowMs: number, minIntervalMs?: number): boolean;
