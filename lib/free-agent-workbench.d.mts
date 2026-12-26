export interface FreeAgentProfile {
  id: string;
  templateKey: string;
  name: string;
  mission: string;
  createdAt: string;
}

export interface FreeAgentTemplate {
  template_key: string;
  name: string;
  description: string;
  category: string;
  capability_level: "prototype";
  requires_external_credentials: false;
  mainnet_enabled: true;
  safety_notes: string;
}

export interface FreeAgentSimulationFinding {
  title?: string;
  detail?: string;
  sourceUrl?: string | null;
  evidenceClass?: string;
  observedAt?: string | null;
}

export interface FreeAgentSimulationResult {
  run: {
    id: string;
    run_status: string;
    execution_mode: "local_read_only_simulation";
    created_at: string;
  };
  result: {
    status?: string;
    summary?: string;
    findings?: FreeAgentSimulationFinding[];
    recommendations?: string[];
    limits?: string[];
    coverage?: {
      recordsReviewed?: number;
      missingSources?: string[];
      connectedExpectedSources?: string[];
    };
    datasetCounts?: Record<string, number>;
    riskScore?: number | null;
    forecast?: unknown;
    missionNote?: string;
    datasetStatus?: Record<string, { status: string; count: number | null }>;
    storageMode?: "browser_local_only";
    externalActionsExecuted: 0;
    transactionsSubmitted: 0;
    entitlementsGranted: 0;
  };
}

export interface LocalProfileStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const FREE_AGENT_STORAGE_KEY: string;
export const FREE_AGENT_BACKUP_SCHEMA: string;
export const FREE_AGENT_BACKUP_VERSION: number;
export const MAX_FREE_AGENT_PROFILES: number;
export const FREE_AGENT_TEMPLATES: readonly FreeAgentTemplate[];

export function subscribeLocalFreeAgents(onChange: () => void): () => void;
export function getLocalFreeAgentsSnapshot(): FreeAgentProfile[];
export function getServerFreeAgentsSnapshot(): FreeAgentProfile[];
export function readLocalFreeAgents(storage?: LocalProfileStorage): FreeAgentProfile[];
export function writeLocalFreeAgents(
  profiles: FreeAgentProfile[],
  storage?: LocalProfileStorage,
): FreeAgentProfile[];
export function exportLocalFreeAgentBackup(profiles: FreeAgentProfile[], exportedAt?: string): string;
export function parseLocalFreeAgentBackup(serialized: string): FreeAgentProfile[];

export function createLocalFreeAgent(input: {
  templateKey: string;
  name: string;
  mission: string;
  now?: string;
  id?: string;
}): FreeAgentProfile;
export function runLocalFreeAgentSimulation(
  agent: FreeAgentProfile,
  locale?: string,
  fetchImpl?: typeof fetch,
  observedAt?: string,
): Promise<FreeAgentSimulationResult>;
export function isApprovedFreeAgentTemplate(templateKey: string): boolean;
