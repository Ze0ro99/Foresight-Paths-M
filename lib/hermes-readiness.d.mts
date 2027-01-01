export declare const HERMES_HEARTBEAT_INTERVAL_SECONDS: number;
export declare const HERMES_LIVENESS_WINDOW_SECONDS: number;
export declare const HERMES_PAIRING_CODE_TTL_MINUTES: number;
export declare const HERMES_MAX_ACTIVE_DEVICES: number;
export declare const HERMES_MAX_CLOCK_SKEW_SECONDS: number;

export type HermesReadinessState =
  | 'signed_out'
  | 'checking'
  | 'unavailable'
  | 'unpaired'
  | 'waiting_heartbeat'
  | 'live'
  | 'stale';

export interface HermesReadiness {
  state: HermesReadinessState;
  paired: boolean;
  live: boolean;
  nextAction: string;
  activeDeviceCount: number;
  maxActiveDevices: number;
  heartbeatIntervalSeconds: number;
  livenessWindowSeconds: number;
  lastSeenAt: string | null;
  heartbeatAgeSeconds: number | null;
  remoteExecution: false;
}

export declare const AGENT_CAPABILITIES: {
  mcpReadOnly: { state: string; toolCount: number; pairingRequired: boolean; remoteExecution: false };
  inAppAgent: { state: string; mode: string; remoteExecution: false };
  hermesPackage: {
    state: string;
    image: string;
    installBlockedPendingSecurityReview: boolean;
    memoryMiB: number;
    cpus: number;
    loopbackPort: number;
    remoteExecution: false;
  };
  computeWorkerPackage: {
    state: string;
    memoryMiB: number;
    cpus: number;
    loopbackPort: number;
    remoteExecution: false;
  };
  atlantis: {
    state: string;
    surface: string;
    evidence: string;
    remoteGateway: string;
    tunnelUrlRequired: boolean;
    remoteExecution: false;
  };
};

export declare const HERMES_PAIRING_STEP_IDS: readonly string[];

export declare function deriveHermesReadiness(input?: {
  signedIn?: boolean;
  checking?: boolean;
  statusKnown?: boolean;
  devices?: Array<{ status?: string; last_seen_at?: string | null }> | null;
  now?: number;
}): HermesReadiness;
