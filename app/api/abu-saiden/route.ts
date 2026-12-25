import { GoogleGenAI } from '@google/genai';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { NextRequest, NextResponse } from 'next/server';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';
import { buildGuideReply } from '@/lib/guide-assistant.mjs';
import { reserveAbuSaidenAiBudget } from '@/lib/abu-saiden-ai-budget.mjs';
import {
  ABU_SAIDEN_SYSTEM_INSTRUCTION,
  buildAbuSaidenPrompt,
  buildAbuSaidenLocal4DSnapshotAnswer,
  normalizeAbuSaidenQuestion,
  sanitizeAbuSaiden4DSnapshot,
} from '@/lib/abu-saiden-assistant.mjs';
import { generateGeminiContentWithFallback } from '@/lib/gemini-config.mjs';
import {
  consumeAbuSaidenSharedRateLimit,
  resolveAbuSaidenLimiterNamespace,
  resolveAbuSaidenNetwork,
} from '@/lib/abu-saiden-shared-limiter.mjs';
import { exchangePiAccessToken } from '@/lib/pi-appstudio-auth.mjs';
import { PI_APP_SESSION_COOKIE, openPiAppStudioSession } from '@/lib/pi-appstudio-session.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 30;

const MAX_BODY_BYTES = 4096;
const PROVIDER_TIMEOUT_MS = 9000;
const HEADERS = { 'Cache-Control': 'no-store, private', Vary: 'Cookie' };

type WorkersAiBinding = {
  run(model: string, input: {
    messages: Array<{ role: 'system' | 'user'; content: string }>;
    max_tokens: number;
    temperature: number;
    stream: false;
    chat_template_kwargs: { enable_thinking: false };
  }): Promise<unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function extractWorkersAiAnswer(value: unknown): string {
  if (!isRecord(value)) return '';
  const choices = Array.isArray(value.choices) ? value.choices : [];
  const first = isRecord(choices[0]) ? choices[0] : {};
  const message = isRecord(first.message) ? first.message : {};
  const content = message.content;
  if (typeof content === 'string') return content.trim().slice(0, 8000);
  if (Array.isArray(content)) {
    return content
      .filter(isRecord)
      .map((part) => typeof part.text === 'string' ? part.text : '')
      .join('')
      .trim()
      .slice(0, 8000);
  }
  return typeof value.response === 'string' ? value.response.trim().slice(0, 8000) : '';
}

const WORKERS_AI_MODEL = '@cf/zai-org/glm-4.7-flash';

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: HEADERS });
}

function getRuntimeSetting(
  env: Record<string, unknown>,
  name: string,
  cloudflareContextAvailable: boolean,
) {
  if (cloudflareContextAvailable) {
    const value = env[name];
    return typeof value === 'string' ? value : '';
  }
  return process.env[name] || '';
}

async function readPublicRows(base: string, key: string, path: string) {
  const response = await fetch(base + '/rest/v1/' + path, {
    method: 'GET',
    headers: { apikey: key, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(1800),
  });
  if (!response.ok) throw new Error('FOUR_D_READ_FAILED');
  const raw = await response.text();
  if (new TextEncoder().encode(raw).byteLength > 12_000) throw new Error('FOUR_D_RESPONSE_TOO_LARGE');
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error('FOUR_D_INVALID_RESPONSE');
  return rows as Array<Record<string, unknown>>;
}

async function loadFourDSnapshot(
  network: 'Pi Mainnet' | 'Pi Testnet',
  runtimeEnv: Record<string, unknown>,
) {
  const base = getRuntimeSetting(runtimeEnv, 'NEXT_PUBLIC_SUPABASE_URL', true).trim();
  const key = getRuntimeSetting(runtimeEnv, 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', true).trim();
  const expectedHost = network === 'Pi Mainnet'
    ? 'zbnhrfndkonltgvwsiev.supabase.co'
    : 'mlrbbnjoczpfmbgewgrm.supabase.co';

  let parsedBase: URL;
  try {
    parsedBase = new URL(base);
  } catch {
    return sanitizeAbuSaiden4DSnapshot({ status: 'unavailable', network });
  }
  if (
    parsedBase.protocol !== 'https:' ||
    parsedBase.hostname !== expectedHost ||
    parsedBase.username ||
    parsedBase.password ||
    parsedBase.port ||
    parsedBase.pathname !== '/' ||
    parsedBase.search ||
    parsedBase.hash ||
    key.length < 20
  ) {
    return sanitizeAbuSaiden4DSnapshot({ status: 'unavailable', network });
  }

  const [ledgerResult, indexerResult, sourceResult] = await Promise.allSettled([
    readPublicRows(
      base,
      key,
      'pi_chain_ledgers?select=sequence,protocol_version,closed_at,successful_transaction_count,failed_transaction_count&order=sequence.desc&limit=1',
    ),
    readPublicRows(
      base,
      key,
      'pi_chain_indexer_status?select=resource,sync_status,last_synced_at,last_record_count,initial_window_seeded&order=resource.asc&limit=5',
    ),
    readPublicRows(base, key, 'source_registry?select=source_key&enabled=eq.true&limit=30'),
  ]);
  const ledgerRows = ledgerResult.status === 'fulfilled' ? ledgerResult.value : [];
  const indexerRows = indexerResult.status === 'fulfilled' ? indexerResult.value : [];
  const sourceRows = sourceResult.status === 'fulfilled' ? sourceResult.value : [];
  const first = ledgerRows[0] || {};
  const sequence = Number(first.sequence);
  const hasLedger = Number.isSafeInteger(sequence) && sequence > 0;
  const resources = new Set(indexerRows.map((row) => String(row.resource || '').toLowerCase()));
  const hasRequiredIndexerRows = resources.has('operations') && resources.has('transactions');
  const hasAny = ledgerRows.length + indexerRows.length + sourceRows.length > 0;
  const state = ledgerResult.status === 'fulfilled' && hasLedger
    && indexerResult.status === 'fulfilled' && hasRequiredIndexerRows
    && sourceResult.status === 'fulfilled'
    ? 'connected' : hasAny ? 'partial' : 'unavailable';

  return sanitizeAbuSaiden4DSnapshot({
    schema: 'foresight.neural4d.snapshot.v1',
    status: state,
    network,
    fetchedAtUtc: new Date().toISOString(),
    ledger: {
      sequence: first.sequence,
      protocolVersion: first.protocol_version,
      closedAt: first.closed_at,
      successfulTransactions: first.successful_transaction_count,
      failedTransactions: first.failed_transaction_count,
    },
    indexer: indexerRows.map((row) => ({
      resource: row.resource,
      status: row.sync_status,
      lastSyncedAt: row.last_synced_at,
      lastRecordCount: row.last_record_count,
      initialWindowSeeded: row.initial_window_seeded,
    })),
    // source_registry is deliberately sampled and capped at 30, not presented as an exact total.
    enabledSourceSampleCount: sourceRows.length,
  });
}
export async function POST(request: NextRequest) {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) return reply({ error: 'Content-Type must be application/json.' }, 415);
  const parsed = await readBoundedJsonObject(request, MAX_BODY_BYTES);
  if (!parsed.ok) return reply({ error: parsed.error }, parsed.status);

  const normalized = normalizeAbuSaidenQuestion(parsed.value.question);
  if (!normalized.ok) return reply({ error: normalized.error }, 400);
  const question = normalized.question;
  const local = buildGuideReply(question);

  // Resolve runtime Worker settings for this request, not build-time snapshots.
  // Local Next.js development may not have a Cloudflare context; in that case
  // process.env remains a development-only fallback and the limiter still fails closed.
  let cloudflareEnv: Record<string, unknown> = {};
  let cloudflareContextAvailable = false;
  try {
    const context = await getCloudflareContext({ async: true });
    cloudflareEnv = context.env as unknown as Record<string, unknown>;
    cloudflareContextAvailable = true;
  } catch {
    // A local Node.js dev process has no Worker bindings.
  }

  const enabled = getRuntimeSetting(cloudflareEnv, 'ABU_SAIDEN_AI_ENABLED', cloudflareContextAvailable) === 'true';
  const workersAiEnabled = getRuntimeSetting(cloudflareEnv, 'ABU_SAIDEN_WORKERS_AI_ENABLED', cloudflareContextAvailable) === 'true';
  const geminiFreeTierConfirmed = getRuntimeSetting(cloudflareEnv, 'GEMINI_FREE_TIER_CONFIRMED', cloudflareContextAvailable) === 'true';
  const sharedLimiterReady = getRuntimeSetting(cloudflareEnv, 'ABU_SAIDEN_SHARED_LIMITER_READY', cloudflareContextAvailable) === 'true';
  const apiKey = getRuntimeSetting(cloudflareEnv, 'GEMINI_API_KEY', cloudflareContextAvailable).trim();
  const workersAi = isRecord(cloudflareEnv.AI) && typeof cloudflareEnv.AI.run === 'function'
    ? cloudflareEnv.AI as unknown as WorkersAiBinding
    : null;
  const workersAiReady = workersAiEnabled && Boolean(workersAi);
  const geminiReady = geminiFreeTierConfirmed && apiKey.length > 0;
  const providerReady = workersAiReady || geminiReady;
  if (!enabled || !sharedLimiterReady || !providerReady) {
    // Neural 4D can still provide an authenticated, read-only operational snapshot
    // in local-guide mode. This never calls a model and is not available to
    // anonymous, cross-origin, or unverified browser requests.
    let localAnswer = local.answer;
    let fourDSnapshotStatus = 'not_loaded';
    let localNetwork: 'Pi Mainnet' | 'Pi Testnet' | null = null;
    if (
      parsed.value.include4DSnapshot === true
      && cloudflareContextAvailable
      && request.headers.get('origin') === request.nextUrl.origin
    ) {
      if (!sharedLimiterReady) {
        // Do not call Pi Platform or Supabase until the shared abuse-control
        // readiness gate has been accepted for this Worker.
        fourDSnapshotStatus = 'not_loaded';
      } else {
        const activeNetwork = resolveAbuSaidenNetwork(cloudflareEnv);
        const localNamespace = activeNetwork
          ? resolveAbuSaidenLimiterNamespace(cloudflareEnv, activeNetwork)
          : null;
        if (!activeNetwork || !localNamespace) {
          fourDSnapshotStatus = 'unavailable';
        } else {
          fourDSnapshotStatus = 'unavailable';
          const localSessionSecret = getRuntimeSetting(cloudflareEnv, 'PI_APP_SESSION_SECRET', cloudflareContextAvailable).trim();
          const localCookie = request.cookies.get(PI_APP_SESSION_COOKIE)?.value;
          if (localSessionSecret.length >= 32 && localCookie) {
            try {
              const localSession = openPiAppStudioSession(localCookie, localSessionSecret);
              if (localSession) {
                const localIdentity = await exchangePiAccessToken(localSession.sessionToken);
                if (localIdentity.user.uid === localSession.uid) {
                  const localQuota = await consumeAbuSaidenSharedRateLimit(localNamespace, localIdentity.user.uid);
                  if (localQuota.allowed) {
                    const snapshot = await loadFourDSnapshot(activeNetwork, cloudflareEnv);
                    localAnswer = buildAbuSaidenLocal4DSnapshotAnswer({
                      curatedGuideAnswer: local.answer,
                      fourDSnapshot: snapshot,
                      locale: local.locale,
                    });
                    fourDSnapshotStatus = snapshot.status;
                    localNetwork = activeNetwork;
                  } else {
                    // Missing bindings/RPC and exhausted quotas fail closed
                    // before any Supabase telemetry request is made.
                    fourDSnapshotStatus = localQuota.reason === 'rate_limited' ? 'rate_limited' : 'unavailable';
                  }
                }
              }
            } catch {
              // Keep deterministic guide output when identity or read-only telemetry
              // is unavailable; do not replace missing values with guesses.
              fourDSnapshotStatus = 'unavailable';
            }
          }
        }
      }
    }
    return reply({
      mode: 'local_fallback',
      reason: !enabled ? 'assistant_disabled'
        : !sharedLimiterReady ? 'shared_limiter_not_ready'
          : workersAiEnabled && !workersAi ? 'workers_ai_binding_unavailable'
            : !workersAiReady && !geminiFreeTierConfirmed ? 'free_tier_not_confirmed'
              : 'provider_unavailable',
      answer: localAnswer,
      locale: local.locale,
      provider: null,
      network: localNetwork,
      fourDSnapshotStatus,
    });
  }

  const sessionSecret = getRuntimeSetting(cloudflareEnv, 'PI_APP_SESSION_SECRET', cloudflareContextAvailable).trim();
  const cookieValue = request.cookies.get(PI_APP_SESSION_COOKIE)?.value;
  if (sessionSecret.length < 32 || !cookieValue) return reply({ error: 'A verified Pi application session is required.' }, 401);
  const session = openPiAppStudioSession(cookieValue, sessionSecret);
  if (!session) return reply({ error: 'The Pi application session is invalid or expired.' }, 401);

  let identity: Awaited<ReturnType<typeof exchangePiAccessToken>>;
  try {
    identity = await exchangePiAccessToken(session.sessionToken);
  } catch {
    return reply({ error: 'Pi identity verification is temporarily unavailable.' }, 503);
  }
  if (identity.user.uid !== session.uid) return reply({ error: 'The verified Pi identity does not match this session.' }, 401);

  // Only accept same-origin browser traffic for a model-backed request.
  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return reply({ error: 'A same-origin request is required.' }, 403);
  }

  if (!cloudflareContextAvailable) {
    return reply({
      mode: 'local_fallback',
      reason: 'shared_limiter_unavailable',
      answer: local.answer,
      locale: local.locale,
      provider: null,
      fourDSnapshotStatus: 'not_loaded',
    }, 503);
  }

  const network = resolveAbuSaidenNetwork(cloudflareEnv);
  const namespace = resolveAbuSaidenLimiterNamespace(cloudflareEnv, network);
  if (!network || !namespace) {
    return reply({
      mode: 'local_fallback',
      reason: !network ? 'network_configuration_invalid' : 'shared_limiter_unavailable',
      answer: local.answer,
      locale: local.locale,
      provider: null,
      fourDSnapshotStatus: 'not_loaded',
    }, 503);
  }

  const quota = await consumeAbuSaidenSharedRateLimit(namespace, identity.user.uid);
  if (!quota.allowed) {
    return reply({
      mode: 'local_fallback',
      reason: quota.reason,
      answer: local.answer,
      locale: local.locale,
      provider: null,
      fourDSnapshotStatus: 'not_loaded',
      retryAfterSeconds: quota.retryAfterSeconds,
    }, quota.reason === 'rate_limited' ? 429 : 503);
  }

  try {
    // Workers AI is the preferred no-key, no-tools provider. Reserve the shared
    // network budget before any telemetry reads or inference. Mainnet Primary/
    // Backup share one object; Testnet Preview receives a different namespace.
    const budget = workersAiReady ? await reserveAbuSaidenAiBudget(namespace) : null;
    if (workersAiReady && (!budget || !budget.allowed)) {
      const exhausted = budget?.reason === 'daily_neuron_budget_exhausted';
      return reply({
        mode: 'local_fallback',
        reason: budget?.reason || 'shared_ai_budget_unavailable',
        answer: local.answer,
        locale: local.locale,
        provider: null,
        fourDSnapshotStatus: 'not_loaded',
        retryAfterSeconds: exhausted ? 86_400 : 5,
      }, exhausted ? 429 : 503);
    }

    const fourDSnapshot = await loadFourDSnapshot(network, cloudflareEnv).catch(() => sanitizeAbuSaiden4DSnapshot({ status: 'unavailable', network }));
    const prompt = buildAbuSaidenPrompt({ question, curatedGuideAnswer: local.answer, fourDSnapshot });

    if (workersAiReady && workersAi && budget?.allowed) {
      const result = await workersAi.run(WORKERS_AI_MODEL, {
        messages: [
          { role: 'system', content: ABU_SAIDEN_SYSTEM_INSTRUCTION },
          { role: 'user', content: prompt },
        ],
        max_tokens: 360,
        temperature: 0.2,
        stream: false,
        chat_template_kwargs: { enable_thinking: false },
      });
      const answer = extractWorkersAiAnswer(result);
      if (!answer) throw new Error('ABU_SAIDEN_EMPTY_WORKERS_AI_RESPONSE');
      return reply({
        mode: 'workers_ai',
        answer,
        locale: local.locale,
        provider: 'Cloudflare Workers AI',
        model: WORKERS_AI_MODEL,
        network,
        fourDSnapshotStatus: fourDSnapshot.status,
        fourDSnapshotAtUtc: fourDSnapshot.fetchedAtUtc,
        redactionsApplied: normalized.redactionsApplied,
        reservedNeurons: budget.reservedNeurons,
        remainingDailyNeurons: budget.remainingNeurons,
      });
    }

    const ai = new GoogleGenAI({ apiKey });
    const { response, model, fallbackUsed } = await generateGeminiContentWithFallback(
      ai,
      {
        contents: prompt,
        config: {
          systemInstruction: ABU_SAIDEN_SYSTEM_INSTRUCTION,
          maxOutputTokens: 560,
          temperature: 0.2,
          automaticContinuation: false,
          abortSignal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        },
      },
      { ...process.env, GEMINI_API_KEY: apiKey, GEMINI_MODEL: getRuntimeSetting(cloudflareEnv, 'GEMINI_MODEL', cloudflareContextAvailable) },
    );
    const answer = typeof response?.text === 'string' ? response.text.trim().slice(0, 8000) : '';
    if (!answer) throw new Error('ABU_SAIDEN_EMPTY_RESPONSE');
    return reply({
      mode: 'gemini',
      answer,
      locale: local.locale,
      provider: 'Gemini API',
      model,
      fallbackUsed,
      network,
      fourDSnapshotStatus: fourDSnapshot.status,
      fourDSnapshotAtUtc: fourDSnapshot.fetchedAtUtc,
      redactionsApplied: normalized.redactionsApplied,
    });
  } catch (error) {
    const status = error && typeof error === 'object' ? Number((error as { status?: unknown }).status) : 0;
    return reply({
      mode: 'local_fallback',
      reason: status === 429 ? 'provider_quota_limited' : status === 403 ? 'provider_not_available' : 'provider_error',
      answer: local.answer,
      locale: local.locale,
      provider: null,
      fourDSnapshotStatus: 'not_returned',
    });
  }
}
