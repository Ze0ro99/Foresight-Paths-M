import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ENCRYPTED_MAP_NODES,
  SUBSEA_CABLES,
  MARITIME_CHOKEPOINTS,
  REGION_VIEWBOX_PRESETS,
  computeQClockWorldSweep,
  correlateEncryptedAndGlobalSignals,
  enrichGlobalSignal,
  filterSignalsByTimeRange,
  buildWorldSignalDossier,
  normalizeSourceEvidenceUrl,
} from './world-monitor-engine';
import { computeScenarioProbabilities } from './trajectory-engine';
import { SEED_EVENTS } from './seed-data';

test('ENCRYPTED_MAP_NODES covers Economist 2027, Great Awakening, and Q-Web coordinates cleanly', () => {
  assert.ok(ENCRYPTED_MAP_NODES.length >= 8);
  assert.ok(SUBSEA_CABLES.length >= 4);
  assert.ok(MARITIME_CHOKEPOINTS.length >= 4);
  const london = ENCRYPTED_MAP_NODES.find((n) => n.id === 'enc-economist-london');
  assert.ok(london);
  assert.equal(london.mapSource, 'economist_2027');
  assert.equal(london.epistemicTier, 'symbolic');
});

test('Africa is available as a dedicated regional map viewport', () => {
  const africa = REGION_VIEWBOX_PRESETS.africa;
  assert.ok(africa);
  assert.equal(africa.labelEn, 'Africa');
  assert.equal(africa.labelAr, 'أفريقيا');
  assert.ok(africa.centerX > 540 && africa.centerX < 780);
  assert.ok(africa.centerY > 170 && africa.centerY < 420);
  assert.ok(africa.baseScale > 1);
});

test('enrichGlobalSignal marks Gematria/Pi overlays as symbolic rather than documented evidence', () => {
  const signal = enrichGlobalSignal({
    id: 'sig-test-1',
    source: 'USGS_Seismic',
    category: 'seismic',
    title: 'M 5.4 - Aegean Sea Seismic Swarm',
    locationName: 'Eastern Mediterranean',
    lat: 35.5,
    lng: 27.1,
    magnitudeOrSeverity: 5.4,
    severityLabel: 'M5.4',
    publishedAtIso: new Date(Date.now() - 2 * 3600000).toISOString(),
  });

  assert.ok(signal.gematriaOrdinal > 0);
  assert.ok(signal.piResonanceIndex > 0);
  assert.equal(signal.epistemicTier, 'symbolic');
  assert.equal(signal.nearestEncryptedId, 'enc-giza-orion');
  assert.ok(signal.distanceToEncryptedKm > 400 && signal.distanceToEncryptedKm < 1000);
});

test('filterSignalsByTimeRange accurately gates signals by 1h / 6h / 24h windows', () => {
  const fresh = enrichGlobalSignal({
    id: 'sig-fresh',
    source: 'OSINT_Relay',
    category: 'cyber_infra',
    title: 'BGP Route Leak',
    locationName: 'London',
    lat: 51.5,
    lng: -0.12,
    magnitudeOrSeverity: 6,
    severityLabel: 'High',
    publishedAtIso: new Date(Date.now() - 20 * 60000).toISOString(),
  });
  const stale = enrichGlobalSignal({
    id: 'sig-old',
    source: 'NASA_EONET',
    category: 'natural_hazard',
    title: 'Wildfire Cluster',
    locationName: 'California',
    lat: 36.7,
    lng: -119.4,
    magnitudeOrSeverity: 4,
    severityLabel: 'Open',
    publishedAtIso: new Date(Date.now() - 36 * 3600000).toISOString(),
  });

  assert.equal(filterSignalsByTimeRange([fresh, stale], '1h').length, 1);
  assert.equal(filterSignalsByTimeRange([fresh, stale], '24h').length, 1);
  assert.equal(filterSignalsByTimeRange([fresh, stale], '48h').length, 2);
});

test('computeQClockWorldSweep & correlateEncryptedAndGlobalSignals rank aligned nodes higher', () => {
  const sweep = computeQClockWorldSweep(17);
  assert.equal(sweep.sector, 17);
  assert.ok(sweep.activeLng >= -180 && sweep.activeLng <= 180);
  assert.ok(sweep.oppositeLng >= -180 && sweep.oppositeLng <= 180);

  const sig = enrichGlobalSignal({
    id: 'sig-lon',
    source: 'OSINT_Relay',
    category: 'cyber_infra',
    title: 'SWIFT Clearing Latency',
    locationName: 'London',
    lat: 51.5,
    lng: -0.12,
    magnitudeOrSeverity: 7,
    severityLabel: 'Elevated',
    publishedAtIso: new Date().toISOString(),
  });
  const corrs = correlateEncryptedAndGlobalSignals([sig], 17);
  assert.equal(corrs.length, 1);
  assert.equal(corrs[0].encryptedNodeId, 'enc-economist-london');
  assert.equal(corrs[0].qClockAligned, true);

  const probs = computeScenarioProbabilities(SEED_EVENTS);
  const dossier = buildWorldSignalDossier(
    { kind: 'encrypted_node', node: ENCRYPTED_MAP_NODES[0] },
    probs
  );
  assert.equal(dossier.kind, 'encrypted_node');
  assert.ok(dossier.stages.length === 3);
});


test('global signal dossier preserves source, event and feed observation timestamps separately', () => {
  const signal = enrichGlobalSignal({
    id: 'usgs-us7000source-proof',
    source: 'USGS_Seismic',
    category: 'seismic',
    title: 'M 5.1 - Eastern Mediterranean',
    locationName: 'Eastern Mediterranean',
    lat: 35.5,
    lng: 27.1,
    magnitudeOrSeverity: 5.1,
    severityLabel: 'M5.1',
    publishedAtIso: '2026-12-16T10:00:00+00:00',
    occurredAtIso: '2026-12-16T09:58:00Z',
    observedAtIso: '2026-12-16T10:02:00Z',
    url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000source-proof',
  });
  const dossier = buildWorldSignalDossier(
    { kind: 'global_signal', signal },
    computeScenarioProbabilities(SEED_EVENTS),
  );

  assert.deepEqual(dossier.sourceEvidence, {
    provider: 'USGS_Seismic',
    recordId: 'usgs-us7000source-proof',
    sourceTimestamp: '2026-12-16T10:00:00.000Z',
    eventTimestamp: '2026-12-16T09:58:00.000Z',
    observationTimestamp: '2026-12-16T10:02:00.000Z',
    providerUpdatedTimestamp: null,
    url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000source-proof',
  });
});

test('global signal dossier does not duplicate identical event and source timestamps', () => {
  const timestamp = '2026-12-16T10:00:00.000Z';
  const signal = enrichGlobalSignal({
    id: 'eonet-duplicate-time',
    source: 'NASA_EONET',
    category: 'natural_hazard',
    title: 'Open wildfire event',
    locationName: 'California',
    lat: 36.7,
    lng: -119.4,
    magnitudeOrSeverity: 0,
    severityLabel: 'Unrated',
    publishedAtIso: timestamp,
    occurredAtIso: timestamp,
    observedAtIso: timestamp,
  });
  const dossier = buildWorldSignalDossier(
    { kind: 'global_signal', signal },
    computeScenarioProbabilities(SEED_EVENTS),
  );
  assert.equal(dossier.sourceEvidence?.sourceTimestamp, timestamp);
  assert.equal(dossier.sourceEvidence?.eventTimestamp, null);
  assert.equal(dossier.sourceEvidence?.observationTimestamp, null);
  assert.equal(dossier.sourceEvidence?.url, null);
});

test('source evidence links only permit safe HTTPS public hostnames', () => {
  assert.equal(
    normalizeSourceEvidenceUrl('https://www.gdacs.org/report.aspx?eventid=123'),
    'https://www.gdacs.org/report.aspx?eventid=123',
  );
  assert.equal(normalizeSourceEvidenceUrl('http://earthquake.usgs.gov/event'), null);
  assert.equal(normalizeSourceEvidenceUrl('javascript:alert(1)'), null);
  assert.equal(normalizeSourceEvidenceUrl('data:text/html,hello'), null);
  assert.equal(normalizeSourceEvidenceUrl('https://user:pass@example.org/event'), null);
  assert.equal(normalizeSourceEvidenceUrl('https://localhost/event'), null);
  assert.equal(normalizeSourceEvidenceUrl('https://intranet/event'), null);
  assert.equal(normalizeSourceEvidenceUrl('https://example.org/event'), null);
  assert.equal(normalizeSourceEvidenceUrl('https://earthquake.usgs.gov.evil.example/event'), null);
  assert.equal(normalizeSourceEvidenceUrl('https://earthquake.usgs.gov:8443/event'), null);
  assert.equal(normalizeSourceEvidenceUrl('https://seismicportal.eu/event'), 'https://seismicportal.eu/event');
  assert.equal(normalizeSourceEvidenceUrl('https://127.0.0.1/event'), null);
  assert.equal(normalizeSourceEvidenceUrl('not-a-url'), null);
  assert.equal(normalizeSourceEvidenceUrl('https://' + 'a'.repeat(2049) + '.example/event'), null);
});

test('scenario drawer renders provenance timestamps and links the original HTTPS source safely', async () => {
  const { readFile } = await import('node:fs/promises');
  const drawer = await readFile(new URL('../components/ScenarioDetailDrawer.tsx', import.meta.url), 'utf8');
  assert.match(drawer, /dossier\.sourceEvidence/);
  assert.match(drawer, /sourceEvidence\.sourceTimestamp/);
  assert.match(drawer, /sourceEvidence\.eventTimestamp/);
  assert.match(drawer, /sourceEvidence\.observationTimestamp/);
  assert.match(drawer, /href=\{sourceEvidence\.url\}/);
  assert.match(drawer, /target="_blank"/);
  assert.match(drawer, /rel="noopener noreferrer"/);
  for (const localeLabel of [
    'دليل المصدر والتوقيت',
    'Source evidence and timestamps',
    'Preuve de source et horodatages',
    'Bukti sumber dan stempel waktu',
    'Bằng chứng nguồn và dấu thời gian',
  ]) assert.ok(drawer.includes(localeLabel), 'missing provenance locale: ' + localeLabel);
});


test('global signal source dossier preserves provider modification time independently', () => {
  const signal = enrichGlobalSignal({
    id: 'gdacs-123-2',
    source: 'GDACS',
    category: 'natural_hazard',
    title: 'Example flood event',
    locationName: 'Jordan',
    lat: 31.8,
    lng: 35.5,
    magnitudeOrSeverity: 0,
    severityLabel: 'GDACS orange alert',
    publishedAtIso: '2026-12-16T08:00:00.000Z',
    occurredAtIso: '2026-12-16T08:00:00.000Z',
    providerUpdatedAtIso: '2026-12-16T09:30:00.000Z',
    observedAtIso: '2026-12-16T10:00:00.000Z',
    url: 'https://www.gdacs.org/report.aspx?eventid=123&episodeid=2&eventtype=FL',
  });
  const dossier = buildWorldSignalDossier(
    { kind: 'global_signal', signal },
    computeScenarioProbabilities(SEED_EVENTS),
  );
  assert.deepEqual(dossier.sourceEvidence, {
    provider: 'GDACS',
    recordId: 'gdacs-123-2',
    sourceTimestamp: '2026-12-16T08:00:00.000Z',
    eventTimestamp: null,
    observationTimestamp: '2026-12-16T10:00:00.000Z',
    providerUpdatedTimestamp: '2026-12-16T09:30:00.000Z',
    url: 'https://www.gdacs.org/report.aspx?eventid=123&episodeid=2&eventtype=FL',
  });
});
