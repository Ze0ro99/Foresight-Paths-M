/**
 * Phase 29c: compact client projection for POST /api/analyze-event.
 *
 * Root cause of Ka's "Request body is too large" on «توقع المسار
 * القادم» (simulate_next): both callers sent EVERY event in full
 * (filmScene, ACH notes, AI quality, …) plus full mathMetrics with
 * equationSteps, while the server caps the body at 32 KB and only
 * ever reads the last 5 context events. As the timeline grows the
 * request inevitably crosses the cap.
 *
 * This projection sends only the fields the server reads, truncates
 * long text, keeps the newest 5 context events, and shrinks further
 * until the encoded body fits a 24 KB budget (safely under the cap).
 */

export const ANALYZE_BODY_BUDGET_BYTES = 24 * 1024;
export const ANALYZE_CONTEXT_EVENT_LIMIT = 5;

function text(value, maxChars) {
  if (typeof value !== 'string') return undefined;
  const clean = value.trim();
  if (!clean) return undefined;
  return clean.length <= maxChars ? clean : clean.slice(0, maxChars).trimEnd() + '…';
}

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function compactCoordinates(coordinates) {
  if (!coordinates || typeof coordinates !== 'object') return undefined;
  const out = {
    lat: num(coordinates.lat),
    lng: num(coordinates.lng),
    city: text(coordinates.city, 80),
    regionCode: text(coordinates.regionCode, 40),
    asnOrHub: text(coordinates.asnOrHub, 80),
  };
  return Object.values(out).some((value) => value !== undefined) ? out : undefined;
}

function compactContextEvent(event, summaryChars) {
  if (!event || typeof event !== 'object') return null;
  return {
    sequence: num(event.sequence),
    timestamp: text(event.timestamp, 40),
    elapsedMinutes: num(event.elapsedMinutes),
    sourceName: text(event.sourceName, 120),
    reliabilityGrade: text(event.reliabilityGrade, 8),
    sector: text(event.sector, 40),
    track: text(event.track, 40),
    platformLayer: text(event.platformLayer, 40),
    threatMechanism: text(event.threatMechanism, 40),
    coordinates: compactCoordinates(event.coordinates),
    title: text(event.title, 180),
    summary: text(event.summary, summaryChars),
    spofNode: text(event.spofNode, 160),
    marketImpactBps: num(event.marketImpactBps),
    latencySpikeMs: num(event.latencySpikeMs),
    disinfoVelocity: num(event.disinfoVelocity),
  };
}

function compactTargetEvent(event, summaryChars) {
  const base = compactContextEvent(event, summaryChars);
  if (!base) return undefined;
  const ach = event.achEvidence && typeof event.achEvidence === 'object'
    ? Object.fromEntries(Object.entries(event.achEvidence).slice(0, 8).map(([key, value]) => [
        key,
        value && typeof value === 'object'
          ? {
              polarity: text(value.polarity, 16),
              weight: num(value.weight),
              note: text(value.note, 140),
            }
          : undefined,
      ]))
    : undefined;
  const delta = event.scenarioDelta && typeof event.scenarioDelta === 'object'
    ? {
        adaptation: num(event.scenarioDelta.adaptation),
        fragmentation: num(event.scenarioDelta.fragmentation),
        fragility: num(event.scenarioDelta.fragility),
      }
    : undefined;
  return {
    ...base,
    technicalDetails: text(event.technicalDetails, summaryChars),
    bgpAnomalyFlag: typeof event.bgpAnomalyFlag === 'boolean' ? event.bgpAnomalyFlag : undefined,
    achEvidence: ach,
    scenarioDelta: delta,
    redTeamCounter: text(event.redTeamCounter, 200),
  };
}

function compactMathMetrics(mathMetrics) {
  if (!mathMetrics || typeof mathMetrics !== 'object') return undefined;
  const out = {};
  for (const [key, value] of Object.entries(mathMetrics)) {
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
  }
  return Object.keys(out).length ? out : undefined;
}

export function buildCompactAnalyzeBody({ mode, locale, event, contextEvents, mathMetrics } = {}) {
  const allContext = Array.isArray(contextEvents) ? contextEvents : [];
  const attempts = [
    { contextLimit: ANALYZE_CONTEXT_EVENT_LIMIT, summaryChars: 360, includeMath: true },
    { contextLimit: ANALYZE_CONTEXT_EVENT_LIMIT, summaryChars: 180, includeMath: true },
    { contextLimit: 3, summaryChars: 120, includeMath: true },
    { contextLimit: 1, summaryChars: 80, includeMath: false },
    { contextLimit: 0, summaryChars: 80, includeMath: false },
  ];
  let last = null;
  for (const attempt of attempts) {
    const body = {
      mode: mode === 'simulate_next' ? 'simulate_next' : 'analyze',
      locale: typeof locale === 'string' ? locale : 'en',
      ...(event ? { event: compactTargetEvent(event, attempt.summaryChars) } : {}),
      contextEvents: (attempt.contextLimit === 0
        ? []
        : allContext.slice(-attempt.contextLimit))
        .map((candidate) => compactContextEvent(candidate, attempt.summaryChars))
        .filter(Boolean),
      ...(attempt.includeMath && mathMetrics
        ? { mathMetrics: compactMathMetrics(mathMetrics) }
        : {}),
    };
    const encoded = JSON.stringify(body);
    const bytes = new TextEncoder().encode(encoded).byteLength;
    last = { body, encoded, bytes };
    if (bytes <= ANALYZE_BODY_BUDGET_BYTES) return last;
  }
  return last;
}

export function analyzeRequestTooLargeMessage(locale) {
  return locale === 'ar'
    ? 'حجم بيانات الطلب كبير جداً. قلّل عدد الأحداث أو اختصر النصوص ثم حاول مرة أخرى؛ لم يُرسل أي طلب مدفوع ولم تُفقد بياناتك.'
    : 'The request data is too large. Reduce the number of events or shorten the text, then try again; no paid request was sent and your data was not lost.';
}
