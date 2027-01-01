/**
 * Phase 29d — honest traffic counts.
 *
 * "Live aircraft (0)" used to be ambiguous: it could mean still
 * loading, source unavailable, stale sample, or a genuine zero. The
 * suffix now distinguishes those states, and a genuine zero is stated
 * in words next to the layer instead of looking like a broken feed.
 */

export function trafficCountSuffix(status, count, locale) {
  const ar = locale === 'ar';
  switch (status) {
    case 'loading':
      return ' (…)';
    case 'unavailable':
      return ar ? ' (غير متاح)' : ' (unavailable)';
    case 'stale':
      return ar ? ' (قديمة)' : ' (stale)';
    case 'live':
      return ` (${count})`;
    default:
      return '';
  }
}

export function trafficZeroNote(kind, status, count, locale) {
  if (status !== 'live' || count !== 0) return null;
  const ar = locale === 'ar';
  if (kind === 'aircraft') {
    return ar
      ? 'لا طائرات مرصودة الآن في هذه المنطقة'
      : 'No aircraft observed in this region right now';
  }
  return ar
    ? 'لا سفن مرصودة الآن في مياه فنلندا/البلطيق'
    : 'No vessels observed in Finnish/Baltic waters right now';
}
