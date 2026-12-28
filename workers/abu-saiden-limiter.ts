import { DurableObject } from 'cloudflare:workers';
import {
  ABU_SAIDEN_RATE_LIMITS,
  evaluateAbuSaidenQuota,
  ABU_SAIDEN_AI_BUDGET,
} from '../lib/abu-saiden-rate-limit-core.mjs';

interface LimiterEnv {}

interface StoredQuotaRow {
  minute_window: number;
  minute_count: number;
  day_window: number;
  day_count: number;
}

interface StoredAiBudgetRow {
  day_window: number;
  reserved_neurons: number;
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
      ctx.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS abu_saiden_ai_budget (' +
        'id INTEGER PRIMARY KEY CHECK (id = 1), ' +
        'day_window INTEGER NOT NULL, ' +
        'reserved_neurons INTEGER NOT NULL, ' +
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

  // Network-wide conservative Workers AI neuron budget. A deterministic singleton
  // object is used by both Mainnet Workers; Preview maps to a distinct Testnet namespace.
  // This method is synchronous around SQLite operations so concurrent reservations serialize.
  reserveAiBudget(): {
    allowed: boolean;
    reason?: 'daily_neuron_budget_exhausted';
    reservedNeurons: number;
    remainingNeurons: number;
  } {
    this.ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS abu_saiden_ai_budget (' +
      'id INTEGER PRIMARY KEY CHECK (id = 1), ' +
      'day_window INTEGER NOT NULL, ' +
      'reserved_neurons INTEGER NOT NULL, ' +
      'updated_at_ms INTEGER NOT NULL' +
      ')',
    );
    const nowMs = Date.now();
    const dayWindow = Math.floor(nowMs / 86_400_000);
    const rows = this.ctx.storage.sql.exec<StoredAiBudgetRow>(
      'SELECT day_window, reserved_neurons FROM abu_saiden_ai_budget WHERE id = 1',
    ).toArray();
    const row = rows[0];
    const used = row && Number(row.day_window) === dayWindow
      ? Math.max(0, Number(row.reserved_neurons) || 0)
      : 0;
    const reserve = ABU_SAIDEN_AI_BUDGET.reservePerRequest;
    const remaining = Math.max(0, ABU_SAIDEN_AI_BUDGET.dailyNeurons - used);

    if (used + reserve > ABU_SAIDEN_AI_BUDGET.dailyNeurons) {
      return {
        allowed: false,
        reason: 'daily_neuron_budget_exhausted',
        reservedNeurons: 0,
        remainingNeurons: remaining,
      };
    }

    const nextUsed = used + reserve;
    this.ctx.storage.sql.exec(
      'INSERT INTO abu_saiden_ai_budget (id, day_window, reserved_neurons, updated_at_ms) ' +
      'VALUES (1, ?, ?, ?) ' +
      'ON CONFLICT(id) DO UPDATE SET ' +
      'day_window = excluded.day_window, ' +
      'reserved_neurons = excluded.reserved_neurons, ' +
      'updated_at_ms = excluded.updated_at_ms',
      dayWindow,
      nextUsed,
      nowMs,
    );

    return {
      allowed: true,
      reservedNeurons: reserve,
      remainingNeurons: ABU_SAIDEN_AI_BUDGET.dailyNeurons - nextUsed,
    };
  }

  // Read-only probe; it never consumes user quota or reserves Neurons.
  health(): {
    ok: boolean;
    storage: 'sqlite';
    schemaVersion: 1;
    quotaTablePresent: boolean;
    aiBudgetTablePresent: boolean;
  } {
    const rows = this.ctx.storage.sql.exec<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' " +
      "AND name IN ('abu_saiden_quota', 'abu_saiden_ai_budget')",
    ).toArray();
    const tables = new Set(rows.map((row) => String(row.name)));
    const quotaTablePresent = tables.has('abu_saiden_quota');
    const aiBudgetTablePresent = tables.has('abu_saiden_ai_budget');
    return {
      ok: quotaTablePresent && aiBudgetTablePresent,
      storage: 'sqlite',
      schemaVersion: 1,
      quotaTablePresent,
      aiBudgetTablePresent,
    };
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
