const WINDOW_MINUTES = { '15m': 15, '1h': 60, '24h': 1440 };

const OPERATION_FAMILIES = [
  { id: 'payments', matches: ['payment', 'path_payment', 'path_payment_strict_receive', 'path_payment_strict_send'] },
  { id: 'claimable_balances', matches: ['create_claimable_balance', 'claim_claimable_balance'] },
  { id: 'smart_contracts', matches: ['invoke_host_function', 'extend_footprint_ttl', 'restore_footprint'] },
  { id: 'account_and_trust', matches: ['create_account', 'change_trust', 'allow_trust', 'set_options', 'manage_data', 'account_merge'] },
  { id: 'exchange_and_liquidity', matches: ['manage_offer', 'manage_buy_offer', 'manage_sell_offer', 'create_passive_sell_offer'] },
];

function numeric(value) {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function operationFamily(operationType) {
  const normalized = String(operationType ?? '').toLowerCase();
  return OPERATION_FAMILIES.find((family) => family.matches.includes(normalized))?.id ?? 'other';
}

/**
 * Derives transparent network pace, operation-family, and sampled-node indicators.
 * All node counts are limited to the supplied recent flow sample; no account IDs
 * are copied into the report object.
 *
 * @param {{windows?: any[], flow?: any[], recent?: any[], generatedAtUtc?: string}} [input]
 */
export function buildPiMainnetNetworkInsights({ windows = [], flow = [], recent = [], generatedAtUtc = null } = {}) {
  const velocity = windows.map((row) => {
    const key = String(row?.window_key ?? '');
    const minutes = WINDOW_MINUTES[key];
    const operations = numeric(row?.operation_count);
    const payments = numeric(row?.payment_count);
    const volume = numeric(row?.native_payment_volume);
    return {
      window: key,
      minutes: minutes ?? null,
      operations,
      payments,
      nativePaymentVolume: volume,
      uniqueSenders: numeric(row?.unique_senders),
      uniqueReceivers: numeric(row?.unique_receivers),
      operationsPerMinute: minutes ? operations / minutes : null,
      paymentsPerMinute: minutes ? payments / minutes : null,
      nativeVolumePerMinute: minutes ? volume / minutes : null,
    };
  });

  const shortWindow = velocity.find((row) => row.window === '15m') ?? null;
  const hourlyWindow = velocity.find((row) => row.window === '1h') ?? null;
  const momentumPct = shortWindow?.operationsPerMinute !== null && shortWindow?.operationsPerMinute !== undefined
    && hourlyWindow?.operationsPerMinute > 0
    ? ((shortWindow.operationsPerMinute / hourlyWindow.operationsPerMinute) - 1) * 100
    : null;

  const familyCounts = new Map(OPERATION_FAMILIES.map((family) => [family.id, 0]));
  familyCounts.set('other', 0);
  for (const row of recent) {
    const family = operationFamily(row?.operation_type);
    familyCounts.set(family, (familyCounts.get(family) ?? 0) + 1);
  }
  const recentOperationLayers = Array.from(familyCounts.entries())
    .map(([id, count]) => ({ id, count, percentage: recent.length ? (count / recent.length) * 100 : 0 }))
    .filter((layer) => layer.count > 0)
    .sort((a, b) => b.count - a.count);

  const senders = new Set();
  const receivers = new Set();
  const allNodes = new Set();
  for (const row of flow) {
    const sender = row?.from_account ?? row?.source_account;
    const receiver = row?.to_account;
    if (typeof sender === 'string' && sender.length) { senders.add(sender); allNodes.add(sender); }
    if (typeof receiver === 'string' && receiver.length) { receivers.add(receiver); allNodes.add(receiver); }
  }
  const nodeSample = {
    flowRecords: flow.length,
    uniqueSenders: senders.size,
    uniqueReceivers: receivers.size,
    uniqueNodes: allNodes.size,
    scope: 'recent_flow_sample_only',
  };

  const observedPayments = familyCounts.get('payments') ?? 0;
  const observedClaimable = familyCounts.get('claimable_balances') ?? 0;
  const observedContracts = familyCounts.get('smart_contracts') ?? 0;
  const recommendations = [
    {
      kind: 'agent',
      title: 'Pi Ledger Velocity Monitor Agent',
      priority: 'high',
      evidence: 'Uses the existing 15m, 1h, and 24h aggregate windows to report operation pace, payment pace, and changes against the hourly rolling baseline.',
      status: 'draft_only',
    },
    {
      kind: 'contract',
      title: 'Soroban Evidence Snapshot Registry — draft specification',
      priority: 'exploratory',
      evidence: 'Could anchor hashes of reviewed, source-attributed network reports after an oracle design, threat model, and independent contract audit are approved.',
      status: 'draft_only',
    },
  ];
  if (observedClaimable > 0) recommendations.push({
    kind: 'agent',
    title: 'Claimable Balance Lifecycle Monitor Agent',
    priority: 'medium',
    evidence: `${observedClaimable} claimable-balance operations appear in the recent operation sample.`,
    status: 'draft_only',
  });
  if (observedContracts > 0) recommendations.push({
    kind: 'agent',
    title: 'Soroban Activity Auditor Agent',
    priority: 'medium',
    evidence: `${observedContracts} smart-contract operations appear in the recent operation sample.`,
    status: 'draft_only',
  });

  const coverage = {
    recentOperationRecords: recent.length,
    flowRecords: flow.length,
    completeHistoricalArchive: false,
    note: 'Velocity uses rolling aggregate windows. Operation families use only the recent operation sample; node counts use only the recent flow sample. These are not full-network node totals or a complete historical archive.',
  };

  return {
    velocity,
    shortWindowMomentumPct: momentumPct,
    recentOperationLayers,
    nodeSample,
    recommendations,
    coverage,
    report: {
      network: 'Pi Mainnet',
      source: 'public Horizon API and the application read-only indexer',
      generatedAtUtc,
      velocity,
      shortWindowMomentumPct: momentumPct,
      recentOperationLayers,
      nodeSample,
      recommendations,
      coverage,
    },
  };
}
