/**
 * Intellectual-property originality guard for agent / smart-contract listings.
 * Deterministic, local and free: normalizes listing text, fingerprints it and
 * measures token similarity against existing listings. An exact copy is
 * blocked; a near copy must declare a concrete differentiation (faster,
 * stronger, cheaper to run, new capability) before it can be listed.
 * This is a marketplace hygiene check, not a legal determination.
 */
export const MIN_DIFFERENTIATION_CHARS = 20;
export const EXACT_COPY_THRESHOLD = 0.92;
export const NEAR_COPY_THRESHOLD = 0.6;

const STOP = new Set(['the','a','an','and','or','for','to','of','in','on','with','agent','ai','smart','contract','في','من','إلى','على','وكيل','عقد','ذكي']);

export function normalizeListingText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u064B-\u0652]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP.has(token));
}

export function listingFingerprint(value) {
  const tokens = [...new Set(normalizeListingText(value))].sort();
  let hash = 0x811c9dc5;
  const joined = tokens.join(' ');
  for (let i = 0; i < joined.length; i += 1) {
    hash ^= joined.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `fp-${hash.toString(16).padStart(8, '0')}-${tokens.length}`;
}

export function listingSimilarity(left, right) {
  const a = new Set(normalizeListingText(left));
  const b = new Set(normalizeListingText(right));
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared / (a.size + b.size - shared);
}

/**
 * @param {{title?:string, summary?:string, differentiation?:string}} candidate
 * @param {Array<{id?:string,title?:string,summary?:string}>} existing
 */
export function assessListingOriginality(candidate, existing = []) {
  const text = `${candidate?.title ?? ''} ${candidate?.summary ?? ''}`;
  const fingerprint = listingFingerprint(text);
  let closest = null;
  for (const item of existing) {
    const other = `${item?.title ?? ''} ${item?.summary ?? ''}`;
    const score = listingSimilarity(text, other);
    if (!closest || score > closest.score) closest = { id: item?.id ?? null, score };
  }
  const score = closest?.score ?? 0;
  const differentiation = String(candidate?.differentiation ?? '').trim();
  if (score >= EXACT_COPY_THRESHOLD) {
    return { verdict: 'exact_copy', allowed: false, fingerprint, closest, requiresDifferentiation: true,
      reason: 'This listing is effectively identical to an existing one. Copying another creator agent or contract is not allowed; build a materially different one.' };
  }
  if (score >= NEAR_COPY_THRESHOLD && differentiation.length < MIN_DIFFERENTIATION_CHARS) {
    return { verdict: 'near_copy', allowed: false, fingerprint, closest, requiresDifferentiation: true,
      reason: 'This listing closely resembles an existing one. Declare a concrete differentiation (faster, stronger, lower effort, or a new capability) of at least 20 characters.' };
  }
  return { verdict: score >= NEAR_COPY_THRESHOLD ? 'differentiated' : 'distinct', allowed: true, fingerprint, closest, requiresDifferentiation: false,
    reason: score >= NEAR_COPY_THRESHOLD ? 'Similar listing accepted with declared differentiation.' : 'No close match found.' };
}
