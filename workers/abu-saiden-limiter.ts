import { DurableObject } from 'cloudflare:workers';
import {
  ABU_SAIDEN_RATE_LIMITS,
  evaluateAbuSaidenQuota,
} from '../lib/abu-saiden-rate-limit-core.mjs';

interface LimiterEnv {}

interface StoredQuotaRow {
  minute_window: number;
  minute_count: number;
  day_window: number;
  day_count: number;
}

type QuotaState = {
  minuteWindow: number;
  minuteCount: number;
  dayWindow: number;
  dayCount: number;
  updatedAtMs: number;
};

type QuotaDecision =
  | {
      allowed: true;
      minuteRemaining: number;
      dailyRemaining: number;
      next: QuotaState;
    }
  | {
      allowed: false;
      reason: 'minute_limit' | 'daily_limit';
      retryAfterSeconds: number;
    };

type ConsumeResult =
  | {
      allowed: true;
      minuteRemaining: number;
      dailyRemaining: number;
    }
  | {
      allowed: false;
      reason: 'minute_limit' | 'daily_limit';
      retryAfterSeconds: number;
    };

abstract class AbuSaidenRateLimiterBase extends DurableObject<LimiterEnv> {
  constructor(ctx: DurableObjectState, env: LimiterEnv) {
    super(ctx, env);

    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS abu_saiden_quota (' +
        'id INTEGER PRIMARY KEY CHECK (id = 1), ' +
        'minute_window INTEGER NOT NULL, ' +
        'minute_count INTEGER NOT NULL, ' +
        'day_window INTEGER NOT NULL, ' +
        'day_count INTEGER NOT NULL, ' +
        'updated_at_ms INTEGER NOT NULL' +
        ')',
      );
    });
  }

  // RPC method. It does no external I/O and contains no await between
  // the SQLite read, quota evaluation, and upsert.
  consume(): ConsumeResult {
    const nowMs = Date.now();
    const rows = this.ctx.storage.sql.exec<StoredQuotaRow>(
      'SELECT minute_window, minute_count, day_window, day_count ' +
      'FROM abu_saiden_quota WHERE id = 1',
    ).toArray();

    const row = rows[0];
    const previous = row
      ? {
          minuteWindow: Number(row.minute_window),
          minuteCount: Number(row.minute_count),
          dayWindow: Number(row.day_window),
          dayCount: Number(row.day_count),
        }
      : null;

    const decision = evaluateAbuSaidenQuota(previous, nowMs, ABU_SAIDEN_RATE_LIMITS) as QuotaDecision;
    if (!decision.allowed) {
      return {
        allowed: false,
        reason: decision.reason,
        retryAfterSeconds: decision.retryAfterSeconds,
      };
    }

    this.ctx.storage.sql.exec(
      'INSERT INTO abu_saiden_quota ' +
      '(id, minute_window, minute_count, day_window, day_count, updated_at_ms) ' +
      'VALUES (1, ?, ?, ?, ?, ?) ' +
      'ON CONFLICT(id) DO UPDATE SET ' +
      'minute_window = excluded.minute_window, ' +
      'minute_count = excluded.minute_count, ' +
      'day_window = excluded.day_window, ' +
      'day_count = excluded.day_count, ' +
      'updated_at_ms = excluded.updated_at_ms',
      decision.next.minuteWindow,
      decision.next.minuteCount,
      decision.next.dayWindow,
      decision.next.dayCount,
      decision.next.updatedAtMs,
    );

    return {
      allowed: true,
      minuteRemaining: decision.minuteRemaining,
      dailyRemaining: decision.dailyRemaining,
    };
  }

  // Read-only probe; it returns no per-user state.
  health(): { ok: true; storage: 'sqlite'; schemaVersion: 1 } {
    return { ok: true, storage: 'sqlite', schemaVersion: 1 };
  }
}

// Mainnet Primary and Backup bind to this same class and namespace.
export class AbuSaidenMainnetRateLimiter extends AbuSaidenRateLimiterBase {}

// Testnet Preview binds to this separate class and namespace.
export class AbuSaidenTestnetRateLimiter extends AbuSaidenRateLimiterBase {}

export default {
  async fetch(): Promise<Response> {
    return new Response('Not Found', {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
    });
  },
};
