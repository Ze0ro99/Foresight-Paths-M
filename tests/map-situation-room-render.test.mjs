import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const mapLibre = readFileSync(new URL("../components/MapLibreCanvas.tsx", import.meta.url), "utf8");
const fullScreen = readFileSync(new URL("../components/FullScreenMapCanvas.tsx", import.meta.url), "utf8");
const panels = readFileSync(new URL("../components/MapCommandPanels.tsx", import.meta.url), "utf8");
const geometry = readFileSync(new URL("../lib/map-flow-geometry.mjs", import.meta.url), "utf8");

test("Mainnet situation map uses the local-first vector basemap with attribution", () => {
  // Phase 29d: the remote near-black dark style was the black map; the
  // style is now built locally with visible land/ocean (see
  // tests/phase29d-black-map.test.mjs).
  assert.match(mapLibre, /buildBasemapStyle/);
  assert.match(mapLibre, /OpenFreeMap · OpenMapTiles · OpenStreetMap/);
  assert.match(mapLibre, /data-testid="maplibre-situation-map"/);
});

test("MapLibre receives the exact observed event relations and current selection from the workspace", () => {
  assert.match(fullScreen, /geodesicArcs=\{geodesicArcs\}/);
  assert.match(fullScreen, /selectedItem=\{selectedItem\}/);
  assert.match(mapLibre, /buildGreatCircleSegments\(arc\.fromCoords, arc\.toCoords, 36\)/);
  assert.match(mapLibre, /fp-event-trajectories-core/);
  assert.match(mapLibre, /fp-event-trajectories-glow/);
  assert.match(mapLibre, /fromEventId: arc\.fromEventId/);
  assert.match(mapLibre, /toEventId: arc\.toEventId/);
});

test("event relation lines are explicitly distinguished from real-world network traffic", () => {
  assert.match(mapLibre, /Event relation \(not causality\)/);
  assert.match(mapLibre, /ارتباط حدث \(ليس سببية\)/);
  assert.match(mapLibre, /Subsea cable endpoints/);
  assert.match(mapLibre, /نقاط ربط كابل بحري/);
  const normalizedGeometryComment = geometry.replace(/^\s*\*\s?/gm, "");
  assert.match(normalizedGeometryComment, /not evidence that\s+one event caused the other/);
});

test("dense observation layers use clustering, halo glows and selected-node emphasis", () => {
  assert.ok(mapLibre.includes('fp-point-clusters-glow-\${group.id}'));
  assert.match(mapLibre, /fp-map-points-glow/);
  assert.match(mapLibre, /'circle-blur'/);
  assert.match(mapLibre, /selected: Boolean\(selectedKind/);
  assert.match(mapLibre, /'#FFFFFF'/);
  assert.match(mapLibre, /clusterRadius: 46/);
});

test("subsea cable infrastructure remains a separate map layer from event trajectories", () => {
  assert.match(mapLibre, /fp-cable-lines-glow/);
  assert.match(mapLibre, /fp-cable-lines/);
  assert.match(mapLibre, /layer: 'cable' as const/);
  assert.match(mapLibre, /layer: 'trajectory'/);
  assert.match(mapLibre, /'fp-event-trajectories'\)\?\.setData\(trajectoryLines\)/);
});

test("situation-room side rails preserve source coverage, alert details and responsive desktop layout", () => {
  assert.match(fullScreen, /<MapCommandPanels\s+side="zone"/);
  assert.match(fullScreen, /<MapCommandPanels\s+side="inspector"/);
  assert.match(panels, /w-\[clamp\(258px,25vw,318px\)\]/);
  assert.match(panels, /w-\[clamp\(270px,23vw,310px\)\]/);
  assert.match(panels, /max-h-\[30%\]/); // signals rail shares the inspector with the disaster archive panel
  assert.match(panels, /<DisasterArchivePanel/);
  assert.match(panels, /sourceStatus\?\.\[row\.statusKey\]/);
  assert.match(panels, /selectedSignal\.source/);
  assert.match(panels, /selectedSignal\.url/);
});

test("map selection remains keyboard/screen-reader accessible and fallback stays available", () => {
  assert.match(mapLibre, /NavigationControl/);
  assert.match(mapLibre, /ScaleControl/);
  assert.match(mapLibre, /onUseClassic/);
  assert.match(mapLibre, /rel = 'noopener noreferrer'/);
  // Marker selection uses one tap handler with a 24px tolerance box so
  // phone taps land on ~10px marker circles. Cluster layers are generated
  // per point kind and queried alongside the unclustered marker layer.
  assert.match(mapLibre, /map\.on\('click', \(event\) => \{/);
  assert.ok(mapLibre.includes('MAP_POINT_CLUSTER_GROUPS.flatMap'));
  assert.ok(mapLibre.includes('fp-point-clusters-${group.id}'));
  assert.ok(mapLibre.includes('fp-point-cluster-count-${group.id}'));
  assert.ok(mapLibre.includes("'fp-map-points'"));
});
