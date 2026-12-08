/**
 * Temporal context for selected Observatory map records.
 *
 * Counts only timestamped records already present in the current workspace.
 * These are feed/workspace arrival indicators, not incident rates or forecasts.
 */
/** @param {any} record */
function parseTimestamp(record) {
  const candidates = [
    record?.timestamp,
    record?.publishedAtIso,
    record?.published_at,
    record?.observedAt,
    record?.observed_at,
    record?.occurredAt,
    record?.occurred_at,
  ];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' && typeof candidate !== 'number') continue;
    const value = typeof candidate === 'number' ? candidate : Date.parse(candidate);
    if (Number.isFinite(value)) return value < 1e12 ? value * 1000 : value;
  }
  return null;
}

/** @param {{kind?: string, id?: string}|null} selectedItem @param {any[]} events @param {any[]} signals */
function selectedRecord(selectedItem, events, signals) {
  if (selectedItem?.kind === 'event') return events.find((item) => item?.id === selectedItem.id) ?? null;
  if (selectedItem?.kind === 'global_signal') return signals.find((item) => item?.id === selectedItem.id) ?? null;
  return null;
}

/** @param {{selectedItem?: {kind: string, id: string}|null, events?: any[], signals?: any[], now?: number}} [input] */
export function computeSelectedTemporalIndicators({
  selectedItem,
  events = [],
  signals = [],
  now = Date.now(),
} = {}) {
  if (!selectedItem || !Number.isFinite(now)) return null;
  const record = selectedRecord(selectedItem, events, signals);
  if (!record) return null;

  const records = [
    ...events.map((item) => ({ kind: 'event', item })),
    ...signals.map((item) => ({ kind: 'global_signal', item })),
  ];
  const timestamps = records
    .map(({ item }) => parseTimestamp(item))
    .filter((value) => value !== null);
  const currentStart = now - 60 * 60 * 1000;
  const previousStart = now - 2 * 60 * 60 * 1000;
  const lastHour = timestamps.filter((value) => value >= currentStart && value <= now).length;
  const previousHour = timestamps.filter((value) => value >= previousStart && value < currentStart).length;
  const selectedAt = parseTimestamp(record);
  const ageHours = selectedAt === null ? null : Math.max(0, (now - selectedAt) / 3600000);
  const changePct = previousHour === 0
    ? (lastHour === 0 ? 0 : null)
    : ((lastHour - previousHour) / previousHour) * 100;
  const economicImpactBps = typeof record.marketImpactBps === 'number' && Number.isFinite(record.marketImpactBps)
    ? record.marketImpactBps
    : null;

  return {
    selectedAtUtc: selectedAt === null ? null : new Date(selectedAt).toISOString(),
    ageHours,
    recordsLastHour: lastHour,
    recordsPreviousHour: previousHour,
    recordsPerHour: lastHour,
    velocityChangePct: changePct,
    economicImpactBps,
    basis: 'timestamped_workspace_records',
  };
}
