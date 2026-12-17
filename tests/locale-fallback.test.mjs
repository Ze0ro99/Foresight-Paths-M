import test from 'node:test';
import assert from 'node:assert/strict';
import { withLocaleTreeFallback } from '../lib/locale-fallback.mjs';

test('additional locales safely fall back to English at each nested locale map', () => {
  const copy = withLocaleTreeFallback({
    en: { title: 'Global observatory', actions: { refresh: 'Refresh' } },
    ar: { title: 'المرصد العالمي', actions: { refresh: 'تحديث' } },
  });

  assert.equal(copy.ar.title, 'المرصد العالمي');
  assert.equal(copy.es.title, 'Global observatory');
  assert.equal(copy.zh.actions.refresh, 'Refresh');
});

test('nested portal dictionaries fall back without replacing existing locales', () => {
  const pages = withLocaleTreeFallback({
    'global-news': {
      en: { title: 'Global news' },
      fr: { title: 'Actualités mondiales' },
    },
    'cyber-defense': {
      en: { title: 'Cyber defense' },
    },
  });

  assert.equal(pages['global-news'].fr.title, 'Actualités mondiales');
  assert.equal(pages['global-news'].hi.title, 'Global news');
  assert.equal(pages['cyber-defense'].es.title, 'Cyber defense');
});
