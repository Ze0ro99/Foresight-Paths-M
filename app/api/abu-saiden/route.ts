import { createHash } from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { NextRequest, NextResponse } from 'next/server';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';
import { buildGuideReply } from '@/lib/guide-assistant.mjs';
import {
  ABU_SAIDEN_SYSTEM_INSTRUCTION,
  buildAbuSaidenPrompt,
  normalizeAbuSaidenQuestion,
  sanitizeAbuSaiden4DSnapshot,
} from '@/lib/abu-saiden-assistant.mjs';
import { generateGeminiContentWithFallback } from '@/lib/gemini-config.mjs';
import { exchangePiAccessToken } from '@/lib/pi-appstudio-auth.mjs';
import { PI_APP_SESSION_COOKIE, openPiAppStudioSession } from '@/lib/pi-appstudio-session.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 30;

const MAX_BODY_BYTES = 4096;
const PROVIDER_TIMEOUT_MS = 9000;
const HEADERS = { 'Cache-Control': 'no-store, private', Vary: 'Cookie' };

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: HEADERS });
}

type AbuSaidenQuotaResult =
  | { allowed: true; minuteRemaining: number; dailyRemaining: number }
  | { allowed: false; reason: 'minute_limit' | 'daily_limit'; retryAfterSeconds: number };

type AbuSaidenRateLimiterNamespace = {
  idFromName(name: string): unknown;
  get(id: unknown): { consume(): Promise<AbuSaidenQuotaResult> };
};

async function consumeSharedAbuSaidenQuota(uid: string): Promise<AbuSaidenQuotaResult> {
  const cloudflareContext = await getCloudflareContext({ async: true });
  const env = cloudflareContext.env as typeof cloudflareContext.env & {
    ABU_SAIDEN_RATE_LIMITER?: AbuSaidenRateLimiterNamespace;
  };
  const namespace = env.ABU_SAIDEN_RATE_LIMITER;
  if (!namespace) throw new Error('ABU_SAIDEN_SHARED_LIMITER_BINDING_MISSING');

  // The verified Pi UID is never sent to the Durable Object or stored.
  // The per-user object name is a deterministic SHA-256 pseudonym.
  const objectName = createHash('sha256').update(uid, 'utf8').digest('hex');
  const objectId = namespace.idFromName(objectName);
  return await namespace.get(objectId).consume();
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

async function loadFourDSnapshot() {
  const isTestnet = process.env.PI_SANDBOX_MODE === 'true'
    || (process.env.PI_NETWORK || '').toLowerCase().includes('testnet');
  const network = isTestnet ? 'Pi Testnet' : 'Pi Mainnet';
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || '';
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base) || key.length < 20) {
    return sanitizeAbuSaiden4DSnapshot({ status: 'unavailable', network });
  }
  const [ledgerResult, indexerResult, sourceResult] = await Promise.allSettled([
    readPublicRows(base, key, 'pi_chain_ledgers?select=sequence,protocol_version,closed_at&order=sequence.desc&limit=1'),
    readPublicRows(base, key, 'pi_chain_indexer_status?select=resource,sync_status,last_synced_at&order=resource.asc&limit=5'),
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
    status: state,
    network,
    fetchedAtUtc: new Date().toISOString(),
    ledger: { sequence: first.sequence, protocolVersion: first.protocol_version, closedAt: first.closed_at },
    indexer: indexerRows.map((row) => ({
      resource: row.resource,
      status: row.sync_status,
      lastSyncedAt: row.last_synced_at,
    })),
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

  // Return the local fallback before contacting Pi Platform when the model is gated.
  const enabled = process.env.ABU_SAIDEN_AI_ENABLED === 'true';
  const freeTierConfirmed = process.env.GEMINI_FREE_TIER_CONFIRMED === 'true';
  const sharedLimiterReady = process.env.ABU_SAIDEN_SHARED_LIMITER_READY === 'true';
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!enabled || !freeTierConfirmed || !sharedLimiterReady || !apiKey) {
    return reply({
      mode: 'local_fallback',
      reason: !enabled ? 'assistant_disabled'
        : !freeTierConfirmed ? 'free_tier_not_confirmed'
          : !sharedLimiterReady ? 'shared_limiter_not_ready' : 'provider_unavailable',
      answer: local.answer,
      locale: local.locale,
      provider: null,
      fourDSnapshotStatus: 'not_loaded',
    });
  }

  const sessionSecret = process.env.PI_APP_SESSION_SECRET?.trim() || '';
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

  let quota: AbuSaidenQuotaResult;
  try {
    quota = await consumeSharedAbuSaidenQuota(identity.user.uid);
  } catch {
    // Fail closed: never fall back to the per-isolate counter for provider calls.
    return reply({
      mode: 'local_fallback',
      reason: 'shared_limiter_unavailable',
      answer: local.answer,
      locale: local.locale,
      provider: null,
      fourDSnapshotStatus: 'not_loaded',
    }, 503);
  }
  if (!quota.allowed) {
    return reply({
      mode: 'local_fallback',
      reason: 'rate_limited',
      answer: local.answer,
      locale: local.locale,
      provider: null,
      fourDSnapshotStatus: 'not_loaded',
      retryAfterSeconds: quota.retryAfterSeconds,
    }, 429);
  }

  try {
    const fourDSnapshot = await loadFourDSnapshot().catch(() => sanitizeAbuSaiden4DSnapshot({ status: 'unavailable' }));
    const ai = new GoogleGenAI({ apiKey });
    const { response, model, fallbackUsed } = await generateGeminiContentWithFallback(
      ai,
      {
        contents: buildAbuSaidenPrompt({ question, curatedGuideAnswer: local.answer, fourDSnapshot }),
        config: {
          systemInstruction: ABU_SAIDEN_SYSTEM_INSTRUCTION,
          maxOutputTokens: 560,
          temperature: 0.2,
          automaticContinuation: false,
          abortSignal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        },
      },
      process.env,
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
