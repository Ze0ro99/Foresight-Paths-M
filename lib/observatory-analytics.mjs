const SOURCES = [
  { key: 'GDACS', label: 'GDACS' },
  { key: 'USGS_Seismic', label: 'USGS' },
  { key: 'NASA_EONET', label: 'NASA EONET' },
  { key: 'OSINT_Relay', label: 'OSINT' },
];

const CATEGORIES = [
  { key: 'seismic', label: 'Seismic' },
  { key: 'natural_hazard', label: 'Natural hazards' },
  { key: 'cyber_infra', label: 'Cyber / infrastructure' },
  { key: 'maritime', label: 'Maritime' },
];

function timestampMs(value) {
  if (typeof value !== 'string' || value.length === 0) return NaN;
  return Date.parse(value);
}

function normalizeNow(value) {
  const result = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(result) ? result : Date.now();
}

/**
 * Build fixed-width UTC buckets from the timestamps already present in the
 * current workspace snapshot. These are record-arrival/timestamp counts, not
 * incident rates, event probabilities, or a historical database time series.
 */
export function buildObservatoryActivityBuckets({
  events = [],
  signals = [],
  now = Date.now(),
  windowHours = 24,
  bucketCount = 6,
} = {}) {
  const endMs = normalizeNow(now);
  const safeHours = Number.isFinite(windowHours) ? Math.max(1, Math.min(168, windowHours)) : 24;
  const safeCount = Number.isInteger(bucketCount) ? Math.max(1, Math.min(24, bucketCount)) : 6;
  const startMs = endMs - safeHours * 60 * 60 * 1000;
  const bucketMs = (endMs - startMs) / safeCount;
  const buckets = Array.from({ length: safeCount }, (_, index) => ({
    index,
    startUtc: new Date(startMs + index * bucketMs).toISOString(),
    endUtc: new Date(startMs + (index + 1) * bucketMs).toISOString(),
    workspaceEvents: 0,
    externalSignals: 0,
  }));

  const add = (value, field) => {
    const time = timestampMs(value);
    if (!Number.isFinite(time) || time < startMs || time > endMs) return;
    const index = Math.min(safeCount - 1, Math.floor((time - startMs) / bucketMs));
    buckets[index][field] += 1;
  };

  for (const event of Array.isArray(events) ? events : []) add(event?.timestamp, 'workspaceEvents');
  for (const signal of Array.isArray(signals) ? signals : []) {
    add(signal?.observedAtIso || signal?.publishedAtIso, 'externalSignals');
  }

  return buckets;
}

export function buildObservatorySourceMix(signals = []) {
  const counts = new Map(SOURCES.map((source) => [source.key, 0]));
  for (const signal of Array.isArray(signals) ? signals : []) {
    if (counts.has(signal?.source)) counts.set(signal.source, counts.get(signal.source) + 1);
  }
  return SOURCES.map((source) => ({ ...source, count: counts.get(source.key) || 0 }));
}

export function buildObservatoryCategoryMix(signals = []) {
  const counts = new Map(CATEGORIES.map((category) => [category.key, 0]));
  for (const signal of Array.isArray(signals) ? signals : []) {
    if (counts.has(signal?.category)) counts.set(signal.category, counts.get(signal.category) + 1);
  }
  return CATEGORIES.map((category) => ({ ...category, count: counts.get(category.key) || 0 }));
}