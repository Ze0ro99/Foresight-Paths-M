// Pure Community chat safety rules shared by the portal UI and tests.
// The database enforces the same limits server-side (see migration
// 20261231140000_community_chat_activation.sql); these client checks only
// fail fast with a clear message. Identity is never decided here: posting
// still requires the server-verified Pi session and Supabase RLS.

export const CHAT_MAX_MESSAGE_LENGTH = 2000;
export const CHAT_MAX_LINKS = 3;
export const CHAT_MIN_INTERVAL_MS = 2000;
export const CHAT_MAX_PER_MINUTE = 10;

// Control characters (except tab/newline), zero-width and bidi override
// characters that can spoof other members' text.
const UNSAFE_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;
const LINK_PATTERN = /(?:https?:\/\/|www\.)[^\s]+/gi;

export function sanitizeChatBody(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(UNSAFE_CHARS, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

export function validateChatBody(value) {
  const body = sanitizeChatBody(value);
  if (!body) return { ok: false, reason: 'empty', body };
  if (body.length > CHAT_MAX_MESSAGE_LENGTH) {
    return { ok: false, reason: 'too_long', body };
  }
  const links = body.match(LINK_PATTERN) ?? [];
  if (links.length > CHAT_MAX_LINKS) {
    return { ok: false, reason: 'too_many_links', body };
  }
  return { ok: true, reason: null, body };
}

/**
 * Client-side send pacing: at least CHAT_MIN_INTERVAL_MS between sends and
 * at most CHAT_MAX_PER_MINUTE sends in any rolling minute. Returns the
 * wait in milliseconds (0 = allowed now).
 */
export function createChatRateLimiter({
  minIntervalMs = CHAT_MIN_INTERVAL_MS,
  maxPerMinute = CHAT_MAX_PER_MINUTE,
} = {}) {
  const sentAt = [];
  return {
    waitMs(now = Date.now()) {
      while (sentAt.length && now - sentAt[0] >= 60_000) sentAt.shift();
      let wait = 0;
      if (sentAt.length) {
        wait = Math.max(wait, sentAt[sentAt.length - 1] + minIntervalMs - now);
      }
      if (sentAt.length >= maxPerMinute) {
        wait = Math.max(wait, sentAt[0] + 60_000 - now);
      }
      return Math.max(0, wait);
    },
    record(now = Date.now()) {
      sentAt.push(now);
    },
  };
}
