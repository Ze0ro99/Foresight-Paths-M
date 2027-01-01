/**
 * Phase 25E — Pi node + SmartContracts readiness (pure, no I/O).
 *
 * Audit: docs/PI_NODE_AND_SMARTCONTRACTS_AUDIT_2027-01-01.md
 *
 * Decisions encoded here, all fail-closed:
 * - PiCoreTeam/pi-node-docker: DEFER (reference only). Foresight reads public
 *   Horizon read-only; a self-hosted node gives the app no benefit and the
 *   owner's 4 GB device cannot carry one.
 * - Ze0ro99/pi-node-docker fork: REJECT for app use (diverged, unaudited).
 * - PiNetwork/SmartContracts: DEFER behind closed flags. The official
 *   subscription contract is Soroban, Testnet-only v1, will be replaced
 *   before Mainnet, external audit ongoing. No Mainnet claim.
 * - Ze0ro99/SmartContracts fork: REJECT for app use (large unaudited
 *   extension surface, license divergence).
 *
 * Nothing in this module enables a contract, signing, a node, Docker, a
 * deployment, A2U, x402, or Link Sentinel sale. Premium stays the existing
 * one-time U2A pass with manual renewal; native recurring stays disabled.
 * PFO/PFOs are internal in-app points only — never Pi, never a blockchain
 * token, never settled on-chain.
 */

export const PI_CONTRACT_FLAGS = Object.freeze({
  mainnetContractEnabled: false,
  signingEnabled: false,
  subscriptionV1MainnetAllowed: false,
  testnetContractDeploymentEnabled: false,
  selfHostedNodeRequired: false,
  nativeRecurringBillingEnabled: false,
});

/** PFO boundary restated for contract work: internal points, not a token. */
export const PFO_BOUNDARY = Object.freeze({
  internalPointsOnly: true,
  isPi: false,
  isBlockchainToken: false,
  onChainSettlementEnabled: false,
});

/**
 * What must be true before any Testnet contract experiment is even proposed.
 * Every item starts unsatisfied; flipping one requires its own reviewed PR.
 */
export const TESTNET_READINESS_CHECKLIST = Object.freeze([
  Object.freeze({
    id: 'official-testnet-contract-address',
    label: 'Official Pi Testnet contract address confirmed from Pi documentation',
    satisfied: false,
  }),
  Object.freeze({
    id: 'subscription-v1-replacement-plan',
    label: 'Plan for subscription v1 replacement (new address, re-register, resubscribe) documented',
    satisfied: false,
  }),
  Object.freeze({
    id: 'external-audit-status',
    label: 'External audit status of the official contract checked and recorded',
    satisfied: false,
  }),
  Object.freeze({
    id: 'testnet-only-wallet',
    label: 'Dedicated Testnet-only wallet, never a Mainnet wallet or seed',
    satisfied: false,
  }),
  Object.freeze({
    id: 'no-mainnet-fallback',
    label: 'Code path proven unable to fall back to Mainnet (flags stay closed)',
    satisfied: false,
  }),
  Object.freeze({
    id: 'owner-approval',
    label: 'Explicit owner approval for the specific Testnet experiment',
    satisfied: false,
  }),
]);

/**
 * Official pi-node-docker port map. Internal ports must never be exposed
 * publicly: PostgreSQL, Horizon admin, and stellar-core HTTP are local-only.
 */
export const PI_NODE_PORTS = Object.freeze([
  Object.freeze({ hostPort: 31401, containerPort: 8000, service: 'Horizon', exposure: 'host' }),
  Object.freeze({ hostPort: 31402, containerPort: 31402, service: 'Peer', exposure: 'host' }),
  Object.freeze({ hostPort: 31403, containerPort: 1570, service: 'History archive', exposure: 'host' }),
  Object.freeze({ hostPort: null, containerPort: 5432, service: 'PostgreSQL', exposure: 'internal-only' }),
  Object.freeze({ hostPort: null, containerPort: 6060, service: 'Horizon admin', exposure: 'internal-only' }),
  Object.freeze({ hostPort: null, containerPort: 11626, service: 'stellar-core HTTP', exposure: 'internal-only' }),
]);

export const PI_NODE_INTERNAL_PORT_WARNINGS = Object.freeze(
  PI_NODE_PORTS.filter((port) => port.exposure === 'internal-only').map((port) =>
    Object.freeze({
      port: port.containerPort,
      service: port.service,
      exposePublicly: false,
      warning: `Never expose ${port.service} (${port.containerPort}) publicly; it is internal-only.`,
    }),
  ),
);

/** Documented minimums for a Pi node (dedicated, not shared with a desktop). */
export const PI_NODE_MINIMUMS = Object.freeze({
  vCpu: 4,
  dedicatedRamGb: 4,
  diskGbMin: 150,
  diskGbMax: 300,
});

/**
 * Verdict on running a full Pi node on a device with `deviceRamGb` total RAM.
 * The node alone wants 4 GB dedicated, so a 4 GB-total device that also runs
 * a desktop/Docker is unsuitable — it would starve everything else, and the
 * app gains nothing over public Horizon read-only access.
 */
export function nodeSuitability(deviceRamGb) {
  if (typeof deviceRamGb !== 'number' || !Number.isFinite(deviceRamGb) || deviceRamGb <= 0) {
    throw new TypeError('deviceRamGb must be a positive number of total device RAM in GB.');
  }
  if (deviceRamGb <= PI_NODE_MINIMUMS.dedicatedRamGb) {
    return Object.freeze({
      verdict: 'unsuitable',
      requiredForApp: false,
      reason:
        'A Pi node needs 4 GB RAM dedicated; a device with that much total RAM cannot also run a desktop and Docker. Foresight reads public Horizon read-only and needs no self-hosted node.',
    });
  }
  if (deviceRamGb < PI_NODE_MINIMUMS.dedicatedRamGb * 2) {
    return Object.freeze({
      verdict: 'marginal',
      requiredForApp: false,
      reason:
        'RAM exceeds the node minimum but leaves little headroom for a desktop workload; still no app benefit over public Horizon read-only access.',
    });
  }
  return Object.freeze({
    verdict: 'possible-but-unnecessary',
    requiredForApp: false,
    reason:
      'Hardware could carry a node, but Foresight gains nothing over public Horizon read-only access; running one stays a personal experiment, not an app dependency.',
  });
}

/** Repository decisions from the audit, as data for docs/tests. */
export const REPOSITORY_DECISIONS = Object.freeze([
  Object.freeze({ repo: 'PiCoreTeam/pi-node-docker', decision: 'defer-reference-only' }),
  Object.freeze({ repo: 'Ze0ro99/pi-node-docker', decision: 'reject-for-app-use' }),
  Object.freeze({ repo: 'PiNetwork/SmartContracts', decision: 'defer-behind-closed-flag' }),
  Object.freeze({ repo: 'Ze0ro99/SmartContracts', decision: 'reject-for-app-use' }),
]);
