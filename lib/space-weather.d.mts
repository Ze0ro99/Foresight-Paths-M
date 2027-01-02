export const SPACE_WEATHER_ALERTS_URL: string;
export const SPACE_WEATHER_KP_URL: string;
export const SPACE_WEATHER_SCALES_URL: string;
export const SPACE_WEATHER_SOURCE_NAME: string;
export const SPACE_WEATHER_SOURCE_PAGE: string;
export const SPACE_WEATHER_ATTRIBUTION: string;
export const SPACE_WEATHER_PROCESSING_LABEL: string;
export const SPACE_WEATHER_PRODUCT_TTL_MS: { alerts: number; scales: number; kp: number };
export const SPACE_WEATHER_CACHE_TTL_MS: number;
export const SPACE_WEATHER_FETCH_TIMEOUT_MS: number;
export const SPACE_WEATHER_MAX_BODY_BYTES: number;
export const SPACE_WEATHER_MIN_RETRY_MS: number;
export const SPACE_WEATHER_BREAKER_FAILURES: number;
export const SPACE_WEATHER_BREAKER_OPEN_MS: number;
export const SPACE_WEATHER_MAX_ALERTS: number;

export type SpaceWeatherFreshness = 'live' | 'stale' | 'expired';

export interface SpaceWeatherAlert {
  productId: string;
  messageCode: string;
  serial: number | null;
  kind: 'alert' | 'warning' | 'watch' | 'summary' | 'notice';
  headline: string;
  scale: string | null;
  issuedMs: number;
  issuedAtUtc: string;
  validFromMs: number | null;
  validUntilMs: number | null;
  validFromUtc: string | null;
  validUntilUtc: string | null;
  supersedesPriorWatches: boolean;
  freshness: SpaceWeatherFreshness;
  ageMinutes: number;
  source: string;
  sourceUrl: string;
}

export interface SpaceWeatherKp {
  kp: number;
  timeMs: number;
  observedAtUtc: string;
  stationCount: number | null;
  freshness: SpaceWeatherFreshness;
  ageMinutes: number;
  source: string;
  sourceUrl: string;
}

export interface SpaceWeatherScales {
  G: { level: number; text: string | null };
  R: { level: number; text: string | null };
  S: { level: number; text: string | null };
  observedMs: number;
  observedAtUtc: string;
  ageMinutes: number;
  freshness: SpaceWeatherFreshness;
  source: string;
  sourceUrl: string;
}

export interface SpaceWeatherSnapshot {
  status: 'disabled' | 'connected' | 'partial' | 'stale' | 'unavailable';
  enabled: boolean;
  fetchedAtUtc: string | null;
  freshness: SpaceWeatherFreshness | null;
  kp: SpaceWeatherKp | null;
  scales: SpaceWeatherScales | null;
  alerts: SpaceWeatherAlert[];
  counts?: Record<string, number>;
  errorCode?: string;
  provenance: {
    source: string;
    sourcePage: string;
    alertsUrl?: string;
    kpUrl?: string;
    scalesUrl?: string;
    processing: string;
    attribution: string;
  };
}

export function isSpaceWeatherEnabled(env?: Record<string, string | undefined>): boolean;
export function parseSwpcIssueDatetime(value: unknown): number | null;
export function parseSwpcMessageTime(value: unknown): number | null;
export function spaceWeatherAlertFreshness(
  alert: { validUntilMs: number | null; issuedMs: number },
  nowMs: number,
): SpaceWeatherFreshness;
export function normalizeSpaceWeatherAlerts(
  raw: unknown,
  nowMs?: number,
): {
  alerts: SpaceWeatherAlert[];
  validatedCount: number;
  rejectedCount: number;
  duplicateCount: number;
  supersededCount: number;
  expiredCount: number;
} | null;
export function normalizeSpaceWeatherScales(
  raw: unknown,
  nowMs?: number,
): { scales: SpaceWeatherScales } | null;
export function normalizeSpaceWeatherKp(
  raw: unknown,
  nowMs?: number,
): { kp: SpaceWeatherKp | null; rejectedCount: number } | null;
export function resetSpaceWeatherCacheForTests(): void;
export function getSpaceWeatherSnapshot(options?: {
  env?: Record<string, string | undefined>;
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
  nowMs?: number;
  timeoutMs?: number;
}): Promise<SpaceWeatherSnapshot>;
