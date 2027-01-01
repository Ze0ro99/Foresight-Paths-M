import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CISA_KEV_SELECTION_VERSION,
  normalizeCisaKevCatalog,
  selectCisaKevSubset,
} from '../lib/cisa-kev.mjs';
import { isCisaKevCatalogUnchanged } from '../lib/cisa-kev-cache.mjs';
import { normalizeAircraftFeed } from '../lib/map/aircraft-feed.mjs';
import { filterD1FallbackRowsForRecentWindow } from '../lib/pi-mainnet-d1-fallback.mjs';
import { normalizeAfadEvents, DISASTER_SENSING } from '../lib/global-sense-normalization.mjs';
import { fetchBoundedJsonWithRetry } from '../lib/global-sense-fetch.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const NOW = Date.parse('2027-01-01T12:00:00.000Z');

// --- CISA: recent additions must not be buried under overdue history ------

const kevEntry = (cveID, dateAdded, dueDate, ransomware = 'Unknown') => ({
  cveID,
  vendorProject: 'Vendor',
  product: 'Product',
  vulnerabilityName: 'Flaw ' + cveID,
  dateAdded,
  shortDescription: 'Description.',
  requiredAction: 'Apply updates.',
  dueDate,
  knownRansomwareCampaignUse: ransomware,
  forensicTriage: 'No',
  cwes: [],
});

test('cisa: yesterday addition survives a mass of overdue ransomware history', () => {
  const history = Array.from({ length: 200 }, (_, i) =>
    kevEntry('CVE-2021-' + (10000 + i), '2021-11-03', '2021-11-17', 'Known'));
  const recent = [
    kevEntry('CVE-2026-160777', '2026-12-31', '2027-01-03'),
    kevEntry('CVE-2026-107105', '2026-12-30', '2027-01-02'),
  ];
  const catalog = normalizeCisaKevCatalog({
    catalogVersion: '2026.12.31',
    dateReleased: '2026-12-31T16:00:17.783Z',
    count: history.length + recent.length,
    vulnerabilities: [...history, ...recent],
  }, 50, NOW);
  const ids = catalog.vulnerabilities.map((item) => item.cveID);
  assert.equal(ids[0], 'CVE-2026-160777', 'newest addition displays first');
  assert.ok(ids.includes('CVE-2026-107105'));
  assert.equal(
    catalog.vulnerabilities.filter((item) => item.knownRansomwareCampaignUse === 'Known').length,
    48,
    'priority class still fills the rest of the window',
  );
});

test('cisa: selection is diversified and deduped', () => {
  const items = [
    kevEntry('CVE-2026-30001', '2026-12-31', '2027-06-01'),
    kevEntry('CVE-2026-30002', '2026-12-30', '2027-06-01'),
    kevEntry('CVE-2021-30003', '2021-11-03', '2021-11-17', 'Known'),
    kevEntry('CVE-2021-30004', '2021-11-04', '2021-11-18', 'Known'),
  ];
  const selected = selectCisaKevSubset(items, 2, NOW);
  assert.deepEqual(selected.map((item) => item.cveID), ['CVE-2026-30001', 'CVE-2021-30003']);
});

test('cisa: edge-function copy is identical to the app library (writer parity)', () => {
  assert.equal(
    read('../supabase/functions/cisa-kev-refresh/cisa-kev.mjs'),
    read('../lib/cisa-kev.mjs'),
    'the two cache writers must select identically',
  );
  const edge = read('../supabase/functions/cisa-kev-refresh/index.ts');
  assert.match(edge, new RegExp('selection_version: ' + CISA_KEV_SELECTION_VERSION));
});

test('cisa: storage guard forces one rewrite after a selection-logic change', () => {
  const catalog = {
    catalogVersion: '2026.12.31',
    dateReleased: '2026-12-31T16:00:17.783Z',
    count: 1883,
    validatedCount: 1883,
  };
  const legacyMeta = {
    catalog_version: '2026.12.31',
    catalog_date_released: '2026-12-31T16:00:17.783Z',
    catalog_count: 1883,
    validated_count: 1883,
    cached_records: 100,
  };
  assert.equal(isCisaKevCatalogUnchanged(legacyMeta, catalog, 100), false);
  assert.equal(
    isCisaKevCatalogUnchanged(
      { ...legacyMeta, selection_version: CISA_KEV_SELECTION_VERSION },
      catalog,
      100,
    ),
    true,
  );
});

// --- Aircraft: stale shared-cache entry recovers synchronously ------------

test('aircraft: adsb.fi fallback shape (aircraft[], epoch seconds) normalizes live', () => {
  const feed = normalizeAircraftFeed({
    now: NOW / 1000 - 3,
    aircraft: [
      { lat: 32.53, lon: 31.26, track: 354.32, alt_baro: 34000, gs: 434.1, seen_pos: 1.0 },
      { lat: 31.9, lon: 35.9, track: 90, alt_baro: 10000, gs: 300, seen_pos: 0.5, dbFlags: 1 },
    ],
    resultCount: 2,
  }, NOW);
  assert.equal(feed.freshness, 'live');
  assert.equal(feed.count, 1, 'known-military flagged record omitted');
});

test('aircraft route: stale primary triggers gated no-store recovery then fallback', () => {
  const route = read('../app/api/map/aircraft/route.ts');
  assert.match(route, /opendata\.adsb\.fi\/api\/v2/);
  assert.match(route, /RECOVERY_GATE_MS = 60_000/);
  assert.match(route, /fetchProviderFeed\('adsb\.lol', primaryEndpoint, 'no-store'\)/);
  assert.match(route, /fetchProviderFeed\('adsb\.fi', fallbackEndpoint, 'no-store'\)/);
  assert.match(route, /recovered/);
  assert.doesNotMatch(route, /SUPABASE|service_role/);
});

// --- Pi observatory: old D1 rows must not dilute the recent sample --------

test('pi: D1 fallback merge is bounded to the recent window when primary rows exist', () => {
  const primary = [{ created_at: '2027-01-01T08:06:59.000Z' }];
  const fallback = [
    { created_at: '2027-01-01T07:00:00.000Z' },
    { created_at: '2026-12-18T22:19:04.000Z' },
    { created_at: '2026-12-06T02:08:14.000Z' },
  ];
  assert.deepEqual(
    filterD1FallbackRowsForRecentWindow(fallback, primary).map((row) => row.created_at),
    ['2027-01-01T07:00:00.000Z'],
  );
  // No primary evidence: fallback is kept whole (partial labelling covers it).
  assert.equal(filterD1FallbackRowsForRecentWindow(fallback, []).length, 3);
  const route = read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /filterD1FallbackRowsForRecentWindow\(/);
});

// --- AFAD: tenth official disaster source, live-only -----------------------

test('afad: parses provider UTC times and drops minor/stale/invalid rows', () => {
  const events = normalizeAfadEvents([
    {
      eventID: '739590', location: 'Ege Denizi - [135.92 km] Datça (Muğla)',
      latitude: '35.60683', longitude: '26.75233', magnitude: '4',
      date: '2026-12-30T06:25:46', province: 'Muğla', district: 'Datça',
    },
    { eventID: 'x1', latitude: 'bad', longitude: '26', magnitude: '5', date: '2026-12-31T00:00:00' },
    { eventID: 'x2', latitude: '39', longitude: '35', magnitude: '3.2', date: '2027-01-01T00:00:00' },
    { eventID: 'x3', latitude: '39', longitude: '35', magnitude: '4.5', date: '2026-12-20T00:00:00' },
  ], NOW);
  assert.equal(events.length, 1);
  assert.equal(events[0].observedAt, '2026-12-30T06:25:46.000Z');
  assert.equal(DISASTER_SENSING.afadMinMagnitude, 4.0);
});

test('afad: route wires it live-only with honest status, no persistence', () => {
  const route = read('../app/api/global-sense/route.ts');
  assert.match(route, /deprem\.afad\.gov\.tr\/apiv2\/event\/filter/);
  assert.match(route, /key: 'afad', source: 'AFAD_Seismic'/);
  assert.match(route, /afad: 'live_only_not_persisted'/);
  assert.match(route, /afad: regionalStats\.afad\.available \? 'ok' : regionalStats\.afad\.cached \? 'cached' : 'unavailable'/);
  const fetchLib = read('../lib/global-sense-fetch.mjs');
  assert.match(fetchLib, /'deprem\.afad\.gov\.tr'/);
  assert.match(fetchLib, /'servisnet\.afad\.gov\.tr'/);
});

// --- Global-sense fetch: one transient retry, never on 429 -----------------

test('fetch retry: transient failure retries once, rate limit does not', async () => {
  let calls = 0;
  const flaky = async () => {
    calls += 1;
    if (calls === 1) throw new Error('socket reset');
    return {
      ok: true,
      headers: { get: () => null },
      text: async () => JSON.stringify({ features: [] }),
    };
  };
  const recovered = await fetchBoundedJsonWithRetry(
    'https://api.geonet.org.nz/quake?MMI=3',
    { fetchImpl: flaky, sleepImpl: async () => {} },
  );
  assert.equal(recovered.ok, true);
  assert.equal(calls, 2);

  let limitedCalls = 0;
  const limited = async () => {
    limitedCalls += 1;
    return { ok: false, status: 429, headers: { get: () => null }, text: async () => '' };
  };
  const result = await fetchBoundedJsonWithRetry(
    'https://api.geonet.org.nz/quake?MMI=3',
    { fetchImpl: limited, sleepImpl: async () => {} },
  );
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'http_429');
  assert.equal(limitedCalls, 1, '429 is never retried');
});
