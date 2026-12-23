import { callPiPrivateRpc } from './pi-private-rpc.mjs';

export async function claimPiLegacyPaidAccount(uid, fetchImpl = fetch) {
  if (typeof uid !== 'string' || uid.trim().length < 3 || uid.trim().length > 160) {
    throw new Error('A verified Pi identity is required.');
  }
  return callPiPrivateRpc('claim_pi_legacy_paid_account', {
    p_pi_uid: uid.trim(),
  }, fetchImpl);
}

export async function getPiLegacyPaidImportStatus(fetchImpl = fetch) {
  return callPiPrivateRpc('get_pi_legacy_paid_import_status', {}, fetchImpl);
}

export async function importPiLegacyPaidAccounts({ adminUid, records }, fetchImpl = fetch) {
  if (typeof adminUid !== 'string' || adminUid.trim().length < 3 || !Array.isArray(records) || records.length !== 18) {
    return { ok: false, status: 'exactly_18_verified_payments_required' };
  }
  return callPiPrivateRpc('import_pi_legacy_paid_accounts', {
    p_admin_pi_uid: adminUid.trim(),
    p_records: records,
  }, fetchImpl);
}
