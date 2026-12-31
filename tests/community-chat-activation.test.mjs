import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  CHAT_MAX_MESSAGE_LENGTH,
  createChatRateLimiter,
  sanitizeChatBody,
  validateChatBody,
} from '../lib/community/chat-core.mjs';

const root = new URL('../', import.meta.url);
const migration = await readFile(
  new URL('supabase/migrations/20261231140000_community_chat_activation.sql', root),
  'utf8',
);
const portal = await readFile(new URL('components/CommunityPortal.tsx', root), 'utf8');

test('chat body sanitization strips control, zero-width and bidi spoofing characters', () => {
  assert.equal(sanitizeChatBody('  hello\u0007\u202Eworld\u200B  '), 'helloworld');
  assert.equal(sanitizeChatBody('a\r\nb\n\n\n\n\nc'), 'a\nb\n\n\nc');
  assert.equal(sanitizeChatBody(null), '');
});

test('chat validation enforces length and link limits', () => {
  assert.equal(validateChatBody('   ').reason, 'empty');
  assert.equal(validateChatBody('x'.repeat(CHAT_MAX_MESSAGE_LENGTH + 1)).reason, 'too_long');
  assert.equal(validateChatBody('x'.repeat(CHAT_MAX_MESSAGE_LENGTH)).ok, true);
  assert.equal(
    validateChatBody('a https://a.example b https://b.example c https://c.example d https://d.example').reason,
    'too_many_links',
  );
  assert.equal(validateChatBody('see https://example.com').ok, true);
});

test('client rate limiter paces sends and caps the rolling minute', () => {
  const limiter = createChatRateLimiter();
  const t0 = 1_000_000;
  assert.equal(limiter.waitMs(t0), 0);
  limiter.record(t0);
  assert.ok(limiter.waitMs(t0 + 500) > 0);
  assert.equal(limiter.waitMs(t0 + 2000), 0);
  for (let i = 1; i < 10; i += 1) limiter.record(t0 + i * 2000);
  assert.ok(limiter.waitMs(t0 + 20_000) > 0);
  assert.equal(limiter.waitMs(t0 + 60_001), 0);
});

test('activation migration enforces server-side identity, limits and self-delete', () => {
  for (const value of [
    'community_message_insert_guard',
    'community_report_insert_guard',
    "auth.jwt() -> 'user_metadata' ->> 'username'",
    'community_rate_limited',
    'community_cannot_report_own_message',
    'community_delete_own_message',
    'deleted_by_author',
    'pg_advisory_xact_lock',
    "'general'",
    'on conflict (slug) do nothing',
  ]) assert.ok(migration.includes(value), value);
  // No anonymous access is granted anywhere in the activation migration.
  assert.equal(/grant[^;]*\bto anon\b/.test(migration), false);
  assert.equal(/grant[^;]*\bto public\b/.test(migration), false);
});

test('portal wires validation, pacing, self-delete, moderation and polling fallback', () => {
  for (const value of [
    'validateChatBody',
    'createChatRateLimiter',
    'community_delete_own_message',
    'community_moderate_message',
    'community_is_moderator',
    'author_username',
    '15000',
  ]) assert.ok(portal.includes(value), value);
  assert.equal(portal.includes('8000'), false);
});
