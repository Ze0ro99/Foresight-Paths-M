/**
 * Probabilistic aftershock "clock" — honest by construction.
 *
 * Earthquakes cannot be predicted to a date, place and magnitude, and this
 * module never claims otherwise. What seismology *can* state is a rate:
 * after a mainshock, aftershocks decay with time following the modified
 * Omori law. We use the generic Reasenberg & Jones (1989, 1994) form
 * published for operational aftershock forecasts (the same family USGS
 * uses for its aftershock forecast pages):
 *
 *   rate(t) = 10^(a + b·(M_main − M_min)) / (t + c)^p   [events/day ≥ M_min]
 *   generic parameters: a = −1.67, b = 0.91, p = 1.08, c = 0.05 days
 *
 * The expected count in a window is the integral of the rate; assuming a
 * Poisson process, P(at least one) = 1 − exp(−expected). Uncertainty is
 * shown, not hidden: productivity `a` varies by region/sequence, so every
 * probability is reported with a low/high band from a ± 0.5 (about a
 * factor of three in rate). The "clock" is a probability window (the times
 * by which the cumulative chance reaches 25% / 50% / 75%), never a
 * countdown to a certain event — it may legitimately answer "may not
 * happen within 30 days".
 *
 * A clock exists only when anchored to a real, provider-reported mainshock
 * (M ≥ 5.5 within the past 30 days). With no such anchor the outlook is
 * empty: we do not invent a pending earthquake.
 */

export const SEISMIC_OUTLOOK_MODEL = Object.freeze({
  name: 'Reasenberg–Jones generic aftershock rate (modified Omori decay)',
  a: -1.67,
  b: 0.91,
  p: 1.08,
  cDays: 0.05,
  productivityUncertaintyLog10: 0.5,
  mainshockMinMagnitude: 5.5,
  mainshockMaxAgeDays: 30,
  bathMagnitudeDrop: 1.2,
});

export const SEISMIC_OUTLOOK_DISCLAIMER = Object.freeze({
  en: 'Probabilistic estimate, not a prediction: this is the statistical aftershock rate after a real mainshock (modified Omori decay). It gives a chance over a time window with an uncertainty band — never a certain date, place or magnitude. An aftershock may not occur at all.',
  ar: 'تقدير احتمالي، لا تنبؤ مؤكد: هذا هو المعدل الإحصائي للهزات الارتدادية بعد زلزال رئيسي حقيقي (تناقص أوموري المعدّل). يعطي احتمالاً ضمن نافذة زمنية مع نطاق عدم يقين — أبداً موعداً أو مكاناً أو قدراً يقينياً. وقد لا تحدث أي هزة ارتدادية أصلاً.',
});

const DAY_MS = 86400000;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

function parseClock(now) {
  const value = now instanceof Date ? now.getTime() : typeof now === 'string' ? Date.parse(now) : Number(now);
  if (!Number.isFinite(value)) throw new TypeError('A valid outlook clock is required');
  return value;
}

function expectedCount(mainMagnitude, minMagnitude, startDays, endDays, aOffset = 0) {
  const { a, b, p, cDays } = SEISMIC_OUTLOOK_MODEL;
  const productivity = 10 ** (a + aOffset + b * (mainMagnitude - minMagnitude));
  // ∫ productivity/(t+c)^p dt from start to end (p ≠ 1).
  const integral = ((startDays + cDays) ** (1 - p) - (endDays + cDays) ** (1 - p)) / (p - 1);
  return productivity * integral;
}

function probabilityAtLeastOne(expected) {
  return 1 - Math.exp(-Math.max(0, expected));
}

function windowProbability(mainMagnitude, minMagnitude, ageDays, horizonDays) {
  const { productivityUncertaintyLog10 } = SEISMIC_OUTLOOK_MODEL;
  const central = expectedCount(mainMagnitude, minMagnitude, ageDays, ageDays + horizonDays, 0);
  const low = expectedCount(mainMagnitude, minMagnitude, ageDays, ageDays + horizonDays, -productivityUncertaintyLog10);
  const high = expectedCount(mainMagnitude, minMagnitude, ageDays, ageDays + horizonDays, productivityUncertaintyLog10);
  return {
    horizonDays,
    expectedCount: central,
    probability: probabilityAtLeastOne(central),
    probabilityLow: probabilityAtLeastOne(low),
    probabilityHigh: probabilityAtLeastOne(high),
  };
}

/**
 * Days from now until the cumulative chance of at least one aftershock
 * ≥ minMagnitude reaches `quantile`, searching up to `searchDays`.
 * Returns null when the decaying rate never accumulates that much chance —
 * an honest "may not happen", not a date pushed further out.
 */
function daysUntilCumulativeChance(mainMagnitude, minMagnitude, ageDays, quantile, searchDays = 30) {
  const needed = -Math.log(1 - quantile);
  const total = expectedCount(mainMagnitude, minMagnitude, ageDays, ageDays + searchDays, 0);
  if (total < needed) return null;
  let lo = 0;
  let hi = searchDays;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    if (expectedCount(mainMagnitude, minMagnitude, ageDays, ageDays + mid, 0) < needed) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function round(value, digits = 3) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * Build one aftershock clock for a mainshock record
 * ({ id, magnitude, occurredAtIso, title, locationName, sourceLabel, url }).
 * Returns null when the anchor is not a qualifying recent mainshock.
 */
export function buildAftershockClock(mainshock, now = Date.now()) {
  if (!mainshock || typeof mainshock !== 'object') return null;
  const nowMs = parseClock(now);
  const magnitude = mainshock.magnitude;
  const occurredMs = Date.parse(mainshock.occurredAtIso || '');
  if (typeof magnitude !== 'number' || !Number.isFinite(magnitude)
    || magnitude < SEISMIC_OUTLOOK_MODEL.mainshockMinMagnitude || magnitude > 10) return null;
  if (!Number.isFinite(occurredMs) || occurredMs <= 0 || occurredMs > nowMs + MAX_FUTURE_SKEW_MS) return null;
  const ageDays = Math.max(0, (nowMs - occurredMs) / DAY_MS);
  if (ageDays > SEISMIC_OUTLOOK_MODEL.mainshockMaxAgeDays) return null;

  // Båth's law: the largest aftershock is typically ~1.2 magnitude units
  // below the mainshock; track that threshold plus a felt-level M4.5.
  const bathThreshold = Math.round((magnitude - SEISMIC_OUTLOOK_MODEL.bathMagnitudeDrop) * 10) / 10;
  const targets = [...new Set([bathThreshold, 4.5])].sort((x, y) => y - x).map((minMagnitude) => {
    const quartileDays = daysUntilCumulativeChance(magnitude, minMagnitude, ageDays, 0.25);
    const medianDays = daysUntilCumulativeChance(magnitude, minMagnitude, ageDays, 0.5);
    const upperQuartileDays = daysUntilCumulativeChance(magnitude, minMagnitude, ageDays, 0.75);
    const at = (days) => (days === null ? null : new Date(nowMs + days * DAY_MS).toISOString());
    return {
      minMagnitude,
      isBathThreshold: minMagnitude === bathThreshold,
      windows: [1, 7, 30].map((horizonDays) => {
        const w = windowProbability(magnitude, minMagnitude, ageDays, horizonDays);
        return {
          horizonDays,
          expectedCount: round(w.expectedCount),
          probability: round(w.probability),
          probabilityLow: round(w.probabilityLow),
          probabilityHigh: round(w.probabilityHigh),
        };
      }),
      // The clock window: cumulative chance reaches 25% → 50% → 75%.
      // Any leg may be null (chance never accumulates that far in 30 days).
      clockWindow: {
        chance25AtIso: at(quartileDays),
        chance50AtIso: at(medianDays),
        chance75AtIso: at(upperQuartileDays),
        searchHorizonDays: 30,
      },
    };
  });

  return {
    mainshock: {
      id: typeof mainshock.id === 'string' ? mainshock.id.slice(0, 220) : '',
      title: typeof mainshock.title === 'string' ? mainshock.title.slice(0, 500) : '',
      locationName: typeof mainshock.locationName === 'string' ? mainshock.locationName.slice(0, 250) : '',
      sourceLabel: typeof mainshock.sourceLabel === 'string' ? mainshock.sourceLabel.slice(0, 120) : '',
      magnitude,
      occurredAtIso: new Date(occurredMs).toISOString(),
      ageDays: round(ageDays, 2),
      url: typeof mainshock.url === 'string' ? mainshock.url : null,
    },
    model: { ...SEISMIC_OUTLOOK_MODEL },
    targets,
    disclaimer: { ...SEISMIC_OUTLOOK_DISCLAIMER },
    computedAtIso: new Date(nowMs).toISOString(),
  };
}

/**
 * Clocks for the strongest qualifying mainshocks among archive/live records.
 * Duplicate reports of one incident (same time ±15 min, place within ~1°,
 * magnitude ±0.5) collapse to a single clock so two catalogues never look
 * like two pending earthquakes.
 * @returns {Array<NonNullable<ReturnType<typeof buildAftershockClock>>>}
 */
export function buildAftershockClocks(records, now = Date.now(), maxClocks = 3) {
  const nowMs = parseClock(now);
  const candidates = (Array.isArray(records) ? records : [])
    .filter((record) => record && record.category === 'seismic')
    .map((record) => buildAftershockClock(record, nowMs))
    .filter(Boolean)
    .sort((a, b) => b.mainshock.magnitude - a.mainshock.magnitude
      || Date.parse(b.mainshock.occurredAtIso) - Date.parse(a.mainshock.occurredAtIso));
  const sourceById = new Map((Array.isArray(records) ? records : []).map((r) => [r?.id, r]));
  const clocks = [];
  for (const clock of candidates) {
    const record = sourceById.get(clock.mainshock.id);
    const duplicate = clocks.some((kept) => {
      const keptRecord = sourceById.get(kept.mainshock.id);
      if (!record || !keptRecord) return false;
      return Math.abs(Date.parse(clock.mainshock.occurredAtIso) - Date.parse(kept.mainshock.occurredAtIso)) <= 15 * 60 * 1000
        && Math.abs(clock.mainshock.magnitude - kept.mainshock.magnitude) <= 0.5
        && Math.abs((record.lat ?? 999) - (keptRecord.lat ?? -999)) <= 1
        && Math.abs((record.lng ?? 999) - (keptRecord.lng ?? -999)) <= 1;
    });
    if (!duplicate) clocks.push(clock);
    if (clocks.length >= Math.max(1, Math.min(maxClocks, 5))) break;
  }
  return clocks;
}
