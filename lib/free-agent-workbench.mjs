import { buildAgentRunSummary } from "../supabase/functions/agent-workbench/workbench.mjs";

export const FREE_AGENT_STORAGE_KEY = "foresight-paths.free-workbench.v1";
export const FREE_AGENT_BACKUP_SCHEMA = "foresight-paths-free-agent-backup";
export const FREE_AGENT_BACKUP_VERSION = 1;
export const MAX_FREE_AGENT_PROFILES = 20;

const EMPTY_FREE_AGENT_SNAPSHOT = Object.freeze([]);
let cachedBrowserSnapshot = null;

export function subscribeLocalFreeAgents(onChange) {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event) => {
    if (event.key === FREE_AGENT_STORAGE_KEY || event.key === null) {
      cachedBrowserSnapshot = null;
      onChange();
    }
  };
  const onLocalUpdate = () => {
    cachedBrowserSnapshot = null;
    onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("foresight:free-agents-updated", onLocalUpdate);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("foresight:free-agents-updated", onLocalUpdate);
  };
}

export function getLocalFreeAgentsSnapshot() {
  if (cachedBrowserSnapshot === null) cachedBrowserSnapshot = readLocalFreeAgents();
  return cachedBrowserSnapshot;
}

export function getServerFreeAgentsSnapshot() {
  return EMPTY_FREE_AGENT_SNAPSHOT;
}
const MAX_STORAGE_BYTES = 96 * 1024;
// The public Worker deliberately caps every read at eight records.
const DATASETS = Object.freeze([
  { key: "news", limit: 8 },
  { key: "hazards", limit: 8 },
  { key: "kev", limit: 8 },
  { key: "sources", limit: 8 },
]);

export const FREE_AGENT_TEMPLATES = Object.freeze([
  {
    template_key: "cyber-threat-watch",
    name: "Cyber Threat Watch",
    description: "Reviews public CISA KEV entries and available cyber-news records. It does not scan devices or prove that an asset is affected.",
    category: "cybersecurity",
    capability_level: "prototype",
    requires_external_credentials: false,
    mainnet_enabled: true,
    safety_notes: "Public data only; no scanning, credentials, device access, or response actions.",
  },
  {
    template_key: "global-disaster-watch",
    name: "Global Disaster Watch",
    description: "Summarizes public hazard records and source-attributed event locations.",
    category: "global_intelligence",
    capability_level: "prototype",
    requires_external_credentials: false,
    mainnet_enabled: true,
    safety_notes: "Public feeds only; not an official emergency alert or evacuation instruction.",
  },
  {
    template_key: "news-source-verifier",
    name: "News Source Review",
    description: "Lists indexed reports, publisher links, dates and evidence limitations. It does not decide whether a claim is true.",
    category: "research",
    capability_level: "prototype",
    requires_external_credentials: false,
    mainnet_enabled: true,
    safety_notes: "Discovery and attribution only; no independent fact verdict.",
  },
  {
    template_key: "public-health-watch",
    name: "Public Health Watch",
    description: "Reviews WHO Disease Outbreak News records when that source is present in the public cache.",
    category: "research",
    capability_level: "prototype",
    requires_external_credentials: false,
    mainnet_enabled: true,
    safety_notes: "Not for diagnosis, treatment or personal health decisions.",
  },
  {
    template_key: "space-anomaly-observer",
    name: "Space Observation Review",
    description: "Summarizes available NASA/JPL atmospheric fireball observations without extraordinary claims.",
    category: "research",
    capability_level: "prototype",
    requires_external_credentials: false,
    mainnet_enabled: true,
    safety_notes: "Catalog observations only; no UAP or extraterrestrial-origin determination.",
  },
  {
    template_key: "financial-distress-watch",
    name: "Financial Distress Signals",
    description: "Groups available public economy and energy reporting for research. It does not score credit risk or predict insolvency.",
    category: "market_research",
    capability_level: "prototype",
    requires_external_credentials: false,
    mainnet_enabled: true,
    safety_notes: "Public media signals only; no financial forecast or investment signal.",
  },
  {
    template_key: "global-news-trend-watch",
    name: "Global News Trends",
    description: "Groups the cached public-news sample by category and source.",
    category: "global_intelligence",
    capability_level: "prototype",
    requires_external_credentials: false,
    mainnet_enabled: true,
    safety_notes: "Counts describe this indexed sample, not real-world event prevalence.",
  },
  {
    template_key: "source-freshness-auditor",
    name: "Source Freshness Auditor",
    description: "Reports source-registry timestamps and unknown or aging metadata.",
    category: "research",
    capability_level: "prototype",
    requires_external_credentials: false,
    mainnet_enabled: true,
    safety_notes: "Audits stored metadata; it does not independently probe provider uptime.",
  },
]);

const TEMPLATE_BY_KEY = new Map(FREE_AGENT_TEMPLATES.map((item) => [item.template_key, item]));

function normalizeIsoTimestamp(value) {
  if (typeof value !== "string") return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function cleanText(value, maxLength, minimum = 0) {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return normalized.length >= minimum && normalized.length <= maxLength ? normalized : null;
}

function getStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function normalizeProfile(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const templateKey = cleanText(value.templateKey ?? value.template_key, 80, 1);
  const template = templateKey ? TEMPLATE_BY_KEY.get(templateKey) : null;
  const id = cleanText(value.id, 100, 1);
  const name = cleanText(value.name, 80, 2);
  const mission = cleanText(value.mission, 1200, 5);
  const createdAt = cleanText(value.createdAt ?? value.created_at, 40, 1);
  if (!templateKey || !template || !id || !name || !mission || !createdAt || !Number.isFinite(Date.parse(createdAt))) return null;
  return {
    id,
    templateKey,
    name,
    mission,
    createdAt: new Date(createdAt).toISOString(),
  };
}

export function readLocalFreeAgents(storage) {
  const target = getStorage(storage);
  if (!target) return [];
  try {
    const raw = target.getItem(FREE_AGENT_STORAGE_KEY);
    if (!raw || raw.length > MAX_STORAGE_BYTES) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const normalizedProfiles = [];
    for (const value of parsed) {
      const profile = normalizeProfile(value);
      if (!profile || seen.has(profile.id)) continue;
      seen.add(profile.id);
      normalizedProfiles.push(profile);
      if (normalizedProfiles.length >= MAX_FREE_AGENT_PROFILES) break;
    }
    return normalizedProfiles;
  } catch {
    return [];
  }
}

export function writeLocalFreeAgents(profiles, storage) {
  const target = getStorage(storage);
  if (!target) throw new Error("This browser does not provide local storage.");
  if (!Array.isArray(profiles) || profiles.length > MAX_FREE_AGENT_PROFILES) {
    throw new Error("A maximum of 20 local agent profiles is supported.");
  }
  const normalized = profiles.map(normalizeProfile);
  if (normalized.some((profile) => !profile)) throw new Error("One or more local agent profiles are invalid.");
  const unique = new Set(normalized.map((profile) => profile.id));
  if (unique.size !== normalized.length) throw new Error("Local agent profile IDs must be unique.");
  const serialized = JSON.stringify(normalized);
  if (new TextEncoder().encode(serialized).byteLength > MAX_STORAGE_BYTES) {
    throw new Error("The local agent workspace reached its storage limit.");
  }
  try {
    target.setItem(FREE_AGENT_STORAGE_KEY, serialized);
  } catch {
    throw new Error("The browser could not save this profile. Check available device storage.");
  }
  try {
    if (typeof globalThis.localStorage !== "undefined" && target === globalThis.localStorage) {
      cachedBrowserSnapshot = normalized;
      if (typeof globalThis.dispatchEvent === "function" && typeof globalThis.Event === "function") {
        globalThis.dispatchEvent(new Event("foresight:free-agents-updated"));
      }
    }
  } catch {
    // The saved data remains available; subscribers can re-read on the next event.
  }
  return normalized;
}

export function exportLocalFreeAgentBackup(profiles, exportedAt = new Date().toISOString()) {
  if (!Array.isArray(profiles) || profiles.length > MAX_FREE_AGENT_PROFILES) {
    throw new Error("A backup can contain at most 20 local agent profiles.");
  }
  const normalized = profiles.map(normalizeProfile);
  if (normalized.some((profile) => !profile)) throw new Error("The local workspace contains an invalid profile.");
  const unique = new Set(normalized.map((profile) => profile.id));
  if (unique.size !== normalized.length) throw new Error("Local agent profile IDs must be unique.");
  const timestamp = normalizeIsoTimestamp(exportedAt);
  if (!timestamp) throw new Error("The backup timestamp is invalid.");
  const backup = {
    schema: FREE_AGENT_BACKUP_SCHEMA,
    version: FREE_AGENT_BACKUP_VERSION,
    exported_at: timestamp,
    profiles: normalized,
  };
  const serialized = JSON.stringify(backup, null, 2);
  if (new TextEncoder().encode(serialized).byteLength > MAX_STORAGE_BYTES) {
    throw new Error("The backup is larger than the supported 96 KiB limit.");
  }
  return serialized;
}

export function parseLocalFreeAgentBackup(serialized) {
  if (typeof serialized !== "string" || new TextEncoder().encode(serialized).byteLength > MAX_STORAGE_BYTES) {
    throw new Error("The backup is invalid or larger than the supported 96 KiB limit.");
  }
  let backup;
  try {
    backup = JSON.parse(serialized);
  } catch {
    throw new Error("The selected file is not valid JSON.");
  }
  if (!backup || typeof backup !== "object" || Array.isArray(backup) ||
      backup.schema !== FREE_AGENT_BACKUP_SCHEMA ||
      backup.version !== FREE_AGENT_BACKUP_VERSION ||
      !normalizeIsoTimestamp(backup.exported_at) ||
      !Array.isArray(backup.profiles) ||
      backup.profiles.length > MAX_FREE_AGENT_PROFILES) {
    throw new Error("The selected file is not a supported Foresight local-agent backup.");
  }
  const profiles = backup.profiles.map(normalizeProfile);
  if (profiles.some((profile) => !profile)) {
    throw new Error("The backup contains an invalid or unsupported profile; nothing was imported.");
  }
  const ids = profiles.map((profile) => profile.id);
  if (new Set(ids).size !== ids.length) {
    throw new Error("The backup contains duplicate profile IDs; nothing was imported.");
  }
  return profiles;
}

export function createLocalFreeAgent({ templateKey, name, mission, now = new Date().toISOString(), id } = {}) {
  if (!TEMPLATE_BY_KEY.has(templateKey)) throw new Error("This template is not approved for the free local workbench.");
  const profile = normalizeProfile({
    id: id || makeLocalId(),
    templateKey,
    name,
    mission,
    createdAt: now,
  });
  if (!profile) throw new Error("Enter an agent name (2–80 characters) and mission (5–1,200 characters).");
  return profile;
}

function makeLocalId() {
  try {
    if (typeof globalThis.crypto?.randomUUID === "function") return "free-" + globalThis.crypto.randomUUID();
  } catch {
    // Fall through to a non-secret local identifier.
  }
  return "free-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
}

function parseObject(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value !== "string" || value.length > 32 * 1024) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function parseArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string" || value.length > 8 * 1024) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function readPublicDataset(fetchImpl, dataset, limit) {
  const query = new URLSearchParams({ dataset, limit: String(limit) });
  const response = await fetchImpl("/api/public-data?" + query.toString(), {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!response?.ok) throw new Error(dataset + " public dataset is unavailable.");
  const payload = await response.json();
  if (
    !payload ||
    typeof payload !== "object" ||
    !["ok", "empty"].includes(payload.status) ||
    payload.dataset !== dataset ||
    !Array.isArray(payload.data) ||
    !Number.isInteger(payload.count) ||
    payload.count !== payload.data.length ||
    payload.data.length > limit
  ) {
    throw new Error(dataset + " public dataset returned an invalid response.");
  }
  return { data: payload.data, status: payload.status, count: payload.count };
}

function toSummaryDataset(reads) {
  const sources = (reads.sources?.data ?? []).map((row) => ({
    source_key: row.source_key,
    display_name: row.display_name,
    source_type: row.source_type,
    enabled: row.enabled === true || row.enabled === 1 || row.enabled === "1",
    last_success_at: row.last_success_at ?? null,
    coverage_note: row.coverage_note ?? "",
  }));
  const news = (reads.news?.data ?? []).map((row) => ({
    ...row,
    // The public-read contract omits free-form metadata_json. Preserve the
    // source identity exposed as a first-class public field for safe filters.
    metadata: {
      ...parseObject(row.metadata_json ?? row.metadata),
      source_key: typeof row.source_key === "string" ? row.source_key : "",
    },
  }));
  const hazards = (reads.hazards?.data ?? []).map((row) => ({
    ...row,
    severity: row.severity_label ?? row.severity ?? null,
    properties: parseObject(row.properties_json ?? row.properties),
  }));
  const kev = (reads.kev?.data ?? []).map((row) => ({
    ...row,
    cwes: parseArray(row.cwes_json ?? row.cwes),
  }));
  return {
    sources,
    news,
    hazards,
    cisaKev: {
      status: reads.kev ? "ok" : "unavailable",
      vulnerabilities: kev,
    },
  };
}

export async function runLocalFreeAgentSimulation(agent, locale = "en", fetchImpl = globalThis.fetch, observedAt = new Date().toISOString()) {
  const profile = normalizeProfile(agent);
  if (!profile) throw new Error("Select a valid local agent profile first.");
  if (typeof fetchImpl !== "function") throw new Error("Public data access is not available in this browser.");

  const settled = await Promise.allSettled(
    DATASETS.map(async ({ key, limit }) => [key, await readPublicDataset(fetchImpl, key, limit)]),
  );
  const reads = {};
  const datasetStatus = {};
  for (let index = 0; index < settled.length; index += 1) {
    const entry = settled[index];
    const datasetKey = DATASETS[index].key;
    if (entry.status === "fulfilled") {
      reads[entry.value[0]] = entry.value[1];
      datasetStatus[datasetKey] = { status: entry.value[1].status, count: entry.value[1].count };
    } else {
      datasetStatus[datasetKey] = { status: "unavailable", count: null };
    }
  }
  if (Object.keys(reads).length === 0) {
    throw new Error("The public Mainnet data cache is temporarily unreachable. No agent was run and no data was changed.");
  }

  const summaryDataset = toSummaryDataset(reads);
  const result = buildAgentRunSummary(profile.templateKey, summaryDataset, { locale, observedAt });
  const counts = Object.fromEntries(
    Object.entries(datasetStatus).map(([key, value]) => [key, value.count ?? 0]),
  );
  return {
    run: {
      id: "local-run-" + makeLocalId(),
      run_status: result.status,
      execution_mode: "local_read_only_simulation",
      created_at: observedAt,
    },
    result: {
      ...result,
      missionNote: "The saved mission is profile metadata. The run uses only the reviewed deterministic template; it does not execute mission text or call a hosted model.",
      datasetStatus,
      datasetCounts: counts,
      storageMode: "browser_local_only",
    },
  };
}

export function isApprovedFreeAgentTemplate(templateKey) {
  return TEMPLATE_BY_KEY.has(templateKey);
}
