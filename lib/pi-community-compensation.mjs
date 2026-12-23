import { callPiPrivateRpc } from './pi-private-rpc.mjs';

function validUid(value) {
  return typeof value === 'string' && value.trim().length >= 3 && value.trim().length <= 160;
}

export async function getPiCommunityCompensationStatus(uid, fetchImpl = fetch) {
  if (!validUid(uid)) throw new Error('A verified Pi identity is required.');
  return callPiPrivateRpc('get_pi_community_compensation_status', {
    p_pi_uid: uid.trim(),
  }, fetchImpl);
}

export async function submitPiCommunityCompensationNominations({ referrerUid, referredUids }, fetchImpl = fetch) {
  if (!validUid(referrerUid) || !Array.isArray(referredUids) || referredUids.length !== 5 ||
      referredUids.some((uid) => !validUid(uid)) ||
      new Set(referredUids.map((uid) => uid.trim())).size !== 5 ||
      referredUids.some((uid) => uid.trim() === referrerUid.trim())) {
    return { ok: false, status: 'exactly_five_distinct_pi_uids_required' };
  }
  return callPiPrivateRpc('submit_pi_community_compensation_nominations', {
    p_referrer_pi_uid: referrerUid.trim(),
    p_referred_pi_uids: referredUids.map((uid) => uid.trim()),
  }, fetchImpl);
}

export async function confirmPiCommunityCompensationReferrer({ referredUid, referrerUid }, fetchImpl = fetch) {
  if (!validUid(referredUid) || !validUid(referrerUid) || referredUid.trim() === referrerUid.trim()) {
    return { ok: false, status: 'invalid_or_self_referral' };
  }
  return callPiPrivateRpc('confirm_pi_community_compensation_referrer', {
    p_referred_pi_uid: referredUid.trim(),
    p_referrer_pi_uid: referrerUid.trim(),
  }, fetchImpl);
}
