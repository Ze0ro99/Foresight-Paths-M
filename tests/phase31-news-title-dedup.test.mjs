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

// Regression: the global title dedupe kept whichever copy came first,
// so a story claimed by "other" deleted its disasters copy and the
// disasters category silently lost the event.
test('a disasters copy replaces a non-disaster copy of the same headline', () => {
  const headline = 'Magnitude six earthquake strikes coastal region overnight today';
  const payload = {
    categoryCounts: { other: 1, disasters: 1 },
    articles: [
      article('other', headline, { url: 'https://a.example/quake', sourceDomain: 'a.example' }),
      article('disasters', headline, { url: 'https://b.example/quake', sourceDomain: 'b.example' }),
    ],
  };
  const compact = compactNewsPayload(payload);
  assert.equal(compact.articles.length, 1);
  assert.equal(compact.articles[0].category, 'disasters');
  assert.equal(compact.articles[0].sourceDomain, 'b.example');
  assert.equal(compact.categoryCounts.disasters, 1);
  assert.equal(compact.categoryCounts.other, 0);
  assert.equal(compact.articlesDuplicatesRemoved, 1);
});

test('disaster replacement frees the other category slot for a distinct story', () => {
  const headline = 'Severe flooding displaces thousands across the river delta region';
  const payload = {
    categoryCounts: { other: 2, disasters: 1 },
    articles: [
      article('other', headline, { url: 'https://a.example/flood' }),
      article('disasters', headline, { url: 'https://b.example/flood' }),
      article('other', 'Distinct other story that should fill the slot', { url: 'https://a.example/distinct' }),
    ],
  };
  const compact = compactNewsPayload(payload, { perCategory: 1 });
  assert.deepEqual(
    compact.articles.map((a) => a.category).sort(),
    ['disasters', 'other'],
  );
  assert.equal(compact.categoryCounts.disasters, 1);
  assert.equal(compact.categoryCounts.other, 1);
});

test('a non-disaster copy never replaces a kept disasters copy', () => {
  const headline = 'Wildfire forces evacuations across the northern forest district';
  const payload = {
    categoryCounts: { disasters: 1, other: 1 },
    articles: [
      article('disasters', headline, { url: 'https://b.example/fire', sourceDomain: 'b.example' }),
      article('other', headline, { url: 'https://a.example/fire', sourceDomain: 'a.example' }),
    ],
  };
  const compact = compactNewsPayload(payload);
  assert.equal(compact.articles.length, 1);
  assert.equal(compact.articles[0].category, 'disasters');
  assert.equal(compact.articles[0].sourceDomain, 'b.example');
  assert.equal(compact.articlesDuplicatesRemoved, 1);
});
