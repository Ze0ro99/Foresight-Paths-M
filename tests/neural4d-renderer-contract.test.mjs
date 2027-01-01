import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const component = readFileSync(new URL('../components/observatory/Neural4DEngine.tsx', import.meta.url), 'utf8');
const commandCenter = readFileSync(new URL('../components/observatory/CommandCenterCanvas.tsx', import.meta.url), 'utf8');

test('Neural 4D renderer uses a real depth coordinate and perspective transform', () => {
  assert.match(component, /attribute vec3 aPosition/);
  assert.match(component, /aPosition\.z/);
  assert.match(component, /uniform float uTilt/);
  assert.match(component, /cameraDistance = 4\.2 - z/);
  assert.match(component, /gl_Position = vec4\(x \* perspective, y \* perspective, depth, 1\.0\)/);
  assert.match(component, /gl\.enable\(gl\.DEPTH_TEST\)/);
});

test('four-stage phase filter is applied in shader and mapped in point buffer', () => {
  assert.match(component, /attribute float aStage/);
  assert.match(component, /uPhaseFilter < 0\.0 \|\| abs\(aStage - uPhaseFilter\)/);
  assert.match(component, /NEURAL4D_PHASES\.indexOf\(phase\)/);
  assert.match(component, /pointData\.push\(-0\.88 \+ t \* 1\.76, strand, pointZ,/);
});

test('review action exports the user-facing observation summary without navigating to agent or contract workspaces', () => {
  assert.match(component, /const generateSolution = \(\) => exportMarkdown\(\)/);
  assert.match(component, /foresight-observation-summary\.md/);
  assert.match(component, /Prepare review brief/);
  assert.doesNotMatch(component, /saveNeural4DDraft|createNeural4DDraft|agent-contract-studio|soroban-draft/i);
});
test('WebGL engine remains browser-local and uses no Three.js or external rendering endpoint', () => {
  assert.match(component, /getContext\('webgl'/);
  assert.doesNotMatch(component, /from ['"]three['"]/);
  assert.doesNotMatch(component, /https?:\/\//);
});

test('3D view supports drag/hover/keyboard rotation without rebuilding the WebGL loop per pointer event', () => {
  // Phase 14c: hover parallax plus drag rotation, tap-to-select phase and
  // keyboard control, all through refs so the render loop is not rebuilt.
  assert.match(component, /hoverRef\.current\.yaw = nx \* 0\.35/);
  assert.match(component, /hoverRef\.current\.pitch = -ny \* 0\.2/);
  assert.match(component, /rotationRef\.current\.yaw \+= dx \* 0\.005/);
  assert.match(component, /gl\.uniform1f\(gl\.getUniformLocation\(program, 'uRotation'\), rotationRef\.current\.yaw \+ hoverRef\.current\.yaw \+ now \* 0\.12\)/);
  assert.match(component, /onPointerLeave=\{\(\) => \{ hoverRef\.current = \{ yaw: 0, pitch: 0 \}; dirtyRef\.current = true; \}\}/);
  assert.match(component, /touch-pan-y/);
  assert.match(component, /\}, \[model, phase, visualPulseHz\]\)/);
});

test('4D renderer animates as labelled interface motion until measured cadence is available', () => {
  assert.match(component, /liveLedgerPulseAvailable/);
  assert.match(component, /const visualPulseHz = liveLedgerPulseAvailable \? model\.pulseHz : 0\.35/);
  assert.match(component, /Interface motion · not a Mainnet pulse/);
  assert.match(component, /model\.pulseMode === 'pi-mainnet-measured'/);
  assert.doesNotMatch(component, /4D motion paused/);
  assert.match(component, /prefers-reduced-motion: reduce/);
  assert.match(component, /gl\.drawArrays\(gl\.LINES/);
  assert.match(component, /gl\.drawArrays\(gl\.POINTS/);
  assert.match(component, /bezierPoint/);
});

test('Pi heartbeat polling is single-flight, time-bounded and rejects failed HTTP responses', () => {
  assert.ok(component.includes('createSingleFlightTask, derivePiLedgerPulse'));
  assert.ok(component.includes('createSingleFlightTask(async () =>'));
  assert.ok(component.includes('signal: AbortSignal.timeout(7000)'));
  assert.ok(component.includes("if (!response.ok) throw new Error('Pi Mainnet heartbeat request failed')"));
});

test('renderer reads the public Pi Mainnet heartbeat without exposing telemetry internals in the UI', () => {
  assert.match(component, /fetch\('\/api\/pi\/mainnet-heartbeat'/);
  assert.match(component, /derivePiLedgerPulse/);
  assert.match(component, /normalizePiMainnetHeartbeat/);
  assert.match(component, /90_000/);
  assert.doesNotMatch(component, /Φπ pulse proxy|piSourceMode|Rnext heuristic|STRANDS/i);
});

test('Canvas 2D fallback is present when WebGL cannot initialize', () => {
  assert.match(component, /fallbackCanvasRef/);
  assert.match(component, /getContext\('2d'\)/);
  assert.match(component, /setRenderMode\('canvas2d'\)/);
  assert.match(component, /effectiveRenderMode === 'unavailable'/);
});

test('separate line and particle buffers rebind WebGL attributes before each draw', () => {
  assert.match(component, /bindAttributes\(lineShaders\.program, lineBuffer\)/);
  assert.match(component, /bindAttributes\(pointShaders\.program, pointBuffer\)/);
  assert.match(component, /uploadGeometry\(lineBuffer, lineData\)/);
});


test('Command Center mounts the live 4D renderer in its production page composition', () => {
  assert.match(commandCenter, /const Neural4DEngine = dynamic\(\(\) => import\('\.\/Neural4DEngine'\)|import Neural4DEngine from '\.\/Neural4DEngine'/);
  assert.match(commandCenter, /<Neural4DEngine telemetry=\{telemetry\} predictiveOutlook=\{predictiveOutlook\} locale=\{locale\} \/>/);
});


test('4D stage presents an accessible activity view while preserving reduced-motion and renderer fallbacks', () => {
  assert.match(component, /MAP ACTIVITY/);
  assert.match(component, /نشاط الخريطة/);
  assert.match(component, /'Latest ledger'\} \{model\.piLedgerSequence/);
  assert.match(component, /آخر سجل شبكة/);
  assert.match(component, /pointer-events-none absolute inset-x-3 top-3/);
  assert.match(component, /interface animation for readability only/);
  assert.match(component, /prefers-reduced-motion/);
  assert.match(component, /fallbackCanvasRef/);
  assert.match(component, /Prepare review brief/);
  assert.match(component, /Save Obsidian canvas/);
  assert.match(component, /Export summary/);
  assert.doesNotMatch(component, /Rnext heuristic|Φπ pulse proxy|STRANDS|density multiplier|Live signal field/i);
  assert.doesNotMatch(component, /directly from Horizon|without the Supabase indexer|Supabase|Durable Object/);
  assert.doesNotMatch(component, /Draft Agent & Contract|Risk threshold or local Hermes pairing/);
});
