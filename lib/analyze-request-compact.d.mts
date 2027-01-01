export const ANALYZE_BODY_BUDGET_BYTES: number;
export const ANALYZE_CONTEXT_EVENT_LIMIT: number;
export function buildCompactAnalyzeBody(input?: {
  mode?: string;
  locale?: string;
  event?: unknown;
  contextEvents?: unknown[];
  mathMetrics?: unknown;
}): { body: Record<string, unknown>; encoded: string; bytes: number };
export function analyzeRequestTooLargeMessage(locale?: string | null): string;
