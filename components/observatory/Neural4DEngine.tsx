'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Download, ExternalLink, Layers, ShieldCheck, Sparkles } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import {
  deriveNeural4DModel,
  NEURAL4D_STAGES,
} from '@/lib/obsidian/neural4d-model.mjs';
import {
  exportToObsidianJsonCanvas,
  type ObservatoryTelemetry,
} from '@/lib/obsidian/canvas-mapper';
import { serializeJsonCanvas } from '@/lib/obsidian/json-canvas.mjs';

type Phase = 'ALL' | 'DETECT' | 'AUDIT' | 'ACH' | 'SOLVE';
type RendererMode = 'starting' | 'webgl' | 'canvas2d' | 'unavailable';

export type Neural4DSolutionDraft = {
  schema: 'foresight.neural4d.solution-draft.v1';
  timestamp: string;
  triggerMetric: string;
  recommendedAgent: string;
  sorobanContractType: string;
  readinessIndex: number;
  hermesBoosted: boolean;
  piMainnetContext: string;
  agentBlueprintMarkdown: string;
  sorobanContractSpecMarkdown: string;
  executionBoundary: 'draft_only';
};

type PiActivitySnapshot = {
  status: 'loading' | 'connected' | 'partial' | 'awaiting_indexer' | 'indexer_unavailable' | 'unconfigured' | 'error';
  sampleCount: number;
  latestLedger: string | null;
  latestActivityAt: string | null;
  fetchedAtUtc: string | null;
};

type Props = {
  telemetry: ObservatoryTelemetry;
  locale: AppLocale;
  onFocusMapEvent?: () => void;
};

const PHASE_INDEX: Record<Exclude<Phase, 'ALL'>, number> = {
  DETECT: 0,
  AUDIT: 1,
  ACH: 2,
  SOLVE: 3,
};

const STAGE_RGB: ReadonlyArray<readonly [number, number, number]> = [
  [0.12, 0.86, 0.96],
  [0.66, 0.38, 0.96],
  [0.98, 0.65, 0.15],
  [0.12, 0.78, 0.52],
];

const VERTEX_SHADER = `
attribute vec3 aPosition;
attribute vec3 aColor;
attribute float aStage;
attribute float aWeight;
attribute float aPhase;
uniform vec2 uRotation;
uniform float uTime;
uniform float uRisk;
uniform float uSelectedStage;
uniform float uPointMode;
varying vec3 vColor;
varying float vAlpha;
varying float vPointMode;
void main() {
  vec3 p = aPosition;
  p.y += sin(uTime * 0.0012 + aPhase) * (0.018 + uRisk * 0.025) * aWeight;
  float cx = cos(uRotation.y);
  float sx = sin(uRotation.y);
  float cy = cos(uRotation.x);
  float sy = sin(uRotation.x);
  float x = p.x * cx - p.z * sx;
  float z1 = p.x * sx + p.z * cx;
  float y = p.y * cy - z1 * sy;
  float z = p.y * sy + z1 * cy;
  float perspective = 2.5 / (3.2 + z);
  gl_Position = vec4(x * 0.88 * perspective, y * 1.65 * perspective, 0.0, 1.0);
  gl_PointSize = uPointMode > 0.5 ? (2.0 + aWeight * 2.8) * perspective : 1.0;
  float selected = (uSelectedStage < -0.5 || abs(aStage - uSelectedStage) < 0.5) ? 1.0 : 0.10;
  vColor = aColor;
  vAlpha = selected * (0.26 + aWeight * 0.46);
  vPointMode = uPointMode;
}
`;

const FRAGMENT_SHADER = `
precision mediump float;
varying vec3 vColor;
varying float vAlpha;
varying float vPointMode;
void main() {
  if (vPointMode > 0.5) {
    vec2 point = gl_PointCoord - vec2(0.5);
    float radius = dot(point, point);
    if (radius > 0.25) discard;
    float glow = 1.0 - smoothstep(0.05, 0.25, radius);
    gl_FragColor = vec4(vColor, vAlpha * glow);
  } else {
    gl_FragColor = vec4(vColor, vAlpha);
  }
}
`;

function seeded(index: number): number {
  const value = Math.sin((index + 1) * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function makeVertex(
  position: readonly [number, number, number],
  color: readonly [number, number, number],
  stage: number,
  weight: number,
  phase: number,
): number[] {
  return [...position, ...color, stage, weight, phase];
}

function buildGeometry(threadCount: number, risk: number) {
  const lines: number[] = [];
  const points: number[] = [];
  const stageX = NEURAL4D_STAGES.map((stage) => stage.axisX);

  for (let index = 0; index < threadCount; index += 1) {
    const yBase = (seeded(index * 5 + 1) - 0.5) * (0.3 + risk * 0.78);
    const zBase = (seeded(index * 5 + 2) - 0.5) * 1.35;
    const phase = seeded(index * 5 + 3) * Math.PI * 2;
    const weight = 0.35 + seeded(index * 5 + 4) * 0.65;
    const positions: Array<[number, number, number]> = [];

    for (let stage = 0; stage < 4; stage += 1) {
      const curve = Math.sin(stage * 1.4 + phase) * (0.07 + risk * 0.09);
      positions.push([
        stageX[stage],
        yBase + curve,
        zBase + (seeded(index * 9 + stage + 21) - 0.5) * 0.36,
      ]);
    }

    for (let stage = 0; stage < 4; stage += 1) {
      const color = STAGE_RGB[stage];
      points.push(...makeVertex(positions[stage], color, stage, weight, phase));
      if (stage < 3) {
        const warning = risk >= 0.45 && stage >= 1 && index % 4 === 0;
        const lineColor = warning ? [1, 0.22, 0.20] as const : color;
        lines.push(...makeVertex(positions[stage], lineColor, stage, weight, phase));
        lines.push(...makeVertex(positions[stage + 1], lineColor, stage, weight, phase));
      }
    }
  }

  for (let stage = 0; stage < 4; stage += 1) {
    for (let index = 0; index < 8; index += 1) {
      const angle = (index / 8) * Math.PI * 2;
      const ringPosition: [number, number, number] = [
        stageX[stage] + Math.cos(angle) * 0.045,
        Math.sin(angle) * 0.16,
        0,
      ];
      points.push(...makeVertex(ringPosition, STAGE_RGB[stage], stage, 1, angle));
    }
  }

  return {
    lines: new Float32Array(lines),
    points: new Float32Array(points),
    lineVertices: lines.length / 9,
    pointVertices: points.length / 9,
  };
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('WEBGL_SHADER_CREATE_FAILED');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || 'WEBGL_SHADER_COMPILE_FAILED';
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function compileProgram(gl: WebGLRenderingContext): WebGLProgram {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  if (!program) throw new Error('WEBGL_PROGRAM_CREATE_FAILED');
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program) || 'WEBGL_PROGRAM_LINK_FAILED';
    gl.deleteProgram(program);
    throw new Error(message);
  }
  return program;
}

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export default function Neural4DEngine({ telemetry, locale, onFocusMapEvent }: Props) {
  const ar = locale === 'ar';
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [phase, setPhase] = useState<Phase>('ALL');
  const [rendererMode, setRendererMode] = useState<RendererMode>('starting');
  const [piActivity, setPiActivity] = useState<PiActivitySnapshot>({
    status: 'loading', sampleCount: 0, latestLedger: null, latestActivityAt: null, fetchedAtUtc: null,
  });
  const [message, setMessage] = useState('');
  const model = useMemo(() => deriveNeural4DModel(telemetry), [telemetry]);
  const geometry = useMemo(
    () => buildGeometry(model.threadCount, model.risk),
    [model.threadCount, model.risk],
  );

  useEffect(() => {
    let disposed = false;
    let timer = 0;
    const refresh = async () => {
      try {
        const response = await fetch('/api/pi/mainnet-activity', {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        });
        const payload = await response.json() as {
          status?: string;
          fetchedAtUtc?: string;
          data?: { recent?: unknown[]; overview?: unknown[] };
        };
        if (disposed) return;
        const rows = Array.isArray(payload.data?.recent) ? payload.data.recent : [];
        const overview = Array.isArray(payload.data?.overview) && payload.data.overview[0] && typeof payload.data.overview[0] === 'object'
          ? payload.data.overview[0] as Record<string, unknown>
          : {};
        const recent = rows[0] && typeof rows[0] === 'object' ? rows[0] as Record<string, unknown> : {};
        setPiActivity({
          status: payload.status === 'connected' || payload.status === 'partial'
            ? payload.status
            : payload.status === 'awaiting_indexer'
              ? 'awaiting_indexer'
              : payload.status === 'unconfigured'
                ? 'unconfigured'
                : 'indexer_unavailable',
          sampleCount: rows.length,
          latestLedger: overview.latest_ledger_sequence === null || overview.latest_ledger_sequence === undefined
            ? null : String(overview.latest_ledger_sequence),
          latestActivityAt: typeof recent.created_at === 'string' ? recent.created_at : null,
          fetchedAtUtc: typeof payload.fetchedAtUtc === 'string' ? payload.fetchedAtUtc : null,
        });
      } catch {
        if (!disposed) setPiActivity((current) => ({ ...current, status: 'error' }));
      }
    };
    void refresh();
    timer = window.setInterval(() => void refresh(), 60_000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const fallbackCanvas = fallbackCanvasRef.current;
    if (!glCanvas || !fallbackCanvas) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    const lowMemory = typeof (navigator as Navigator & { deviceMemory?: number }).deviceMemory === 'number'
      && ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 2;
    const animate = !reduceMotion && !saveData;
    const targetFrameMs = 1000 / 30;
    const rotation = { x: 0, y: 0 };
    let targetRotation = { x: 0, y: 0 };
    let frameId = 0;
    let lastFrame = 0;
    let width = 0;
    let height = 0;
    let intersects = true;
    let disposed = false;
    let gl: WebGLRenderingContext | null = null;
    let context2d: CanvasRenderingContext2D | null = null;
    let program: WebGLProgram | null = null;
    let lineBuffer: WebGLBuffer | null = null;
    let pointBuffer: WebGLBuffer | null = null;
    let attribs: Record<string, number> = {};
    let uniforms: Record<string, WebGLUniformLocation | null> = {};
    const publishRendererMode = (mode: RendererMode) => {
      window.requestAnimationFrame(() => {
        if (!disposed) setRendererMode(mode);
      });
    };

    const drawFallback = (time: number) => {
      if (!context2d || width <= 0 || height <= 0) return;
      context2d.clearRect(0, 0, width, height);
      const xs = [0.08, 0.36, 0.64, 0.92].map((value) => value * width);
      for (let index = 0; index < Math.min(model.threadCount, lowMemory ? 40 : 80); index += 1) {
        const seed = seeded(index + 31);
        const y = height * (0.5 + (seed - 0.5) * (0.22 + model.risk * 0.52));
        const color = STAGE_RGB[index % 4];
        context2d.beginPath();
        context2d.moveTo(xs[0], y);
        context2d.bezierCurveTo(
          xs[1], y + Math.sin(time * 0.001 + seed * 6) * 24,
          xs[2], y - Math.sin(time * 0.0013 + seed * 6) * 20,
          xs[3], y,
        );
        context2d.strokeStyle = `rgba(${Math.round(color[0] * 255)}, ${Math.round(color[1] * 255)}, ${Math.round(color[2] * 255)}, 0.32)`;
        context2d.lineWidth = 1;
        context2d.stroke();
        const pulseX = xs[0] + ((time * 0.00008 + seed) % 1) * (xs[3] - xs[0]);
        context2d.beginPath();
        context2d.arc(pulseX, y, 2.2, 0, Math.PI * 2);
        context2d.fillStyle = '#f8fafc';
        context2d.fill();
      }
    };

    const resize = () => {
      const bounds = glCanvas.getBoundingClientRect();
      width = Math.max(1, bounds.width);
      height = Math.max(1, bounds.height);
      const deviceRatio = Math.min(window.devicePixelRatio || 1, lowMemory ? 1 : 1.35);
      for (const canvas of [glCanvas, fallbackCanvas]) {
        canvas.width = Math.round(width * deviceRatio);
        canvas.height = Math.round(height * deviceRatio);
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
      }
      if (gl) {
        gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      }
      if (context2d) {
        context2d.setTransform(deviceRatio, 0, 0, deviceRatio, 0, 0);
        drawFallback(0);
      }
    };

    const bindAttributes = (buffer: WebGLBuffer) => {
      if (!gl || !program) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const stride = 9 * Float32Array.BYTES_PER_ELEMENT;
      const layout = [
        ['aPosition', 3, 0],
        ['aColor', 3, 3],
        ['aStage', 1, 6],
        ['aWeight', 1, 7],
        ['aPhase', 1, 8],
      ] as const;
      for (const [key, size, offset] of layout) {
        const location = attribs[key];
        if (location < 0) continue;
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * Float32Array.BYTES_PER_ELEMENT);
      }
    };

    const drawWebGL = (time: number) => {
      if (!gl || !program || !lineBuffer || !pointBuffer) return;
      rotation.x += (targetRotation.x - rotation.x) * 0.055;
      rotation.y += (targetRotation.y - rotation.y) * 0.055;
      gl.clearColor(0.015, 0.025, 0.055, 0.96);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(program);
      gl.uniform2f(uniforms.uRotation, rotation.x, rotation.y);
      gl.uniform1f(uniforms.uTime, time);
      gl.uniform1f(uniforms.uRisk, model.risk);
      gl.uniform1f(uniforms.uSelectedStage, phase === 'ALL' ? -1 : PHASE_INDEX[phase]);
      gl.uniform1f(uniforms.uPointMode, 0);
      bindAttributes(lineBuffer);
      gl.drawArrays(gl.LINES, 0, geometry.lineVertices);
      gl.uniform1f(uniforms.uPointMode, 1);
      bindAttributes(pointBuffer);
      gl.drawArrays(gl.POINTS, 0, geometry.pointVertices);
    };

    try {
      gl = glCanvas.getContext('webgl', {
        alpha: true, antialias: false, depth: false, powerPreference: 'low-power',
      });
      if (gl) {
        program = compileProgram(gl);
        attribs = {
          aPosition: gl.getAttribLocation(program, 'aPosition'),
          aColor: gl.getAttribLocation(program, 'aColor'),
          aStage: gl.getAttribLocation(program, 'aStage'),
          aWeight: gl.getAttribLocation(program, 'aWeight'),
          aPhase: gl.getAttribLocation(program, 'aPhase'),
        };
        uniforms = {
          uRotation: gl.getUniformLocation(program, 'uRotation'),
          uTime: gl.getUniformLocation(program, 'uTime'),
          uRisk: gl.getUniformLocation(program, 'uRisk'),
          uSelectedStage: gl.getUniformLocation(program, 'uSelectedStage'),
          uPointMode: gl.getUniformLocation(program, 'uPointMode'),
        };
        lineBuffer = gl.createBuffer();
        pointBuffer = gl.createBuffer();
        if (!lineBuffer || !pointBuffer) throw new Error('WEBGL_BUFFER_CREATE_FAILED');
        gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, geometry.lines, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, geometry.points, gl.STATIC_DRAW);
        publishRendererMode('webgl');
      } else {
        context2d = fallbackCanvas.getContext('2d', { alpha: true, desynchronized: true });
        if (!context2d) throw new Error('CANVAS_RENDERER_UNAVAILABLE');
        publishRendererMode('canvas2d');
      }
    } catch {
      if (gl) {
        if (program) gl.deleteProgram(program);
        if (lineBuffer) gl.deleteBuffer(lineBuffer);
        if (pointBuffer) gl.deleteBuffer(pointBuffer);
      }
      gl = null;
      context2d = fallbackCanvas.getContext('2d', { alpha: true, desynchronized: true });
      publishRendererMode(context2d ? 'canvas2d' : 'unavailable');
    }

    const draw = (time: number) => {
      if (context2d) drawFallback(time);
      else if (gl) drawWebGL(time);
    };

    const loop = (time: number) => {
      if (disposed || document.hidden || !intersects || !animate) {
        frameId = 0;
        return;
      }
      if (time - lastFrame >= targetFrameMs) {
        lastFrame = time;
        draw(time);
      }
      frameId = window.requestAnimationFrame(loop);
    };

    const updateLoop = () => {
      if (disposed || document.hidden || !intersects || !animate) {
        if (frameId) window.cancelAnimationFrame(frameId);
        frameId = 0;
        return;
      }
      if (!frameId) frameId = window.requestAnimationFrame(loop);
    };

    resize();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    observer?.observe(glCanvas);
    window.addEventListener('resize', resize);
    const visibility = () => updateLoop();
    document.addEventListener('visibilitychange', visibility);
    const intersection = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          intersects = entries.some((entry) => entry.isIntersecting);
          updateLoop();
          if (intersects) draw(performance.now());
        }, { rootMargin: '140px' })
      : null;
    intersection?.observe(glCanvas);
    if (!animate) draw(0);
    updateLoop();

    const onPointerMove = (event: PointerEvent) => {
      const rect = glCanvas.getBoundingClientRect();
      targetRotation = {
        y: ((event.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 0.55,
        x: ((event.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * -0.35,
      };
    };
    const onPointerLeave = () => { targetRotation = { x: 0, y: 0 }; };
    glCanvas.addEventListener('pointermove', onPointerMove);
    glCanvas.addEventListener('pointerleave', onPointerLeave);

    return () => {
      disposed = true;
      if (frameId) window.cancelAnimationFrame(frameId);
      observer?.disconnect();
      intersection?.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', visibility);
      glCanvas.removeEventListener('pointermove', onPointerMove);
      glCanvas.removeEventListener('pointerleave', onPointerLeave);
      if (gl) {
        if (lineBuffer) gl.deleteBuffer(lineBuffer);
        if (pointBuffer) gl.deleteBuffer(pointBuffer);
        if (program) gl.deleteProgram(program);
      }
    };
  }, [geometry, model, phase]);

  const piContext = piActivity.latestLedger
    ? (ar ? 'دفتر مفهرس #' : 'Indexed ledger #') + piActivity.latestLedger
      + ' · ' + piActivity.sampleCount + (ar ? ' سجل حديث' : ' recent rows')
    : ar ? 'لا تتوفر عينة حديثة من فهرس Pi' : 'No recent Pi index sample available';

  const exportCanvas = () => {
    try {
      const base = exportToObsidianJsonCanvas(telemetry);
      const stageNodes = NEURAL4D_STAGES.map((stage, index) => ({
        id: 'n4d-' + stage.id,
        type: 'text',
        x: -1120 + index * 370,
        y: 880,
        width: 320,
        height: 150,
        color: ['5', '3', '6', '4'][index],
        text: [
          '# 4D · Detection\nLive/cached source observations: ' + model.availableSources,
          '# 4D · Evidence audit\nClassified evidence records: ' + model.evidenceRecords,
          '# 4D · ACH investigation\nWorkspace analysis records: ' + model.analysisRecords,
          '# 4D · Solution synthesis\n' + (model.trigger ? 'Draft gate open\\nAgent: ' + model.recommendedAgent + '\\nSoroban: ' + model.sorobanContractType + '\\nReadiness index: ' + model.readinessIndex + '/100' : 'Threshold not reached; no solution draft activated.'),
        ][index],
      }));
      const stageEdges = stageNodes.slice(0, 3).map((node, index) => ({
        id: 'n4d-edge-' + index,
        fromNode: node.id,
        toNode: stageNodes[index + 1].id,
        fromSide: 'right',
        toSide: 'left',
        color: '6',
      }));
      const canvas = {
        ...base,
        nodes: [...base.nodes, ...stageNodes],
        edges: [...base.edges, ...stageEdges],
      };
      downloadText(
        'foresight-paths-neural-4d.canvas',
        serializeJsonCanvas(canvas),
        'application/json;charset=utf-8',
      );
      setMessage(ar ? 'تم تصدير مخطط 4D المحلي إلى Obsidian.' : '4D topology exported locally for Obsidian.');
    } catch {
      setMessage(ar ? 'تعذر إنشاء ملف Canvas صالح.' : 'A valid Canvas export could not be created.');
    }
  };

  const exportMarkdown = () => {
    const lines = [
      '# Foresight Paths — 4D Neural Engine',
      '',
      'Generated locally from the current Observatory telemetry snapshot.',
      '',
      '## Four-axis model',
      '- X: causal progression through detection, audit, ACH investigation and solution synthesis.',
      '- Y: normalized heuristic risk weighting; Rnext is represented on the 0–1 internal scale.',
      '- Z: visual depth separating source, evidence, investigation and solution layers.',
      '- T: browser-local temporal animation plus the latest indexed Pi Mainnet sample when available.',
      '',
      '## Current snapshot',
      '- Rnext: ' + (model.risk * 100).toFixed(1) + '% (heuristic index)',
      '- Φπ: ' + telemetry.metrics.phiPi.toFixed(4),
      '- Hπ: ' + telemetry.metrics.entropyHpi.toFixed(4),
      '- Visual threads: ' + model.threadCount + (model.hermesPaired ? ' (verified Hermes multiplier 2.5x)' : ''),
      '- Live/cached source records: ' + model.availableSources,
      '- Evidence records: ' + model.evidenceRecords,
      '- Pi Mainnet sample: ' + piContext,
      '- Latest indexed activity: ' + (piActivity.latestActivityAt || 'unavailable'),
      '',
      '## Solution gate',
      '- Trigger: ' + (model.trigger ? 'eligible for a human-reviewed draft' : 'not reached'),
      '- Suggested agent: ' + model.recommendedAgent,
      '- Soroban concept: ' + model.sorobanContractType,
      '- Readiness index: ' + model.readinessIndex + ' (heuristic, not calibrated confidence)',
      '',
      '## Agent blueprint draft',
      '- Role: ' + model.recommendedAgent,
      '- Objective: correlate source-attributed observations, evidence classes, ACH hypotheses and read-only Pi index snapshots.',
      '- Inputs: timestamps, source coverage, documented/disputed/symbolic evidence, competing hypotheses, indexed ledger snapshots.',
      '- Outputs: provenance-aware triage, falsification summary, map-linked investigation notes and a human-reviewed task proposal.',
      '- Allowed: read-only queries and local draft/report generation.',
      '- Prohibited: wallet signing, Pi transfers, PFO debits, contract deployment, transaction submission and automatic infrastructure changes.',
      '',
      '## Soroban contract specification draft',
      '- Concept: ' + model.sorobanContractType,
      '- State: authorized oracle identity, bounded threshold in basis points, last observation digest, monotonic sequence and paused flag.',
      '- Read methods: get_status, get_latest_observation, get_threshold.',
      '- Write methods (proposed only): record_observation, update_threshold through governed authorization, emergency_pause.',
      '- Invariants: authenticated oracle, replay protection, bounded thresholds, pause blocks writes, no asset custody or token-transfer interface.',
      '- Tests: unauthorized caller rejection, duplicate sequence rejection, stale observation rejection, threshold bounds, pause behavior, deterministic digest and no asset movement.',
      '',
      '## Safety boundaries',
      '- Pi Mainnet data is read-only and refreshed from the existing same-origin index endpoint every 60 seconds.',
      '- Browser animation is a visualization, not a transaction-level stream or a blockchain heartbeat.',
      '- Agent and Soroban outputs are drafts only; no code runs, no contract is signed or deployed, and no payment is initiated.',
      '- A Hermes boost is applied only when the telemetry explicitly reports a paired device.',
      '- This export excludes Pioneer identifiers, wallet details, access tokens and signing material.',
    ];
    downloadText('foresight-paths-neural-4d.md', lines.join('\n') + '\n', 'text/markdown;charset=utf-8');
    setMessage(ar ? 'تم تصدير تقرير 4D بصيغة Markdown.' : '4D Markdown dossier exported locally.');
  };

  const openStudioWithDraft = () => {
    if (!model.trigger) return;
    const agentBlueprintMarkdown = [
      '# Agent Blueprint',
      'Role: ' + model.recommendedAgent,
      'Objective: correlate source-attributed observations, classified evidence, ACH hypotheses and read-only Pi index snapshots.',
      'Inputs: source status and timestamps; evidence classes; competing hypotheses; map-linked event context; indexed Pi ledger samples.',
      'Outputs: provenance-aware risk triage; evidence gaps; falsification notes; map-linked investigation summary; human-reviewed task draft.',
      'Allowed capabilities: read-only queries; local analysis; local Markdown/Canvas export; human-reviewed draft hand-off.',
      'Prohibited capabilities: wallet signing; Pi transfer; PFO debit; contract deployment; transaction submission; automatic patching or isolation.',
      'Acceptance tests: reject stale or future timestamps; retain source provenance; distinguish symbolic from documented evidence; deterministic repeat for identical input; assert no wallet or write side effects.',
    ].join('\\n');
    const sorobanContractSpecMarkdown = [
      '# Soroban Contract Specification (Draft Only)',
      'Concept: ' + model.sorobanContractType,
      'Purpose: record verified telemetry digests and threshold alerts without asset custody.',
      'Proposed state: authorized oracle identity; bounded threshold in basis points; last observation digest; monotonic sequence; paused flag.',
      'Read methods: get_status; get_latest_observation; get_threshold.',
      'Proposed write methods: record_observation (authorized oracle only); update_threshold (governed authorization); emergency_pause.',
      'Events: ObservationRecorded; ThresholdUpdated; ContractPaused.',
      'Security invariants: authenticated oracle; replay protection; monotonic sequence; bounded threshold; pause blocks writes; no token transfer, escrow custody or wallet interface.',
      'Required tests: unauthorized caller; replayed sequence; stale timestamp; malformed digest; threshold boundaries; pause behavior; deterministic state transition; no asset movement.',
      'Release gate: independent security review, reproducible tests, test-network validation and separate approval before any deployment. No deployment is authorized by this draft.',
    ].join('\\n');
    const draft: Neural4DSolutionDraft = {
      schema: 'foresight.neural4d.solution-draft.v1',
      timestamp: new Date().toISOString(),
      triggerMetric: 'Rnext ' + (model.risk * 100).toFixed(1) + '% · ' + (model.hermesPaired ? 'Hermes paired' : 'risk threshold'),
      recommendedAgent: model.recommendedAgent,
      sorobanContractType: model.sorobanContractType,
      readinessIndex: model.readinessIndex,
      hermesBoosted: model.hermesPaired,
      piMainnetContext: piContext,
      agentBlueprintMarkdown,
      sorobanContractSpecMarkdown,
      executionBoundary: 'draft_only',
    };
    try {
      window.sessionStorage.setItem('foresight.neural4d.solution-draft.v1', JSON.stringify(draft));
      window.location.assign('/portals/agent-contract-studio?source=neural4d');
    } catch {
      setMessage(ar ? 'تعذر نقل المسودة محلياً إلى الاستوديو.' : 'The draft could not be handed off locally to the Studio.');
    }
  };

  const rendererText = rendererMode === 'webgl'
    ? (ar ? 'WebGL نشط' : 'WebGL active')
    : rendererMode === 'canvas2d'
      ? (ar ? 'وضع توافق Canvas' : 'Canvas compatibility mode')
      : rendererMode === 'unavailable'
        ? (ar ? 'العرض الرسومي غير متاح' : 'Graphics unavailable')
        : (ar ? 'تهيئة العرض' : 'Preparing renderer');

  const phaseLabels: Array<{ id: Phase; en: string; ar: string }> = [
    { id: 'ALL', en: 'ALL', ar: 'الكل' },
    { id: 'DETECT', en: 'DETECTION', ar: 'الرصد' },
    { id: 'AUDIT', en: 'AUDIT', ar: 'التدقيق' },
    { id: 'ACH', en: 'ACH', ar: 'التحقيق' },
    { id: 'SOLVE', en: 'SOLUTIONS', ar: 'الحلول' },
  ];

  return (
    <section
      aria-labelledby="neural-4d-heading"
      dir={ar ? 'rtl' : 'ltr'}
      className="mt-5 overflow-hidden rounded-2xl border border-cyan-300/20 bg-[#040812] shadow-2xl shadow-black/30"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-4 sm:px-5">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-200/80">
            <Layers className="h-4 w-4" aria-hidden="true" />
            4D Neural Engine · X / Y / Z / T
          </p>
          <h3 id="neural-4d-heading" className="mt-1 text-lg font-bold text-white">
            {ar ? 'محرك الخيوط العصبي رباعي الأبعاد' : 'Four-dimensional neural filament engine'}
          </h3>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-400">
            {ar
              ? 'عرض محلي للسببية والخطورة والعمق والزمن، متصل بمؤشرات المرصد وعينة Pi Mainnet المفهرسة للقراءة فقط.'
              : 'A local view of causality, risk, depth and time, linked to Observatory indicators and the read-only indexed Pi Mainnet sample.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportCanvas} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-violet-300/30 bg-violet-300/10 px-3 py-2 text-[11px] font-semibold text-violet-100">
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> .canvas
          </button>
          <button type="button" onClick={exportMarkdown} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-[11px] font-semibold text-slate-200">
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> .md
          </button>
          {onFocusMapEvent && (
            <button type="button" onClick={onFocusMapEvent} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-[11px] font-semibold text-amber-100">
              {ar ? 'الخريطة' : 'Map focus'}
            </button>
          )}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-2 border-b border-white/10 p-3 sm:grid-cols-4">
        <div className="rounded-lg bg-white/[0.04] p-3">
          <p className="text-[10px] text-slate-400">Rnext</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-amber-200">{(model.risk * 100).toFixed(1)}%</p>
        </div>
        <div className="rounded-lg bg-white/[0.04] p-3">
          <p className="text-[10px] text-slate-400">{ar ? 'الخيوط المرئية' : 'Visual threads'}</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-cyan-200">{model.threadCount}</p>
        </div>
        <div className="rounded-lg bg-white/[0.04] p-3">
          <p className="text-[10px] text-slate-400">{ar ? 'سجلات أدلة' : 'Evidence records'}</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-violet-200">{model.evidenceRecords}</p>
        </div>
        <div className="rounded-lg bg-white/[0.04] p-3">
          <p className="text-[10px] text-slate-400">{ar ? 'حالة العرض' : 'Renderer'}</p>
          <p className="mt-1 text-xs font-semibold text-emerald-200">{rendererText}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3">
        <div className="flex flex-wrap gap-1.5">
          {phaseLabels.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPhase(item.id)}
              aria-pressed={phase === item.id}
              className={'min-h-8 rounded-md border px-2.5 py-1.5 text-[10px] font-bold transition ' + (
                phase === item.id
                  ? 'border-cyan-300/40 bg-cyan-300 text-slate-950'
                  : 'border-white/10 bg-white/[0.035] text-slate-400 hover:text-white'
              )}
            >
              {ar ? item.ar : item.en}
            </button>
          ))}
        </div>
        <span className="text-[10px] text-slate-500">{rendererText} · 30 FPS cap · {model.hermesPaired ? 'Hermes 2.5×' : 'Standard density'}</span>
      </div>

      <div className="relative mx-3 mt-3 h-[300px] overflow-hidden rounded-xl border border-white/10 bg-[#050B17] sm:h-[360px]">
        <canvas ref={glCanvasRef} aria-hidden="true" className={"absolute inset-0 h-full w-full touch-pan-y " + (rendererMode === 'canvas2d' || rendererMode === 'unavailable' ? "hidden" : "")} />
        <canvas ref={fallbackCanvasRef} aria-hidden="true" className={"absolute inset-0 h-full w-full " + (rendererMode === 'canvas2d' ? "" : "hidden pointer-events-none")} />
        <div className="pointer-events-none absolute inset-x-2 top-2 grid grid-cols-4 gap-1 text-center">
          {NEURAL4D_STAGES.map((stage, index) => (
            <div key={stage.id} className="rounded-md border border-white/10 bg-slate-950/70 px-1 py-1 text-[9px] font-bold text-slate-300">
              <span className="block text-cyan-200">0{index + 1}</span>
              {ar ? ['الرصد', 'التدقيق', 'التحقيق', 'الحلول'][index] : stage.label}
            </div>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-x-3 bottom-2 flex items-center justify-between gap-2 text-[9px] text-slate-500">
          <span>X · {ar ? 'التدفق السببي' : 'Causal flow'}</span>
          <span>Y · Rnext / weight</span>
          <span>Z · {ar ? 'العمق' : 'Depth'}</span>
          <span>T · {ar ? 'نبض زمني محلي' : 'Local temporal pulse'}</span>
        </div>
      </div>

      <div className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-lg border border-cyan-300/15 bg-cyan-300/[0.035] p-3">
          <h4 className="text-xs font-bold text-cyan-100">{ar ? '01 · الرصد' : '01 · Detection'}</h4>
          <p className="mt-1 text-[10px] leading-5 text-slate-400">{model.availableSources} {ar ? 'سجل مصدر حي/مخزّن مؤقتاً' : 'live/cached source records'}</p>
        </article>
        <article className="rounded-lg border border-violet-300/15 bg-violet-300/[0.035] p-3">
          <h4 className="text-xs font-bold text-violet-100">{ar ? '02 · التدقيق' : '02 · Evidence audit'}</h4>
          <p className="mt-1 text-[10px] leading-5 text-slate-400">{telemetry.metrics.evidenceDocumented} {ar ? 'موثق' : 'documented'} · {telemetry.metrics.evidenceDisputed} {ar ? 'متنازع عليه' : 'disputed'} · {telemetry.metrics.evidenceSymbolic} {ar ? 'رمزي' : 'symbolic'}</p>
        </article>
        <article className="rounded-lg border border-amber-300/15 bg-amber-300/[0.035] p-3">
          <h4 className="text-xs font-bold text-amber-100">{ar ? '03 · التحقيق ACH' : '03 · ACH investigation'}</h4>
          <p className="mt-1 text-[10px] leading-5 text-slate-400">{model.analysisRecords} {ar ? 'سجل تحليل' : 'workspace analysis records'} · Φπ {telemetry.metrics.phiPi.toFixed(2)}</p>
        </article>
        <article className="rounded-lg border border-emerald-300/15 bg-emerald-300/[0.035] p-3">
          <h4 className="text-xs font-bold text-emerald-100">{ar ? '04 · تركيب الحلول' : '04 · Solution synthesis'}</h4>
          <p className="mt-1 text-[10px] leading-5 text-slate-400">{model.trigger ? (ar ? 'بوابة المسودة متاحة للمراجعة' : 'Draft gate available for review') : (ar ? 'بانتظار Rnext ≥ 45% أو اقتران موثّق' : 'Waiting for Rnext ≥ 45% or verified pairing')}</p>
        </article>
      </div>

      <div className="mx-3 mb-3 grid gap-3 rounded-xl border border-white/10 bg-black/20 p-3 sm:grid-cols-[1fr_auto] sm:items-center">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs font-semibold text-white"><Activity className="h-4 w-4 text-amber-200" aria-hidden="true" />{ar ? 'نبض Pi Mainnet المفهرس' : 'Indexed Pi Mainnet pulse'}</p>
          <p className="mt-1 text-[10px] leading-5 text-slate-400">{piContext}</p>
          <p className="mt-1 text-[10px] text-slate-500">{ar ? 'آخر نشاط مفهرس' : 'Latest indexed activity'}: {piActivity.latestActivityAt ? new Date(piActivity.latestActivityAt).toLocaleString(locale) : '—'} · {ar ? 'تحديث العينة كل 60 ثانية' : '60-second sample refresh'}</p>
        </div>
        <span className={'rounded-full border px-2.5 py-1 text-[10px] font-semibold ' + (
          piActivity.status === 'connected'
            ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100'
            : 'border-amber-300/20 bg-amber-300/[0.06] text-amber-100'
        )}>
          {piActivity.status === 'connected' ? (ar ? 'الفهرس متصل' : 'Indexer connected') : (ar ? 'عينة جزئية / غير متاحة' : 'Partial / unavailable sample')}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-3 py-3">
        <div>
          <p className="text-xs font-semibold text-white">{model.recommendedAgent}</p>
          <p className="mt-1 text-[10px] leading-5 text-slate-500">{model.sorobanContractType} · {ar ? 'مسودة فقط بلا توقيع أو نشر' : 'Draft only; no signing or deployment'}</p>
        </div>
        <button
          type="button"
          onClick={openStudioWithDraft}
          disabled={!model.trigger}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {ar ? 'إنشاء مسودة في استوديو الوكلاء والعقود' : 'Draft in Agent & Contract Studio'}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {message && <p role="status" className="border-t border-white/10 px-3 py-2 text-[10px] text-emerald-100">{message}</p>}
      <p className="px-3 pb-3 text-[9px] leading-4 text-slate-600">
        <ShieldCheck className="mr-1 inline h-3 w-3" aria-hidden="true" />
        {ar
          ? 'المؤشرات إرشادية وغير معايرة. الحركة الرسومية محلية؛ بيانات Pi للقراءة فقط؛ لا تنشأ معاملات أو عقود منفذة تلقائياً.'
          : 'Indicators are heuristic and uncalibrated. Animation is local; Pi data is read-only; no transactions or executable contracts are created automatically.'}
      </p>
    </section>
  );
}
