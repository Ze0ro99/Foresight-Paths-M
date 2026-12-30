const SUPPORTED_NETWORKS = new Set(['Pi Network', 'Pi Testnet']);

export function isPiSubscriptionsMaintenance(env = process.env) {
  const network = typeof env.PI_NETWORK === 'string' && env.PI_NETWORK.trim()
    ? env.PI_NETWORK.trim()
    : 'Pi Network';
  if (!SUPPORTED_NETWORKS.has(network)) return true;
  if (env.PI_SUBSCRIPTIONS_MAINTENANCE === 'true') return true;
  // Reopening new Mainnet sales requires explicit owner approval in addition
  // to clearing maintenance, so a stray environment flag cannot start sales.
  if (env.PI_SUBSCRIPTIONS_MAINTENANCE === 'false') {
    return network === 'Pi Network' && env.PI_NEW_SALES_OWNER_APPROVED !== 'true';
  }
  // Production Mainnet fails closed by default. Test and preview environments
  // can explicitly set the flag to false without changing paid entitlements.
  return env.NODE_ENV === 'production' && network === 'Pi Network';
}

export function getPiSubscriptionSalesState(env = process.env) {
  const maintenance = isPiSubscriptionsMaintenance(env);
  return {
    maintenance,
    salesEnabled: !maintenance,
    state: maintenance ? 'maintenance' : 'available',
  };
}
