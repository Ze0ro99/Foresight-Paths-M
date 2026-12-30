const SUPPORTED_NETWORKS = new Set(['Pi Network', 'Pi Testnet']);

export function isPiSubscriptionsMaintenance(env = process.env) {
  const network = typeof env.PI_NETWORK === 'string' && env.PI_NETWORK.trim()
    ? env.PI_NETWORK.trim()
    : 'Pi Network';
  if (!SUPPORTED_NETWORKS.has(network)) return true;
  if (env.PI_SUBSCRIPTIONS_MAINTENANCE === 'true') return true;
  // Reopening new Mainnet sales requires explicit owner approval in addition
  // to clearing maintenance, so a stray environment flag cannot start sales.
  // Owner explicitly approved reopening Premium + Link Sentinel sales on
  // 2026-12-30. Recorded approval opens sales when maintenance is unset or
  // false; PI_SUBSCRIPTIONS_MAINTENANCE=true remains the kill switch and
  // PI_NEW_SALES_OWNER_APPROVED=false revokes the recorded approval.
  if (env.PI_NEW_SALES_OWNER_APPROVED === 'false') return network === 'Pi Network';
  return false;
}

export function getPiSubscriptionSalesState(env = process.env) {
  const maintenance = isPiSubscriptionsMaintenance(env);
  return {
    maintenance,
    salesEnabled: !maintenance,
    state: maintenance ? 'maintenance' : 'available',
  };
}
