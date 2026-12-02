export const FORESIGHT_MCP_PROTOCOL_VERSION = '2025-11-25';
export const FORESIGHT_MCP_SUPPORTED_PROTOCOL_VERSIONS = Object.freeze(['2025-06-18', '2025-11-25']);

export const FORESIGHT_MCP_SERVER_INFO = Object.freeze({
  name: 'foresight-paths-mainnet',
  version: '1.0.0',
});

const NEWS_CATEGORIES = Object.freeze([
  'conflict',
  'cyber',
  'economy',
  'other',
  'politics',
  'science',
]);

const EVIDENCE_CLASSES = Object.freeze([
  'documented',
  'plausible',
  'disputed',
  'speculative',
  'symbolic',
]);

const COMMON_LIMIT = {
  type: 'integer',
  minimum: 1,
  maximum: 30,
  description: 'Maximum number of public records to return (1–30).',
};

export const FORESIGHT_MCP_TOOLS = Object.freeze([
  {
    name: 'get_global_news',
    description: 'Read recent public global-news records with source and evidence metadata. This is observational data, not a verified incident report or operational recommendation.',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', enum: NEWS_CATEGORIES },
        limit: COMMON_LIMIT,
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'get_active_hazards',
    description: 'Read recent active public hazard records and their map coordinates from the Mainnet public data catalogue.',
    inputSchema: {
      type: 'object',
      properties: { limit: COMMON_LIMIT },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'get_risk_assessments',
    description: 'Read recent public risk-assessment summaries, confidence, and evidence classifications. Scores may be provisional or simulated and must not be treated as calibrated probabilities.',
    inputSchema: {
      type: 'object',
      properties: {
        evidenceClass: { type: 'string', enum: EVIDENCE_CLASSES },
        limit: COMMON_LIMIT,
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'get_source_status',
    description: 'Read the public registry of enabled data sources and their last reported refresh status.',
    inputSchema: {
      type: 'object',
      properties: { limit: COMMON_LIMIT },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'get_read_only_agent_templates',
    description: 'Read approved Mainnet read-only agent templates and their declared safety notes. This does not create or execute an agent.',
    inputSchema: {
      type: 'object',
      properties: { limit: COMMON_LIMIT },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
]);

const ARGUMENT_RULES = Object.freeze({
  get_global_news: { defaultLimit: 12, maxLimit: 30, optionalEnum: { category: NEWS_CATEGORIES } },
  get_active_hazards: { defaultLimit: 20, maxLimit: 30 },
  get_risk_assessments: { defaultLimit: 12, maxLimit: 20, optionalEnum: { evidenceClass: EVIDENCE_CLASSES } },
  get_source_status: { defaultLimit: 20, maxLimit: 30 },
  get_read_only_agent_templates: { defaultLimit: 20, maxLimit: 30 },
});

export function normalizeForesightMcpArguments(toolName, input) {
  const rule = ARGUMENT_RULES[toolName];
  if (!rule) return { ok: false, error: 'Unknown read-only tool.' };
  const args = input === undefined ? {} : input;
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return { ok: false, error: 'Tool arguments must be a JSON object.' };
  }

  const allowedKeys = new Set(['limit', ...Object.keys(rule.optionalEnum || {})]);
  if (Object.keys(args).some((key) => !allowedKeys.has(key))) {
    return { ok: false, error: 'Unsupported tool argument.' };
  }

  let limit = rule.defaultLimit;
  if (args.limit !== undefined) {
    if (!Number.isInteger(args.limit) || args.limit < 1) {
      return { ok: false, error: 'Limit must be a positive integer.' };
    }
    limit = Math.min(args.limit, rule.maxLimit);
  }

  const normalized = { limit };
  for (const [key, allowedValues] of Object.entries(rule.optionalEnum || {})) {
    if (args[key] === undefined) continue;
    if (typeof args[key] !== 'string' || !allowedValues.includes(args[key])) {
      return { ok: false, error: 'Unsupported filter value.' };
    }
    normalized[key] = args[key];
  }

  return { ok: true, value: normalized };
}

export function isValidJsonRpcId(value) {
  return value === undefined || value === null ||
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value));
}

export function createMcpJsonRpcError(id, code, message) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: { code, message },
  };
}
