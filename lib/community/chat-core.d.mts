export const CHAT_MAX_MESSAGE_LENGTH: number;
export const CHAT_MAX_LINKS: number;
export const CHAT_MIN_INTERVAL_MS: number;
export const CHAT_MAX_PER_MINUTE: number;
export function sanitizeChatBody(value: unknown): string;
export function validateChatBody(value: unknown): {
  ok: boolean;
  reason: 'empty' | 'too_long' | 'too_many_links' | null;
  body: string;
};
export function createChatRateLimiter(options?: {
  minIntervalMs?: number;
  maxPerMinute?: number;
}): {
  waitMs(now?: number): number;
  record(now?: number): void;
};
