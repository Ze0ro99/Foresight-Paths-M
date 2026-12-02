import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../lib/i18n.ts', import.meta.url), 'utf8');

test('Mainnet defaults to English and migrates the old Arabic-first stored preference', () => {
  assert.match(source, /let inMemoryLocale: AppLocale = 'en'/);
  assert.match(source, /if \(savedLocale === 'ar'\)/);
  assert.match(source, /window\.localStorage\.setItem\(LOCALE_STORAGE_KEY, 'en'\)/);
  assert.match(source, /return 'en'/);
});

test('users may still explicitly select supported languages', () => {
  assert.match(source, /SUPPORTED_LOCALES: readonly AppLocale\[\] = \['en', 'ar', 'fr', 'id', 'vi'\]/);
  assert.match(source, /export function setStoredLocale\(locale: AppLocale\)/);
});
