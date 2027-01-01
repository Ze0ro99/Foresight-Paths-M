import assert from 'node:assert/strict';
import test from 'node:test';

import { compactNewsPayload, normalizedNewsTitleKey } from '../lib/news-compact.mjs';

function article(category, title, overrides = {}) {
  return {
    id: overrides.url ?? title,
    category,
    categoryLabel: category,
    title,
    summary: 'summary',
    url: 'https://example.com/story',
    publishedAt: null,
    observedAt: '2027-01-01T20:15:00.000Z',
    sourceDomain: 'example.com',
    language: 'en',
    sourceCountry: null,
    source: 'GDELT DOC 2.0',
    ...overrides,
  };
}

// Live regression 2027-01-01: one syndicated wire story (same headline,
// three publisher domains) occupied 2 of the 5 compact politics slots.
test('syndicated duplicate headlines collapse and free the category slot', () => {
  const headline = 'McDonald says Stormont poll a tipping point election for Irish unity';
  const payload = {
    categoryCounts: { politics: 7 },
    articles: [
      article('politics', headline, { url: 'https://a.example/26859896', sourceDomain: 'a.example' }),
      article('politics', 'Distinct politics story number one here', { url: 'https://a.example/1' }),
      article('politics', headline, { url: 'https://b.example/26859896', sourceDomain: 'b.example' }),
      article('politics', 'Distinct politics story number two here', { url: 'https://a.example/2' }),
      article('politics', 'Distinct politics story number three here', { url: 'https://a.example/3' }),
      article('politics', 'Distinct politics story number four here', { url: 'https://a.example/4' }),
      article('politics', headline, { url: 'https://c.example/26859896', sourceDomain: 'c.example' }),
    ],
  };
  const compact = compactNewsPayload(payload);
  assert.equal(compact.articles.length, 5, 'cap still filled by distinct stories');
  assert.equal(compact.articles.filter((a) => a.title === headline).length, 1);
  assert.equal(compact.articles[0].sourceDomain, 'a.example', 'first/newest copy kept');
  assert.equal(compact.articlesDuplicatesRemoved, 1, 'third copy was beyond the cap, not counted');
  assert.equal(compact.articlesBeforeCompaction, 7);
  assert.equal(compact.articlesOmittedByCompaction, 2);
  assert.equal(compact.categoryCounts.politics, 5);
  assert.equal(payload.articles.length, 7, 'original payload untouched');
});

test('headline normalization ignores case and punctuation only', () => {
  assert.equal(
    normalizedNewsTitleKey('Stormont poll: a tipping-point election!'),
    normalizedNewsTitleKey('stormont poll a tipping point election'),
  );
  assert.notEqual(
    normalizedNewsTitleKey('Stormont poll a tipping point election'),
    normalizedNewsTitleKey('Stormont poll a turning point election'),
  );
});

test('short generic headlines are never collapsed', () => {
  assert.equal(normalizedNewsTitleKey('Earthquake hits coast'), null);
  assert.equal(normalizedNewsTitleKey(''), null);
  assert.equal(normalizedNewsTitleKey(null), null);
  const payload = {
    categoryCounts: { disasters: 2 },
    articles: [
      article('disasters', 'Earthquake hits coast', { url: 'https://a.example/q1' }),
      article('disasters', 'Earthquake hits coast', { url: 'https://b.example/q2' }),
    ],
  };
  const compact = compactNewsPayload(payload);
  assert.equal(compact.articles.length, 2, 'distinct brief-titled events both shown');
  assert.equal(compact.articlesDuplicatesRemoved, 0);
});

test('a headline dropped by the cap does not block its copy in another category', () => {
  const headline = 'Shared headline story that spans two categories today';
  const filler = Array.from({ length: 5 }, (_, i) =>
    article('politics', 'Filler politics headline number ' + i + ' today', { url: 'https://a.example/f' + i }));
  const payload = {
    categoryCounts: { politics: 6, other: 1 },
    articles: [
      ...filler,
      article('politics', headline, { url: 'https://a.example/shared' }),
      article('other', headline, { url: 'https://b.example/shared' }),
    ],
  };
  const compact = compactNewsPayload(payload);
  assert.equal(compact.articles.filter((a) => a.title === headline).length, 1);
  assert.equal(compact.articles.at(-1).category, 'other');
  assert.equal(compact.articlesDuplicatesRemoved, 0);
});
