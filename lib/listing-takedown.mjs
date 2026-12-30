/**
 * Creator-rights takedown request state machine (draft/review only).
 * A request never deletes a listing by itself: it moves through human
 * review, the listing owner can counter-notice, and only a reviewed
 * decision hides a listing. No automatic enforcement, no legal claim.
 */
export const TAKEDOWN_STATES = Object.freeze([
  'draft', 'submitted', 'under_review', 'owner_notified',
  'counter_notice', 'upheld_hidden', 'rejected_visible', 'withdrawn',
]);

const TRANSITIONS = Object.freeze({
  draft: ['submitted', 'withdrawn'],
  submitted: ['under_review', 'withdrawn'],
  under_review: ['owner_notified', 'rejected_visible'],
  owner_notified: ['counter_notice', 'upheld_hidden'],
  counter_notice: ['upheld_hidden', 'rejected_visible'],
  upheld_hidden: [], rejected_visible: [], withdrawn: [],
});

export function canTransitionTakedown(from, to) {
  return Boolean(TRANSITIONS[from]?.includes(to));
}

export function validateTakedownRequest(request = {}) {
  const errors = [];
  if (!request.listingId) errors.push('listingId required');
  if (!request.claimantPiUid) errors.push('claimant Pi identity required');
  if (String(request.basis ?? '').trim().length < 30) {
    errors.push('basis must explain the original work and the copy in at least 30 characters');
  }
  if (!request.originalFingerprint) errors.push('original listing fingerprint required');
  return { valid: errors.length === 0, errors };
}

export function nextTakedownState(request, to, actor) {
  if (!canTransitionTakedown(request?.state, to)) {
    return { ok: false, reason: `Transition ${request?.state} -> ${to} is not allowed` };
  }
  if (['upheld_hidden', 'rejected_visible'].includes(to) && actor !== 'reviewer') {
    return { ok: false, reason: 'Only a human reviewer can decide a takedown' };
  }
  return { ok: true, state: to, listingHidden: to === 'upheld_hidden' };
}
