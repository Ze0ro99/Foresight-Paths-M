import { createClient } from "npm:@supabase/supabase-js@2";

const HORIZON = "https://api.mainnet.minepi.com";
const LIMIT = 200;
const MAX_PAGES_PER_STREAM = 4;
const MAX_RESPONSE_BYTES = 2_000_000;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "apikey, content-type",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

function json(body: unknown, status = 200, extra: Record<string,string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, ...extra } });
}

function parseJsonObject(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}

function legacyRole(key: string): string | null {
  const parts = key.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
    return typeof payload.role === "string" ? payload.role : null;
  } catch { return null; }
}

function getServiceKey(): string {
  const secrets = parseJsonObject(Deno.env.get("SUPABASE_SECRET_KEYS"));
  const modern = secrets.default;
  if (typeof modern === "string" && modern.startsWith("sb_secret_") && modern.length > 20) return modern;
  const legacy = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "").trim();
  return legacy && legacyRole(legacy) === "service_role" ? legacy : "";
}

function getPublishableKeys(): Set<string> {
  const named = Object.values(parseJsonObject(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")))
    .filter((value): value is string => typeof value === "string" && value.length > 12);
  const legacy = Deno.env.get("SUPABASE_ANON_KEY") || "";
  return new Set([...named, legacy].filter(Boolean));
}

function validText(value: unknown, max = 240): string | null {
  return typeof value === "string" && value.length > 0 && value.length <= max ? value : null;
}

function isoTimestamp(value: unknown): string {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    throw new Error("HORIZON_RECORD_TIMESTAMP_INVALID");
  }
  return new Date(value).toISOString();
}

function positiveInteger(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error("HORIZON_LEDGER_SEQUENCE_INVALID");
  return n;
}

function integerString(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const s = String(value);
  if (!/^\d{1,19}$/.test(s)) return null;
  try {
    const n = BigInt(s);
    if (n > 9223372036854775807n) return null;
    return n.toString();
  } catch { return null; }
}

function decimalString(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const s = String(value);
  return /^\d{1,23}(?:\.\d{1,7})?$/.test(s) ? s : null;
}

function account(value: unknown): string | null {
  return typeof value === "string" && /^G[A-Z2-7]{55}$/.test(value) ? value : null;
}

function hash64(value: unknown): string | null {
  return typeof value === "string" && /^[0-9a-f]{64}$/i.test(value) ? value.toLowerCase() : null;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function pagingToken(value: unknown): string {
  const s = typeof value === "string" || typeof value === "number" ? String(value) : "";
  if (!/^\d{1,40}$/.test(s)) throw new Error("HORIZON_PAGING_TOKEN_INVALID");
  return s;
}

function maxToken(records: Record<string, unknown>[]): string | null {
  let best: bigint | null = null;
  for (const row of records) {
    const raw = row.paging_token;
    if (typeof raw !== "string" && typeof raw !== "number") continue;
    const s = String(raw);
    if (!/^\d{1,40}$/.test(s)) continue;
    const n = BigInt(s);
    if (best === null || n > best) best = n;
  }
  return best === null ? null : best.toString();
}

function collectionRecords(payload: unknown): Record<string, unknown>[] {
  if (!payload || typeof payload !== "object") throw new Error("HORIZON_COLLECTION_INVALID");
  const embedded = (payload as Record<string, unknown>)._embedded;
  if (!embedded || typeof embedded !== "object") throw new Error("HORIZON_COLLECTION_EMBEDDED_MISSING");
  const records = (embedded as Record<string, unknown>).records;
  if (!Array.isArray(records)) throw new Error("HORIZON_COLLECTION_RECORDS_MISSING");
  return records.filter((row): row is Record<string, unknown> =>
    !!row && typeof row === "object" && !Array.isArray(row));
}

async function horizon(path: string): Promise<unknown> {
  const url = new URL(path, HORIZON + "/");
  const response = await fetch(url, {
    headers: { Accept: "application/hal+json, application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error("PI_MAINNET_HORIZON_HTTP_" + response.status);
  const raw = await response.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_RESPONSE_BYTES) {
    throw new Error("PI_MAINNET_HORIZON_RESPONSE_TOO_LARGE");
  }
  try { return JSON.parse(raw); }
  catch { throw new Error("PI_MAINNET_HORIZON_INVALID_JSON"); }
}

function safeDetails(row: Record<string, unknown>): Record<string, unknown> {
  const allowed = [
    "starting_balance", "source_amount", "source_max", "dest_amount", "dest_min",
    "price", "price_r", "offer_id", "limit", "sold_amount", "bought_amount",
    "sold_asset_type", "sold_asset_code", "sold_asset_issuer",
    "bought_asset_type", "bought_asset_code", "bought_asset_issuer",
    "balance_id", "trustor", "trustee", "funder", "into", "claimants",
    "claimant", "sponsor", "signer", "home_domain", "set_flags", "clear_flags",
    "master_key_weight", "low_threshold", "med_threshold", "high_threshold",
    "min_time", "max_time", "min_ledger", "max_ledger", "data_name",
    "data_value", "asset_type", "asset_code", "asset_issuer",
  ];
  const output: Record<string, unknown> = {};
  for (const key of allowed) {
    const value = row[key];
    if (typeof value === "string" && value.length <= 256) output[key] = value;
    else if (typeof value === "number" && Number.isFinite(value)) output[key] = value;
    else if (typeof value === "boolean") output[key] = value;
    else if (Array.isArray(value)) output[key] = value.slice(0, 5).map((v) =>
      typeof v === "string" ? v.slice(0, 120) :
      v && typeof v === "object" ? "[object]" : v);
    else if (value && typeof value === "object" && key === "price_r") {
      const item = value as Record<string, unknown>;
      output[key] = { n: item.n, d: item.d };
    }
  }
  return output;
}

async function transactionRow(row: Record<string, unknown>) {
  const hash = hash64(row.hash);
  const token = pagingToken(row.paging_token);
  if (!hash) throw new Error("HORIZON_TRANSACTION_HASH_INVALID");
  const memo = validText(row.memo, 1024) ?? validText(row.memo_bytes, 1024);
  return {
    hash,
    paging_token: token,
    ledger_sequence: positiveInteger(row.ledger),
    created_at: isoTimestamp(row.created_at),
    source_account: account(row.source_account),
    fee_charged_stroops: integerString(row.fee_charged),
    operation_count: Math.max(0, Math.min(1000, Number(row.operation_count) || 0)),
    successful: row.successful !== false,
    memo_type: validText(row.memo_type, 32),
    memo_sha256: memo ? await sha256(memo) : null,
    indexed_at: new Date().toISOString(),
  };
}

function operationRow(row: Record<string, unknown>) {
  const token = pagingToken(row.paging_token);
  const id = validText(row.id, 80) ?? token;
  const type = validText(row.type, 80);
  if (!type) throw new Error("HORIZON_OPERATION_TYPE_MISSING");
  const txHash = hash64(row.transaction_hash);
  const amount = decimalString(row.amount);
  const ledgerSequence = Number(row.ledger);
  return {
    paging_token: token,
    operation_id: id,
    transaction_hash: txHash,
    ledger_sequence: Number.isSafeInteger(ledgerSequence) && ledgerSequence > 0 ? ledgerSequence : null,
    created_at: isoTimestamp(row.created_at),
    operation_type: type,
    operation_type_i: Number.isSafeInteger(Number(row.type_i)) ? Number(row.type_i) : null,
    transaction_successful: row.transaction_successful !== false,
    source_account: account(row.source_account),
    from_account: account(row.from),
    to_account: account(row.to),
    destination_account: account(row.destination),
    account: account(row.account),
    asset_type: validText(row.asset_type, 80),
    asset_code: validText(row.asset_code, 12),
    asset_issuer: account(row.asset_issuer),
    amount,
    details: safeDetails(row),
    indexed_at: new Date().toISOString(),
  };
}

async function upsertBatches(
  db: ReturnType<typeof createClient>,
  table: "pi_mainnet_transactions" | "pi_mainnet_operations" | "pi_mainnet_ledgers",
  rows: Record<string, unknown>[],
  conflict: string,
) {
  for (let i = 0; i < rows.length; i += 100) {
    const { error } = await db.from(table).upsert(rows.slice(i, i + 100), { onConflict: conflict });
    if (error) throw new Error("SUPABASE_" + table.toUpperCase() + "_UPSERT_FAILED");
  }
}

async function readStream(
  db: ReturnType<typeof createClient>,
  stream: "transactions" | "operations",
  initialCursor: string | null,
  bootstrapped: boolean,
  startingTotal: number,
) {
  let cursor = initialCursor;
  let recordsIndexed = 0;
  let pages = 0;
  let bootstrapDone = bootstrapped;
  let caughtUp = false;

  for (let page = 0; page < MAX_PAGES_PER_STREAM; page++) {
    const params = new URLSearchParams({
      order: bootstrapped ? "asc" : "desc",
      limit: String(LIMIT),
    });
    if (bootstrapped && cursor) params.set("cursor", cursor);
    const payload = await horizon("/" + stream + "?" + params.toString());
    const records = collectionRecords(payload);
    if (records.length === 0) {
      caughtUp = true;
      break;
    }

    if (stream === "transactions") {
      const rows = await Promise.all(records.map(transactionRow));
      await upsertBatches(db, "pi_mainnet_transactions", rows, "hash");
    } else {
      const rows = records.map(operationRow);
      await upsertBatches(db, "pi_mainnet_operations", rows, "paging_token");
    }

    const next = maxToken(records);
    if (!next) throw new Error("HORIZON_STREAM_CURSOR_MISSING");
    if (cursor && BigInt(next) <= BigInt(cursor)) {
      if (bootstrapped) throw new Error("HORIZON_STREAM_CURSOR_DID_NOT_ADVANCE");
    }
    cursor = next;
    recordsIndexed += records.length;
    pages += 1;
    bootstrapDone = true;

    const totalField = stream === "transactions" ? "total_transaction_records" : "total_operation_records";
    const { error: stateError } = await db.from("pi_mainnet_sync_state").update({
      [stream + "_cursor"]: cursor,
      [stream + "_bootstrap_done"]: true,
      [totalField]: startingTotal + recordsIndexed,
      updated_at: new Date().toISOString(),
    }).eq("id", 1);
    if (stateError) throw new Error("SUPABASE_CURSOR_SAVE_FAILED");

    // The first descending request establishes a recent baseline. Subsequent
    // runs read forward from the saved paging token, never replaying history.
    if (!bootstrapped || records.length < LIMIT) {
      caughtUp = true;
      break;
    }
    if (page === MAX_PAGES_PER_STREAM - 1) caughtUp = false;
  }

  return { cursor, recordsIndexed, pages, bootstrapDone, caughtUp };
}

async function readLedgers(db: ReturnType<typeof createClient>) {
  const payload = await horizon("/ledgers?order=desc&limit=20");
  const records = collectionRecords(payload);
  const rows = records.flatMap((row) => {
    const sequence = Number(row.sequence);
    const hash = hash64(row.hash);
    const closedAt = typeof row.closed_at === "string" && Number.isFinite(Date.parse(row.closed_at))
      ? new Date(row.closed_at).toISOString() : null;
    if (!Number.isSafeInteger(sequence) || sequence <= 0 || !hash || !closedAt) return [];
    const successfulCount = Math.max(0, Number(row.successful_transaction_count) || 0);
    const failedCount = Math.max(0, Number(row.failed_transaction_count) || 0);
    return [{
      sequence,
      hash,
      previous_hash: hash64(row.prev_hash),
      closed_at: closedAt,
      protocol_version: Number.isSafeInteger(Number(row.protocol_version)) ? Number(row.protocol_version) : null,
      transaction_count: successfulCount + failedCount,
      successful_transaction_count: successfulCount,
      failed_transaction_count: failedCount,
      operation_count: Number.isSafeInteger(Number(row.operation_count)) ? Number(row.operation_count) : null,
      base_fee_stroops: integerString(row.base_fee_in_stroops),
      indexed_at: new Date().toISOString(),
    }];
  });
  if (records.length && !rows.length) throw new Error("PI_MAINNET_LEDGER_RECORDS_INVALID");
  await upsertBatches(db, "pi_mainnet_ledgers", rows, "sequence");
  return { recordsIndexed: rows.length, latestSequence: rows.reduce((m, row) => Math.max(m, row.sequence), 0), protocolVersion: rows.reduce((m, row) => Math.max(m, Number(row.protocol_version) || 0), 0) || null };
}

async function saveAnalysis(db: ReturnType<typeof createClient>, latestLedger: number) {
  const { data: summary, error } = await db.rpc("pi_mainnet_compute_summary");
  if (error || !summary || typeof summary !== "object") throw new Error("PI_MAINNET_SUMMARY_FAILED");
  const minute = new Date(Math.floor(Date.now() / 60000) * 60000);
  const end = minute.toISOString();
  const start = new Date(minute.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const { error: snapshotError } = await db.from("pi_mainnet_analysis_snapshots").upsert({
    window_bucket: end,
    window_start: start,
    window_end: end,
    latest_ledger_sequence: latestLedger || (summary as Record<string, unknown>).latestIndexedLedgerSequence || null,
    summary,
  }, { onConflict: "window_bucket" });
  if (snapshotError) throw new Error("PI_MAINNET_SNAPSHOT_SAVE_FAILED");
  return summary as Record<string, unknown>;
}

async function createDraftProposals(db: ReturnType<typeof createClient>, summary: Record<string, unknown>) {
  const txCount = Number(summary.observedTransactionCountInIndexedSet24h || 0);
  const opCount = Number(summary.observedOperationCountInIndexedSet24h || 0);
  const paymentCount = Number(summary.paymentOperationCountInIndexedSet24h || 0);
  if (txCount < 25 || opCount < 25) return 0;

  const evidence = {
    network: "Pi Mainnet",
    source: HORIZON,
    windowHours: 24,
    observedTransactionCount24h: txCount,
    observedOperationCount24h: opCount,
    paymentOperationCount24h: paymentCount,
    sampledNativePiPaymentVolumeInIndexedSet24h: String(summary.sampledNativePiPaymentVolumeInIndexedSet24h ?? "0"),
    latestIndexedLedgerSequence: summary.latestIndexedLedgerSequence ?? null,
    indexCoverageStatus: summary.indexCoverageStatus ?? "recent_sample_not_full_24h_archive",
    coverageNote: summary.coverageNote ?? "Indexed sample only; not a full 24-hour network total.",
    observedAtUtc: new Date().toISOString(),
    caveats: [
      "Only public successful Horizon transaction and operation feeds are indexed.",
      "Account addresses are pseudonymous chain identifiers; this dataset does not reveal real-world identity or payment purpose.",
      "This initial index is a recent 200-record baseline followed by incremental paging, not a complete historical archive or a complete network-wide 24-hour total.",
    ],
  };
  const proposals = [
    {
      proposal_type: "agent",
      title: "Pi Mainnet Transaction & Flow Watcher",
      summary: "A read-only observer that monitors new Pi Mainnet ledgers, transaction activity, payment operations, fees, and account-to-account flow indicators.",
      rationale: "The live Horizon sample has crossed the minimum observation threshold. A dedicated read-only agent can continuously summarize public chain activity while separating chain evidence from application payment records and avoiding identity or intent assumptions.",
      risk_label: "low",
      confidence: 0.88,
      deployment_gate: "human_review_required",
      runtime_mode: "draft_only",
      testnet_enabled: false,
      mainnet_enabled: false,
      draft_spec: {
        blueprintVersion: "1.0",
        runtime: "read_only_observer",
        trigger: "new Pi Mainnet ledger or Horizon paging-token advance",
        capabilities: ["index_public_ledgers", "deduplicate_transactions", "classify_operations", "aggregate_native_pi_payment_flows", "produce_evidence_linked_alerts"],
        prohibitedActions: ["sign_transactions", "submit_transactions", "move_assets", "execute_contracts", "infer_real_world_identity"],
        outputs: ["ledger_snapshots", "transaction_flow_metrics", "reviewable_proposals"],
        operatorApprovalRequired: true,
      },
    },
    {
      proposal_type: "smart_contract",
      title: "Pi Merchant Escrow & Delivery Milestone Blueprint",
      summary: "A non-executable contract concept for future merchant escrow: buyer funding, seller acceptance, delivery milestones, dispute windows, and deterministic release/refund conditions.",
      rationale: "Observed public native-Pi payment operations make merchant settlement a candidate utility to design and review. A simple payment operation does not establish a merchant sale, escrow, or delivery, so this is a concept proposal only and must not be presented as an inference about any observed account.",
      risk_label: "high",
      confidence: 0.58,
      deployment_gate: "mainnet_rpc_unavailable",
      runtime_mode: "draft_only",
      testnet_enabled: false,
      mainnet_enabled: false,
      draft_spec: {
        blueprintVersion: "0.1-concept",
        executable: false,
        targetRuntime: "Soroban-compatible Rust only after Pi publishes and validates Mainnet RPC and the supported SDK/XDR toolchain",
        contractType: "merchant_escrow",
        state: ["escrow_id", "buyer", "seller", "amount", "asset", "funded", "delivery_commitment_hash", "expires_at", "status", "dispute_hash"],
        proposedFunctions: ["create_escrow", "fund_escrow", "commit_delivery", "confirm_delivery", "open_dispute", "resolve_dispute", "refund_expired"],
        invariants: ["Only buyer can create an escrow", "Funds must be proven before release", "Seller cannot unilaterally release funds", "Buyer or authorized arbiter may open a dispute", "The funded amount and asset cannot be changed", "Release and refund are mutually exclusive terminal states"],
        externalDependencies: ["verified Pi payment-to-contract funding path", "official Pi Mainnet RPC", "audited contract runtime", "independent security review"],
        deploymentGate: "mainnet_rpc_unavailable",
        reviewRequired: true,
      },
    },
  ];

  for (const proposal of proposals) {
    const fingerprint = await sha256("foresight-pi-mainnet-proposal:v1:" + proposal.proposal_type);
    const { error } = await db.from("pi_mainnet_proposals").upsert({
      ...proposal,
      evidence,
      evidence_fingerprint: fingerprint,
      status: "review_required",
      updated_at: new Date().toISOString(),
    }, { onConflict: "evidence_fingerprint" });
    if (error) throw new Error("PI_MAINNET_PROPOSAL_SAVE_FAILED");
  }
  return proposals.length;
}

async function updateSource(db: ReturnType<typeof createClient>, patch: Record<string, unknown>) {
  const { error } = await db.from("source_registry")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("source_key", "pi-mainnet-horizon");
  if (error) throw new Error("PI_MAINNET_SOURCE_REGISTRY_UPDATE_FAILED");
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "POST") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
  if (Number(request.headers.get("content-length") || "0") > 1024) {
    return json({ ok: false, error: "REQUEST_TOO_LARGE" }, 413);
  }

  const publicKey = request.headers.get("apikey") || "";
  if (!getPublishableKeys().has(publicKey)) return json({ ok: false, error: "UNAUTHORIZED" }, 401);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = getServiceKey();
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !key) {
    return json({ ok: false, error: "INDEXER_NOT_CONFIGURED" }, 503);
  }

  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { "X-Client-Info": "foresight-pi-mainnet-indexer/1.0" } },
  });

  try {
    const { data: claimed, error: claimError } = await db.rpc("claim_pi_mainnet_indexer_slot", {
      p_min_interval_seconds: 45,
    });
    if (claimError) throw new Error("INDEXER_SLOT_CLAIM_FAILED");
    if (claimed !== true) return json({ ok: true, skipped: true, reason: "RUN_ALREADY_CLAIMED", retryAfterSeconds: 45 }, 202);

    const { data: state, error: stateError } = await db.from("pi_mainnet_sync_state")
      .select("*").eq("id", 1).single();
    if (stateError || !state) throw new Error("INDEXER_STATE_UNAVAILABLE");

    const [ledgerResult, txResult, opResult] = await Promise.all([
      readLedgers(db),
      readStream(db, "transactions", state.transactions_cursor, state.transactions_bootstrap_done, Number(state.total_transaction_records || 0)),
      readStream(db, "operations", state.operations_cursor, state.operations_bootstrap_done, Number(state.total_operation_records || 0)),
    ]);
    const summary = await saveAnalysis(db, ledgerResult.latestSequence);
    const proposalsCreated = await createDraftProposals(db, summary);

    const { error: updateError } = await db.from("pi_mainnet_sync_state").update({
      last_success_at: new Date().toISOString(),
      last_error_at: null,
      last_error_code: null,
      last_transaction_records: txResult.recordsIndexed,
      last_operation_records: opResult.recordsIndexed,
      last_ledger_records: ledgerResult.recordsIndexed,
      updated_at: new Date().toISOString(),
    }).eq("id", 1);
    if (updateError) throw new Error("INDEXER_STATE_UPDATE_FAILED");

    await updateSource(db, {
      last_checked_at: new Date().toISOString(),
      last_success_at: new Date().toISOString(),
      last_error_at: null,
      last_error_code: null,
      metadata: {
        network: "Pi Network",
        mode: "read_only",
        indexedThroughLedger: ledgerResult.latestSequence,
        lastTransactionBatch: txResult.recordsIndexed,
        lastOperationBatch: opResult.recordsIndexed,
        latestSummary: summary,
        transactionBootstrapComplete: txResult.bootstrapDone,
        operationBootstrapComplete: opResult.bootstrapDone,
      },
    });

    return json({
      ok: true,
      network: "Pi Mainnet",
      source: HORIZON,
      latestLedgerSequence: ledgerResult.latestSequence,
      protocolVersion: ledgerResult.protocolVersion,
      indexed: {
        ledgers: ledgerResult.recordsIndexed,
        transactions: txResult.recordsIndexed,
        operations: opResult.recordsIndexed,
        transactionPages: txResult.pages,
        operationPages: opResult.pages,
        transactionCaughtUp: txResult.caughtUp,
        operationCaughtUp: opResult.caughtUp,
      },
      analysis: summary,
      draftProposalsUpserted: proposalsCreated,
      execution: "read_only",
      contractDeployment: "disabled",
      paymentsAndTransfers: "not_touched",
      historyCoverage: "recent_baseline_then_incremental_partial_not_archive",
    });
  } catch (error) {
    const code = error instanceof Error ? error.message.slice(0, 100) : "PI_MAINNET_INDEXER_FAILED";
    const at = new Date().toISOString();
    try {
      await db.from("pi_mainnet_sync_state").update({
        last_error_at: at,
        last_error_code: code,
        updated_at: at,
      }).eq("id", 1);
    } catch { /* Preserve the original failure response. */ }
    try {
      await db.from("source_registry").update({
        last_checked_at: at,
        last_error_at: at,
        last_error_code: code,
        updated_at: at,
      }).eq("source_key", "pi-mainnet-horizon");
    } catch { /* Preserve the original failure response. */ }
    return json({ ok: false, network: "Pi Mainnet", error: code }, 502);
  }
});
