const SOURCE_DATASETS = Object.freeze({
  'mainnet:news_items': 'news',
  'mainnet:hazard_events': 'hazards',
  'mainnet:pi_chain_operations': 'pi-chain-operations',
});

const EVENT_TYPE = 'observatory.dataset.changed';
const MAX_ENVELOPE_CHARS = 4096;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INTEGER_STRING_PATTERN = /^(0|[1-9][0-9]{0,19})$/;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseTimestamp(value) {
  if (typeof value !== 'string' || value.length < 20 || value.length > 40) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Validate the deliberately small, aggregate-only Broadcast envelope.
 * No table row, account, wallet, receipt, user, or agent result is accepted.
 */
export function validateObservatoryBroadcastEvent(input, options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const maxAgeMs = Number.isFinite(options.maxAgeMs) ? options.maxAgeMs : 180_000;
  const maxFutureMs = Number.isFinite(options.maxFutureMs) ? options.maxFutureMs : 30_000;
  if (!isRecord(input)) return null;
  let serialized;
  try { serialized = JSON.stringify(input); } catch { return null; }
  if (typeof serialized !== 'string' || serialized.length > MAX_ENVELOPE_CHARS) return null;

  const allowedEnvelopeKeys = new Set([
    'schema_version', 'event_id', 'source_id', 'event_type', 'observed_at',
    'source_timestamp', 'ingested_at', 'sequence', 'payload',
  ]);
  if (Object.keys(input).some((key) => !allowedEnvelopeKeys.has(key))) return null;
  if (input.schema_version !== 1 || input.event_type !== EVENT_TYPE) return null;
  if (typeof input.event_id !== 'string' || !UUID_PATTERN.test(input.event_id)) return null;
  if (typeof input.source_id !== 'string' || !Object.hasOwn(SOURCE_DATASETS, input.source_id)) return null;
  if (input.payload === null || !isRecord(input.payload)) return null;

  const dataset = SOURCE_DATASETS[input.source_id];
  if (input.payload.dataset !== dataset) return null;
  const payloadKeys = dataset === 'pi-chain-operations'
    ? new Set(['dataset', 'changed_count', 'max_ledger_sequence'])
    : new Set(['dataset', 'changed_count']);
  if (Object.keys(input.payload).some((key) => !payloadKeys.has(key))) return null;
  if (!Number.isSafeInteger(input.payload.changed_count) || input.payload.changed_count <= 0 || input.payload.changed_count > 1_000_000) return null;
  if (dataset === 'pi-chain-operations' && !INTEGER_STRING_PATTERN.test(String(input.payload.max_ledger_sequence ?? ''))) return null;

  const observedAt = parseTimestamp(input.observed_at);
  const ingestedAt = parseTimestamp(input.ingested_at);
  const sourceTimestamp = input.source_timestamp === null ? null : parseTimestamp(input.source_timestamp);
  if (observedAt === null || ingestedAt === null) return null;
  if (input.source_timestamp !== null && sourceTimestamp === null) return null;
  if (ingestedAt < observedAt || observedAt > now + maxFutureMs || ingestedAt > now + maxFutureMs) return null;
  if (now - observedAt > maxAgeMs) return null;
  if (typeof input.sequence !== 'string' || !INTEGER_STRING_PATTERN.test(input.sequence) || input.sequence === '0') return null;

  return Object.freeze({
    schemaVersion: 1,
    eventId: input.event_id,
    sourceId: input.source_id,
    eventType: EVENT_TYPE,
    dataset,
    observedAt: input.observed_at,
    sourceTimestamp: input.source_timestamp,
    ingestedAt: input.ingested_at,
    sequence: input.sequence,
    changedCount: input.payload.changed_count,
    maxLedgerSequence: dataset === 'pi-chain-operations' ? input.payload.max_ledger_sequence : null,
  });
}

export function createObservatoryEventGate(options = {}) {
  const seenIds = new Set();
  const seenOrder = [];
  const lastSequenceBySource = new Map();
  const maxRememberedIds = Number.isSafeInteger(options.maxRememberedIds) && options.maxRememberedIds > 0
    ? options.maxRememberedIds
    : 512;

  return {
    accept(input, now = Date.now()) {
      const event = validateObservatoryBroadcastEvent(input, { ...options, now });
      if (!event || seenIds.has(event.eventId)) return null;
      const sequence = BigInt(event.sequence);
      const previous = lastSequenceBySource.get(event.sourceId);
      if (previous !== undefined && sequence < previous) return null;
      seenIds.add(event.eventId);
      seenOrder.push(event.eventId);
      lastSequenceBySource.set(event.sourceId, sequence);
      while (seenOrder.length > maxRememberedIds) {
        const expired = seenOrder.shift();
        if (expired) seenIds.delete(expired);
      }
      return event;
    },
    reset() {
      seenIds.clear();
      seenOrder.length = 0;
      lastSequenceBySource.clear();
    },
  };
}
