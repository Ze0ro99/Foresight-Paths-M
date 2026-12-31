/**
 * Two-minute browser refresh; the shared CDN cache (s-maxage=30) absorbs
 * repeat calls so upstream free feeds and ingestion are not hammered.
 */
export const GLOBAL_SENSE_POLL_INTERVAL_MS = 120_000;
