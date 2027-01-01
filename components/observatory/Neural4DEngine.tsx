'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Layers, Sparkles } from 'lucide-react';
import type { ObservatoryTelemetry } from '@/lib/obsidian/canvas-mapper';
import type { MapPredictiveOutlook } from '@/lib/types';
import { createSingleFlightTask, derivePiLedgerPulse, normalizePiMainnetHeartbeat } from '@/lib/obsidian/pi-mainnet-heartbeat.mjs';
import { subscribeToObservatoryRealtime } from '@/lib/observatory/realtime-subscription';
import { createNeural4DCanvasExport, deriveNeural4DModel, NEURAL4D_PHASES } from '@/lib/obsidian/neural4d-model.mjs';

type PiHeartbeat = {
  status: 'unavailable' | 'stale' | 'live';
  ledgerSequence: number | null;
  lastLedgerClosedAt: string | null;
  indexerSyncedAt: string | null;
  sampledAtUtc: string | null;
  activityCount15m: number | null;
  pulseHz: number | null;
  pulseMode: string;
  sourceMode?: 'direct-horizon' | 'indexed';
  sourceSampledAtUtc?: string | null;
  ledgerIntervalMs?: number;
};

type HermesStatus = {
  status: 'live' | 'stale' | 'unpaired' | 'signed_out' | 'unavailable';
  paired: boolean;
  lastSeenAt: string | null;
  heartbeatAgeSeconds: number | null;
};

type Props = {
  telemetry: ObservatoryTelemetry;
  predictiveOutlook?: MapPredictiveOutlook | null;
  locale?: string;
};

const VERTEX_SHADER = `
attribute vec3 aPosition;
attribute vec3 aColor;
attribute float aPhase;
attribute float aStage;
uniform float uTime;
uniform float uPulse;
uniform float uRisk;
uniform float uMapActivity;
uniform float uRotation;
uniform float uTilt;
uniform float uPhaseFilter;
varying vec3 vColor;
varying float vAlpha;
varying float vVisible;
void main() {
  float x = aPosition.x * cos(uRotation) - aPosition.z * sin(uRotation);
  float yawDepth = aPosition.x * sin(uRotation) + aPosition.z * cos(uRotation);
  float y = aPosition.y * cos(uTilt) - yawDepth * sin(uTilt);
  float z = aPosition.y * sin(uTilt) + yawDepth * cos(uTilt);
  float cameraDistance = 4.2 - z;
  float perspective = 2.35 / max(2.2, cameraDistance);
  float depth = clamp((cameraDistance - 2.2) * 0.5 - 1.0, -1.0, 1.0);
  gl_Position = vec4(x * perspective, y * perspective, depth, 1.0);
  float pulse = 0.5 + 0.5 * sin(uTime * (0.6 + uPulse) + aPhase * 6.28318);
  gl_PointSize = (2.0 + pulse * (3.0 + uRisk * 4.0)) * perspective;
  float mapActivity = clamp(uMapActivity, 0.0, 1.0);
  vColor = mix(aColor, vec3(0.12, 0.78, 1.0), mapActivity * 0.28);
  vAlpha = 0.25 + pulse * (0.65 + mapActivity * 0.22);
  vVisible = (uPhaseFilter < 0.0 || abs(aStage - uPhaseFilter) < 0.5) ? 1.0 : 0.0;
}
`;
const LINE_VERTEX_SHADER = VERTEX_SHADER.replace('abs(aStage - uPhaseFilter) < 0.5', 'abs(aStage - uPhaseFilter) < 0.76');
const LINE_FRAGMENT_SHADER = `
precision mediump float;
varying vec3 vColor;
varying float vAlpha;
varying float vVisible;
void main() {
  if (vVisible < 0.5) discard;
  gl_FragColor = vec4(vColor, vAlpha * 0.34);
}
`;
const FRAGMENT_SHADER = `
precision mediump float;
varying vec3 vColor;
varying float vAlpha;
varying float vVisible;
void main() {
  if (vVisible < 0.5) discard;
  vec2 p = gl_PointCoord - vec2(0.5);
  if (dot(p, p) > 0.25) discard;
  gl_FragColor = vec4(vColor, vAlpha);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function downloadFile(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Neural4DEngine({ telemetry, predictiveOutlook = null, locale = 'en' }: Props) {
  const ar = locale === 'ar';
  const phaseLabel = (item: string) => item === 'ALL' ? (ar ? 'الكل' : 'ALL') : item === 'DETECT' ? (ar ? 'الرصد' : 'DETECT') : item === 'AUDIT' ? (ar ? 'التدقيق' : 'AUDIT') : item === 'INVESTIGATE' ? (ar ? 'الاستكشاف' : 'INVESTIGATE') : item === 'SOLVE' ? (ar ? 'الاستجابة' : 'SOLVE') : item;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [phase, setPhase] = useState('ALL');
  const [renderMode, setRenderMode] = useState<'webgl' | 'canvas2d' | 'unavailable'>('webgl');
  const [piHeartbeat, setPiHeartbeat] = useState<PiHeartbeat | null>(null);
  const previousHeartbeatRef = useRef<PiHeartbeat | null>(null);
  // User-controlled view rotation (drag / arrow keys). Continuous interface
  // rotation is added at draw time from elapsed time; it is labelled as
  // interface motion unless a measured ledger cadence drives the pulse.
  const rotationRef = useRef({ yaw: 0, pitch: 0 });
  const hoverRef = useRef({ yaw: 0, pitch: 0 });
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; moved: boolean } | null>(null);
  const dirtyRef = useRef(true);
  const [hermesStatus, setHermesStatus] = useState<HermesStatus>({
    status: 'unavailable', paired: false, lastSeenAt: null, heartbeatAgeSeconds: null,
  });
  const engineTelemetry = useMemo<ObservatoryTelemetry>(() => ({
    ...telemetry,
    piNetwork: {
      ...telemetry.piNetwork,
      hermesPaired: hermesStatus.paired,
      localModel: hermesStatus.paired ? 'Hermes SoloHost (provider not inferred)' : telemetry.piNetwork.localModel,
      hermesLastSeenAt: hermesStatus.lastSeenAt,
    },
  }), [telemetry, hermesStatus]);
  const model = useMemo(() => deriveNeural4DModel(engineTelemetry, piHeartbeat, predictiveOutlook), [engineTelemetry, piHeartbeat, predictiveOutlook]);
  const liveLedgerPulseAvailable = model.piHeartbeatStatus === 'live'
    && model.pulseMode === 'pi-mainnet-measured'
    && model.piLedgerIntervalMs !== null
    && Number.isFinite(model.pulseHz)
    && model.pulseHz > 0;
  // Interface motion always animates for readability; only a measured ledger
  // cadence may be labelled as Mainnet pulse. The fallback rate is purely
  // visual and is labelled as such in the UI.
  const visualPulseHz = liveLedgerPulseAvailable ? model.pulseHz : 0.35;
  const effectiveRenderMode = renderMode;


  useEffect(() => {
    let active = true;
    let pending = false;

    const refreshHermesStatus = async () => {
      if (!active || document.visibilityState === 'hidden' || pending) return;
      pending = true;
      try {
        const response = await fetch('/api/hermes/status', {
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(7000),
        });
        if (!active) return;
        if (response.status === 401) {
          setHermesStatus({ status: 'signed_out', paired: false, lastSeenAt: null, heartbeatAgeSeconds: null });
          return;
        }
        if (!response.ok) {
          setHermesStatus({ status: 'unavailable', paired: false, lastSeenAt: null, heartbeatAgeSeconds: null });
          return;
        }
        const payload = await response.json() as Record<string, unknown>;
        const status = ['live', 'stale', 'unpaired'].includes(String(payload.status))
          ? payload.status as HermesStatus['status']
          : 'unavailable';
        setHermesStatus({
          status,
          paired: status === 'live' && payload.paired === true,
          lastSeenAt: typeof payload.lastSeenAt === 'string' ? payload.lastSeenAt : null,
          heartbeatAgeSeconds: typeof payload.heartbeatAgeSeconds === 'number' && Number.isSafeInteger(payload.heartbeatAgeSeconds)
            ? payload.heartbeatAgeSeconds
            : null,
        });
      } catch {
        if (active) setHermesStatus({ status: 'unavailable', paired: false, lastSeenAt: null, heartbeatAgeSeconds: null });
      } finally {
        pending = false;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refreshHermesStatus();
    };
    void refreshHermesStatus();
    const timer = window.setInterval(() => void refreshHermesStatus(), 300_000);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let timer = 0;

    const refreshPiHeartbeat = createSingleFlightTask(async () => {
      if (!active || document.visibilityState === 'hidden') return;
      try {
        const response = await fetch('/api/pi/mainnet-heartbeat', {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(7000),
        });
        if (!response.ok) throw new Error('Pi Mainnet heartbeat request failed');
        const payload: unknown = await response.json();
        if (!active) return;
        const next = normalizePiMainnetHeartbeat(payload) as PiHeartbeat;
        const pulse = derivePiLedgerPulse(previousHeartbeatRef.current, next);
        previousHeartbeatRef.current = next;
        setPiHeartbeat(pulse ? { ...next, ...pulse } : next);
      } catch {
        if (!active) return;
        setPiHeartbeat((current) => current
          ? { ...current, status: 'stale', pulseHz: null, pulseMode: 'awaiting-verified-ledger-samples' }
          : null);
      }
    });

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refreshPiHeartbeat();
    };

    const unsubscribe = subscribeToObservatoryRealtime((event) => {
      if (event.dataset === 'pi-chain-operations' && document.visibilityState === 'visible') {
        void refreshPiHeartbeat();
      }
    });
    void refreshPiHeartbeat();
    timer = window.setInterval(() => void refreshPiHeartbeat(), 90_000);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const fallbackCanvas = fallbackCanvasRef.current;
    if (!canvas || !fallbackCanvas) return;

    const startCanvasFallback = () => {
      const context = fallbackCanvas.getContext('2d');
      if (!context) {
        setRenderMode('unavailable');
        return () => undefined;
      }
      setRenderMode('canvas2d');
      let fallbackFrame = 0;
      let elapsed = 0;
      let lastFrame = 0;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
      const draw = (now: number) => {
        fallbackFrame = window.requestAnimationFrame(draw);
        if (document.hidden) return;
        if (lastFrame > 0 && now - lastFrame < (saveData ? 1000 : 1000 / 24)) return;
        const delta = lastFrame > 0 ? Math.min(0.1, (now - lastFrame) / 1000) : 0.016;
        lastFrame = now;
        if (!reducedMotion) elapsed += delta;
        if (reducedMotion && !dirtyRef.current) return;
        dirtyRef.current = false;

        const width = Math.max(1, fallbackCanvas.clientWidth);
        const height = Math.max(1, fallbackCanvas.clientHeight);
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        if (fallbackCanvas.width !== Math.round(width * dpr) || fallbackCanvas.height !== Math.round(height * dpr)) {
          fallbackCanvas.width = Math.round(width * dpr);
          fallbackCanvas.height = Math.round(height * dpr);
        }
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
        context.clearRect(0, 0, width, height);
        const colors = ['#00e0ff', '#a66bff', '#f5a623', '#22c98b'];
        const count = model.threadCount;
        const selected = phase === 'ALL' ? -1 : NEURAL4D_PHASES.indexOf(phase);

        const viewYaw = rotationRef.current.yaw + hoverRef.current.yaw + elapsed * 0.12;
        for (let i = 0; i < count; i += 1) {
          const offset = (Math.sin(i * 12.9898) * 0.5 + Math.cos(i * 4.1414) * 0.25) * (height * 0.28) * Math.cos(viewYaw)
            + rotationRef.current.pitch * height * 0.2;
          for (let stage = 0; stage < 3; stage += 1) {
            if (selected >= 0 && selected !== stage && selected !== stage + 1) continue;
            const x0 = (stage / 3) * width;
            const x1 = ((stage + 1) / 3) * width;
            const y0 = height * 0.5 + offset + Math.sin(i + stage) * 9;
            const y1 = height * 0.5 + offset + Math.cos(i * 0.7 + stage) * 11;
            context.beginPath();
            context.moveTo(x0, y0);
            context.bezierCurveTo(x0 + (x1 - x0) * 0.32, y0 - offset * 0.22,
              x0 + (x1 - x0) * 0.68, y1 + offset * 0.18, x1, y1);
            context.strokeStyle = colors[stage];
            context.globalAlpha = 0.12;
            context.lineWidth = 0.7;
            context.stroke();
          }
          const progress = (elapsed * Math.max(0.05, visualPulseHz) + i / count) % 1;
          const pulseX = progress * width;
          const pulseY = height * 0.5 + offset + Math.sin(progress * Math.PI * 4 + i) * 8;
          context.beginPath();
          context.arc(pulseX, pulseY, 1.4, 0, Math.PI * 2);
          context.fillStyle = '#e4fbff';
          context.globalAlpha = 0.75;
          context.fill();
        }
        context.globalAlpha = 1;
      };
      fallbackFrame = window.requestAnimationFrame(draw);
      return () => window.cancelAnimationFrame(fallbackFrame);
    };

    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) return startCanvasFallback();

    const createProgram = (fragmentSource: string, vertexSource = VERTEX_SHADER) => {
      const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
      const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
      if (!vertex || !fragment) {
        if (vertex) gl.deleteShader(vertex);
        if (fragment) gl.deleteShader(fragment);
        return null;
      }
      const program = gl.createProgram();
      if (!program) {
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        return null;
      }
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        return null;
      }
      return { program, vertex, fragment };
    };

    const pointShaders = createProgram(FRAGMENT_SHADER);
    const lineShaders = createProgram(LINE_FRAGMENT_SHADER, LINE_VERTEX_SHADER);
    if (!pointShaders || !lineShaders) {
      if (pointShaders) {
        gl.deleteProgram(pointShaders.program);
        gl.deleteShader(pointShaders.vertex);
        gl.deleteShader(pointShaders.fragment);
      }
      if (lineShaders) {
        gl.deleteProgram(lineShaders.program);
        gl.deleteShader(lineShaders.vertex);
        gl.deleteShader(lineShaders.fragment);
      }
      return startCanvasFallback();
    }

    const pointBuffer = gl.createBuffer();
    const lineBuffer = gl.createBuffer();
    if (!pointBuffer || !lineBuffer) {
      if (pointBuffer) gl.deleteBuffer(pointBuffer);
      if (lineBuffer) gl.deleteBuffer(lineBuffer);
      gl.deleteProgram(pointShaders.program);
      gl.deleteProgram(lineShaders.program);
      gl.deleteShader(pointShaders.vertex);
      gl.deleteShader(pointShaders.fragment);
      gl.deleteShader(lineShaders.vertex);
      gl.deleteShader(lineShaders.fragment);
      return startCanvasFallback();
    }

    const phaseColors = [[0.0, 0.88, 1.0], [0.65, 0.35, 0.95], [1.0, 0.62, 0.08], [0.12, 0.82, 0.52]];
    const count = model.threadCount;
    const pointData: number[] = [];
    const lineData: number[] = [];
    const bezierPoint = (p0: number[], p1: number[], p2: number[], p3: number[], t: number) => {
      const inverse = 1 - t;
      const a = inverse * inverse * inverse;
      const b = 3 * inverse * inverse * t;
      const c = 3 * inverse * t * t;
      const d = t * t * t;
      return [
        a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
        a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
        a * p0[2] + b * p1[2] + c * p2[2] + d * p3[2],
      ];
    };

    for (let i = 0; i < count; i += 1) {
      const t = i / Math.max(1, count - 1);
      const strand = (Math.sin(i * 12.9898) * 0.5 + Math.cos(i * 4.1414) * 0.25) * (0.25 + model.risk * 0.38);
      const stage = i % 4;
      const pointColor = phaseColors[stage];
      const pointZ = (stage - 1.5) * 0.9 + Math.sin(i * 0.73) * 0.25;
      pointData.push(-0.88 + t * 1.76, strand, pointZ,
        pointColor[0], pointColor[1], pointColor[2], (i * 0.6180339887) % 1, stage);

      for (let segment = 0; segment < 3; segment += 1) {
        const x0 = -0.9 + (segment / 3) * 1.8;
        const x1 = -0.9 + ((segment + 1) / 3) * 1.8;
        const y0 = strand + Math.sin(i * 0.27 + segment) * 0.10;
        const y1 = strand + Math.cos(i * 0.31 + segment * 0.8) * 0.12;
        const z0 = (segment - 1.5) * 0.48 + Math.sin(i * 0.13) * 0.12;
        const z1 = (segment - 0.5) * 0.48 + Math.cos(i * 0.17) * 0.12;
        const p0 = [x0, y0, z0];
        const p1 = [x0 + 0.18, y0 + Math.sin(i + segment) * 0.2, z0 + 0.18];
        const p2 = [x1 - 0.18, y1 + Math.cos(i * 0.6 + segment) * 0.2, z1 - 0.18];
        const p3 = [x1, y1, z1];
        for (let piece = 0; piece < 4; piece += 1) {
          const start = bezierPoint(p0, p1, p2, p3, piece / 4);
          const end = bezierPoint(p0, p1, p2, p3, (piece + 1) / 4);
          const color = phaseColors[segment];
          const pulsePhase = (i * 0.6180339887 + piece * 0.07) % 1;
          lineData.push(start[0], start[1], start[2], color[0], color[1], color[2], pulsePhase, segment + 0.5);
          lineData.push(end[0], end[1], end[2], color[0], color[1], color[2], pulsePhase, segment + 0.5);
        }
      }
    }

    const stride = 8 * Float32Array.BYTES_PER_ELEMENT;
    const uploadGeometry = (buffer: WebGLBuffer, values: number[]) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
    };
    const bindAttributes = (program: WebGLProgram, buffer: WebGLBuffer) => {
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const position = gl.getAttribLocation(program, 'aPosition');
      const color = gl.getAttribLocation(program, 'aColor');
      const phaseAttribute = gl.getAttribLocation(program, 'aPhase');
      const stageAttribute = gl.getAttribLocation(program, 'aStage');
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(color);
      gl.vertexAttribPointer(color, 3, gl.FLOAT, false, stride, 3 * Float32Array.BYTES_PER_ELEMENT);
      gl.enableVertexAttribArray(phaseAttribute);
      gl.vertexAttribPointer(phaseAttribute, 1, gl.FLOAT, false, stride, 6 * Float32Array.BYTES_PER_ELEMENT);
      gl.enableVertexAttribArray(stageAttribute);
      gl.vertexAttribPointer(stageAttribute, 1, gl.FLOAT, false, stride, 7 * Float32Array.BYTES_PER_ELEMENT);
    };
    uploadGeometry(pointBuffer, pointData);
    uploadGeometry(lineBuffer, lineData);
    const uniforms = (program: WebGLProgram, now: number) => {
      gl.useProgram(program);
      gl.uniform1f(gl.getUniformLocation(program, 'uTime'), now);
      gl.uniform1f(gl.getUniformLocation(program, 'uPulse'), visualPulseHz);
      gl.uniform1f(gl.getUniformLocation(program, 'uRisk'), model.risk);
      gl.uniform1f(gl.getUniformLocation(program, 'uMapActivity'), model.mapOutlook.activityIntensity);
      gl.uniform1f(gl.getUniformLocation(program, 'uRotation'), rotationRef.current.yaw + hoverRef.current.yaw + now * 0.12);
      gl.uniform1f(gl.getUniformLocation(program, 'uTilt'), rotationRef.current.pitch + hoverRef.current.pitch + Math.sin(now * 0.07) * 0.08);
      gl.uniform1f(gl.getUniformLocation(program, 'uPhaseFilter'), phase === 'ALL' ? -1 : NEURAL4D_PHASES.indexOf(phase));
    };

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearDepth(1.0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.clearColor(0.015, 0.02, 0.04, 0.0);
    setRenderMode('webgl');

    let raf = 0;
    let elapsed = 0;
    let lastFrame = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    const animate = (now: number) => {
      raf = window.requestAnimationFrame(animate);
      if (document.hidden) return;
      if (lastFrame > 0 && now - lastFrame < (saveData ? 1000 : 1000 / 30)) return;
      const delta = lastFrame > 0 ? Math.min(0.1, (now - lastFrame) / 1000) : 0.016;
      lastFrame = now;
      if (!reducedMotion) elapsed += delta;

      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      // Reduced motion: elapsed stays frozen (no auto-rotation or pulse) and
      // frames are drawn only when the user interacts, so drag/keyboard
      // control still works without continuous animation.
      if (reducedMotion && !dirtyRef.current) return;
      dirtyRef.current = false;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      bindAttributes(lineShaders.program, lineBuffer);
      uniforms(lineShaders.program, elapsed);
      gl.drawArrays(gl.LINES, 0, lineData.length / 8);
      bindAttributes(pointShaders.program, pointBuffer);
      uniforms(pointShaders.program, elapsed);
      gl.drawArrays(gl.POINTS, 0, count);
    };
    raf = window.requestAnimationFrame(animate);
    return () => {
      window.cancelAnimationFrame(raf);
      gl.deleteBuffer(pointBuffer);
      gl.deleteBuffer(lineBuffer);
      gl.deleteProgram(pointShaders.program);
      gl.deleteProgram(lineShaders.program);
      gl.deleteShader(pointShaders.vertex);
      gl.deleteShader(pointShaders.fragment);
      gl.deleteShader(lineShaders.vertex);
      gl.deleteShader(lineShaders.fragment);
    };
  }, [model, phase, visualPulseHz]);

  const exportCanvas = () => downloadFile('foresight-4d-topology.canvas', JSON.stringify(createNeural4DCanvasExport(engineTelemetry, piHeartbeat, predictiveOutlook), null, 2), 'application/json');
  const generateSolution = () => exportMarkdown();
  const exportMarkdown = () => downloadFile('foresight-observation-summary.md', [
    ar ? '# Foresight Paths — ملخص الرصد' : '# Foresight Paths — Observation Summary',
    '',
    (ar ? '- إشارات عامة مرصودة: ' : '- Public observations: ') + model.sourceCount,
    (ar ? '- اتصال شبكة Pi: ' : '- Pi Network connection: ') + (model.piHeartbeatStatus === 'live' ? (ar ? 'متاح' : 'Available') : model.piHeartbeatStatus === 'stale' ? (ar ? 'متأخر' : 'Delayed') : (ar ? 'غير متاح' : 'Unavailable')),
    (ar ? '- آخر سجل لشبكة Pi: ' : '- Latest Pi ledger: ') + (model.piLedgerSequence ?? (ar ? 'غير متاح بعد' : 'Not available yet')),
    (ar ? '- إشارات الخريطة خلال 24 ساعة: ' : '- Map observations in 24h: ') + (model.mapOutlook.evidenceCount24h ?? (ar ? 'غير متاح بعد' : 'Not available yet')),
    (ar ? '- نظرة الخريطة: ' : '- Map outlook: ') + (model.mapOutlook.status === 'ready' ? (ar ? 'متاحة' : 'Available') : model.mapOutlook.status === 'cached' ? (ar ? 'محدّثة قريباً (نسخة محفوظة)' : 'Recently updated (saved copy)') : (ar ? 'بيانات محدودة' : 'Limited data')),
    '',
    ar ? '## كيف تقرأ هذا الملخص' : '## How to read this summary',
    ar ? '- يجمع هذا العرض إشارات عامة حديثة من المصادر المتصلة.' : '- This view combines recent public observations from the connected sources.',
    ar ? '- هذه نظرة استكشافية، ليست تاريخاً كاملاً ولا توقعاً مضموناً ولا تعليمة للتصرف.' : '- It is an exploratory overview, not a complete history, guaranteed forecast, or instruction to take action.',
  ].join('\n'), 'text/markdown;charset=utf-8');

  // --- Interactive view control: drag rotates, tap/click selects the phase
  // under the pointer (changing the data panel below), arrow keys rotate,
  // 0–4 select phases. Works for mouse and touch; vertical touch scroll is
  // preserved via touch-pan-y.
  const selectPhaseAt = (clientX: number, rect: DOMRect) => {
    const ratio = Math.max(0, Math.min(0.999, (clientX - rect.left) / Math.max(1, rect.width)));
    setPhase(NEURAL4D_PHASES[Math.floor(ratio * NEURAL4D_PHASES.length)]);
    dirtyRef.current = true;
  };
  const onViewPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onViewPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const drag = dragRef.current;
    if (drag && drag.pointerId === event.pointerId) {
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
      if (drag.moved) {
        rotationRef.current.yaw += dx * 0.005;
        rotationRef.current.pitch = Math.max(-1.1, Math.min(1.1, rotationRef.current.pitch + dy * 0.004));
        drag.startX = event.clientX;
        drag.startY = event.clientY;
        dirtyRef.current = true;
      }
      return;
    }
    if (event.pointerType === 'mouse') {
      const nx = (event.clientX - rect.left) / Math.max(1, rect.width) * 2 - 1;
      const ny = (event.clientY - rect.top) / Math.max(1, rect.height) * 2 - 1;
      hoverRef.current.yaw = nx * 0.35;
      hoverRef.current.pitch = -ny * 0.2;
      dirtyRef.current = true;
    }
  };
  const onViewPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && !drag.moved) selectPhaseAt(event.clientX, event.currentTarget.getBoundingClientRect());
  };
  const onViewKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = 0.18;
    if (event.key === 'ArrowLeft') rotationRef.current.yaw -= step;
    else if (event.key === 'ArrowRight') rotationRef.current.yaw += step;
    else if (event.key === 'ArrowUp') rotationRef.current.pitch = Math.max(-1.1, rotationRef.current.pitch - step);
    else if (event.key === 'ArrowDown') rotationRef.current.pitch = Math.min(1.1, rotationRef.current.pitch + step);
    else if (event.key === '0') setPhase('ALL');
    else if (['1', '2', '3', '4'].includes(event.key)) setPhase(NEURAL4D_PHASES[Number(event.key) - 1]);
    else return;
    event.preventDefault();
    dirtyRef.current = true;
  };

  const phaseDetail: Record<string, { title: string; rows: Array<[string, string]> }> = {
    DETECT: {
      title: ar ? 'الرصد — إشارات عامة' : 'DETECT — public observations',
      rows: [
        [(ar ? 'إشارات موثقة المصدر' : 'Verified observations'), String(model.sourceCount)],
        [(ar ? 'المصادر النشطة' : 'Active sources'), model.availableSources.length ? model.availableSources.join(', ') : (ar ? 'لا مصدر يبلّغ الآن' : 'none reporting')],
      ],
    },
    AUDIT: {
      title: ar ? 'التدقيق — سجلات الأدلة' : 'AUDIT — evidence records',
      rows: [
        [(ar ? 'سجلات الأدلة' : 'Evidence records'), String(model.evidenceCount)],
        [(ar ? 'مؤشر مخاطر استكشافي' : 'Exploratory risk index'), Math.round(model.risk * 100) + (ar ? '% (استدلالي، ليس احتمالاً معايراً)' : '% (heuristic, not a calibrated probability)')],
      ],
    },
    INVESTIGATE: {
      title: ar ? 'الاستكشاف — نظرة الخريطة' : 'INVESTIGATE — map outlook',
      rows: [
        [(ar ? 'إشارات الخريطة خلال 24 ساعة' : 'Map observations in 24h'), model.mapOutlook.evidenceCount24h !== null ? String(model.mapOutlook.evidenceCount24h) : (ar ? 'غير متاح بعد' : 'not available yet')],
        [(ar ? 'زخم الإشارات' : 'Momentum'), String(model.mapOutlook.momentum) === 'rising' ? (ar ? 'متزايد' : 'Rising') : String(model.mapOutlook.momentum) === 'falling' ? (ar ? 'متراجع' : 'Falling') : String(model.mapOutlook.momentum) === 'steady' ? (ar ? 'مستقر' : 'Steady') : (ar ? 'لا قاعدة مقارنة كافية' : 'Not enough comparison base')],
        [(ar ? 'إشارة تقاطع المجالات' : 'Cross-domain signal'), String(model.mapOutlook.crossDomainSignal) === 'convergent_watch' ? (ar ? 'تقاطع يستحق المراقبة' : 'Convergent watch') : String(model.mapOutlook.crossDomainSignal) === 'mixed' ? (ar ? 'إشارات مختلطة' : 'Mixed signals') : String(model.mapOutlook.crossDomainSignal) === 'not_observed' ? (ar ? 'لم يُرصد تقاطع' : 'No convergence observed') : (ar ? 'أدلة غير كافية' : 'Not enough evidence')],
        [(ar ? 'معايرة التوقعات' : 'Calibration'), ar ? 'غير معايرة — أوزان استدلالية فقط' : 'Uncalibrated — heuristic weights only'],
      ],
    },
    SOLVE: {
      title: ar ? 'الاستجابة — حالة شبكة Pi' : 'SOLVE — Pi Network state',
      rows: [
        [(ar ? 'اتصال Pi' : 'Pi connection'), model.piHeartbeatStatus === 'live' ? (ar ? 'متاح' : 'Available') : model.piHeartbeatStatus === 'stale' ? (ar ? 'متأخر' : 'Delayed') : (ar ? 'غير متاح' : 'Unavailable')],
        [(ar ? 'آخر سجل شبكة' : 'Latest ledger'), model.piLedgerSequence !== null ? String(model.piLedgerSequence) : (ar ? 'غير متاح بعد' : 'not available yet')],
        [(ar ? 'العمليات خلال 15 دقيقة' : 'Operations in 15 min'), model.piActivityCount15m !== null ? String(model.piActivityCount15m) : (ar ? 'غير متاح بعد' : 'not available yet')],
        [(ar ? 'النبض' : 'Pulse'), liveLedgerPulseAvailable ? model.pulseHz.toFixed(3) + (ar ? ' هرتز مقاس من الشبكة' : ' Hz measured') : (ar ? 'حركة واجهة فقط، ليست نبض شبكة' : 'interface motion only')],
      ],
    },
  };

  return (
    <section className="mt-5 overflow-hidden rounded-2xl border border-cyan-300/15 bg-[#050811] p-4" aria-label={ar ? 'محرك الرصد رباعي الأبعاد' : '4D Neural Engine'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-200"><Layers className="h-4 w-4" /> {ar ? 'مرصد رباعي الأبعاد · واجهة متحركة، ونبض مقاس عند التحقق' : '4D Neural Observatory · animated interface, measured pulse when verified'}</p><h2 className="mt-1 text-base font-bold text-white">{ar ? 'ارصد ← افهم ← استكشف ← استجب' : 'Observe → Understand → Explore → Respond'}</h2></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportCanvas} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-200"><Download className="mr-1 inline h-3 w-3" /> {ar ? 'حفظ لوحة Obsidian' : 'Save Obsidian canvas'}</button>
          <button type="button" onClick={exportMarkdown} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-200"><Download className="mr-1 inline h-3 w-3" /> {ar ? 'تصدير الملخص' : 'Export summary'}</button>
          <Link href="/guide?from=neural4d" className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500"><Sparkles className="h-3 w-3" /> {ar ? 'فتح عقل Obsidian الذكي' : 'Open Obsidian AI Brain'}</Link>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">{['ALL', ...NEURAL4D_PHASES].map((item) => <button key={item} type="button" onClick={() => setPhase(item)} className={'min-h-11 rounded-lg px-3 py-2 text-[11px] font-semibold ' + (phase === item ? 'bg-cyan-300 text-slate-950' : 'bg-white/5 text-slate-300')}>{phaseLabel(item)}</button>)}</div>
      <div className="relative mt-3 h-[320px] w-full cursor-grab touch-pan-y overflow-hidden rounded-lg border border-cyan-200/10 bg-[radial-gradient(ellipse_at_center,#142940_0%,#04060b_72%)] outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60 active:cursor-grabbing"
        tabIndex={0} role="img"
        aria-label={ar ? 'عرض رباعي الأبعاد متحرك وتفاعلي. اسحب للتدوير، واضغط ربعاً لاختيار مرحلته وبياناته، والأسهم للتدوير، والأرقام من 0 إلى 4 لاختيار المراحل. الحركة حركة واجهة مستمرة ما لم يُعرض إيقاع مقاس من شبكة Pi الرئيسية؛ وإعداد تقليل الحركة يوقف الحركة التلقائية.' : 'Interactive animated 4D topology. Drag to rotate, tap a quarter to select its phase and data, arrow keys rotate, keys 0 to 4 select phases. Motion is continuous interface animation unless a measured Pi Mainnet ledger cadence is shown; reduced-motion settings stop the automatic motion.'}
        onPointerDown={onViewPointerDown} onPointerMove={onViewPointerMove}
        onPointerUp={onViewPointerUp} onPointerCancel={() => { dragRef.current = null; }}
        onPointerLeave={() => { hoverRef.current = { yaw: 0, pitch: 0 }; dirtyRef.current = true; }}
        onKeyDown={onViewKeyDown}>
        <div className="pointer-events-none absolute inset-0 opacity-30" aria-hidden="true"
          style={{ backgroundImage: 'linear-gradient(rgba(103,232,249,.12) 1px,transparent 1px),linear-gradient(90deg,rgba(103,232,249,.12) 1px,transparent 1px)', backgroundSize: '28px 28px' }} />
        <div className="pointer-events-none absolute -left-20 top-1/2 h-px w-[calc(100%+10rem)] bg-gradient-to-r from-transparent via-cyan-300/20 to-transparent" aria-hidden="true" />
        <canvas ref={fallbackCanvasRef} className={effectiveRenderMode === 'canvas2d' ? 'absolute inset-0 h-full w-full' : 'hidden'} aria-hidden="true" />
        <canvas ref={canvasRef} className={effectiveRenderMode === 'webgl' ? 'pointer-events-none absolute inset-0 h-full w-full' : 'hidden'} aria-hidden="true" />
        <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-start justify-between gap-2">
          <div className="rounded-lg border border-cyan-200/20 bg-[#06101d]/75 px-2.5 py-2 backdrop-blur">
            <div className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-[.18em] text-cyan-100">
              <span className="inline-flex h-2 w-2 rounded-full bg-cyan-200" />
              {model.sourceCount > 0 ? (ar ? 'الإشارات متاحة' : 'Observations available') : (ar ? 'بانتظار البيانات العامة' : 'Waiting for public data')} · {model.piHeartbeatStatus === 'live' ? (ar ? 'متصل' : 'Connected') : model.piHeartbeatStatus === 'stale' ? (ar ? 'متأخر' : 'Delayed') : (ar ? 'غير متاح' : 'Unavailable')}
            </div>
            <p className="mt-1 text-[9px] font-mono text-slate-400">{ar ? 'آخر سجل شبكة' : 'Latest ledger'} {model.piLedgerSequence ?? (ar ? 'غير متاح بعد' : 'not available yet')}</p>
          </div>
          <div className="rounded-lg border border-violet-200/20 bg-[#0b0a1c]/75 px-2.5 py-2 text-right backdrop-blur">
            <p className="text-[9px] font-bold uppercase tracking-[.18em] text-violet-100">{ar ? 'رباعي الأبعاد' : 'NEURAL / 4D'}</p>
            <p className="mt-1 text-[9px] font-mono text-slate-400">{liveLedgerPulseAvailable ? (ar ? 'إيقاع مقاس من سجلات الشبكة' : 'Measured ledger cadence') : (ar ? 'حركة واجهة · ليست نبض الشبكة الرئيسية' : 'Interface motion · not a Mainnet pulse')}</p>
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex items-end justify-between gap-3">
          <div className="max-w-[65%] rounded-lg border border-white/10 bg-[#050811]/75 px-2.5 py-2 backdrop-blur">
            <p className="text-[9px] font-semibold uppercase tracking-[.16em] text-slate-300">{ar ? 'نشاط الخريطة' : 'MAP ACTIVITY'}</p>
            <div className="mt-1.5 h-1.5 w-28 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-cyan-300 shadow-[0_0_12px_rgba(103,232,249,.75)]" style={{ width: Math.round(Math.max(0, Math.min(1, model.mapOutlook.activityIntensity)) * 100) + '%' }} />
            </div>
          </div>
          <span className="rounded-lg border border-emerald-200/15 bg-[#06150f]/75 px-2.5 py-2 text-[9px] font-mono text-emerald-100 backdrop-blur">
            {ar ? 'رصد الشبكة' : 'Network observation'}
          </span>
        </div>
        {effectiveRenderMode === 'unavailable' && <p className="absolute inset-0 z-20 grid place-items-center p-5 text-center text-xs text-slate-400">{ar ? 'العرض البصري غير متاح على هذا الجهاز. بقية المعلومات ما تزال متاحة.' : 'The visual renderer is unavailable on this device. Other information remains available.'}</p>}
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
        <div className="rounded bg-white/[0.04] p-3">
          <p className="text-slate-400">{ar ? 'إشارات موثقة المصدر' : 'Verified observations'}</p>
          <p className="font-bold text-white">{model.sourceCount}</p>
        </div>
        <div className="rounded bg-white/[0.04] p-3">
          <p className="text-slate-400">{ar ? 'اتصال شبكة Pi' : 'Pi Network connection'}</p>
          <p className="font-bold text-cyan-200">{model.piHeartbeatStatus === 'live' ? (ar ? 'متاح' : 'Available') : model.piHeartbeatStatus === 'stale' ? (ar ? 'متأخر' : 'Delayed') : (ar ? 'غير متاح' : 'Unavailable')}</p>
        </div>
        <div className="rounded bg-white/[0.04] p-3">
          <p className="text-slate-400">{ar ? 'إشارات الخريطة خلال 24 ساعة' : 'Map observations in 24h'}</p>
          <p className="font-bold text-cyan-200">{model.mapOutlook.evidenceCount24h ?? (ar ? 'غير متاح بعد' : 'Not available yet')}</p>
        </div>
      </div>
      {phase !== 'ALL' && phaseDetail[phase] ? (
        <div className="mt-3 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.04] p-3" aria-live="polite">
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-cyan-200">{phaseDetail[phase].title}</p>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {phaseDetail[phase].rows.map(([label, value]) => (
              <div key={label} className="flex flex-wrap items-baseline justify-between gap-2 rounded bg-white/[0.03] px-2.5 py-2">
                <span className="text-[11px] text-slate-400">{label}</span>
                <span className="break-all text-xs font-semibold text-slate-100">{value}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <p className="mt-2 text-[10px] leading-5 text-slate-500">
        {ar ? 'اسحب للتدوير · اضغط ربعاً لاختيار مرحلته وبياناته · الأسهم للتدوير · الأرقام 0–4 لاختيار المراحل.' : 'Drag to rotate · tap a quarter to select its phase and data · arrow keys rotate · 0–4 select phases.'}
        {liveLedgerPulseAvailable
          ? (ar ? ' يتبع النبض إيقاع إغلاق سجلات شبكة Pi الرئيسية المقاس؛ والدوران البطيء حركة واجهة. لا يصوّر أيٌّ منهما معاملات فردية. وتوهّج الخريطة يعكس حجم إشارات المصادر فقط، وليس توقعاً.' : ' The pulse follows measured Pi Mainnet ledger-close cadence; the slow rotation is interface animation. Neither depicts individual transactions. The map glow reflects source-observation volume only, not a forecast.')
          : (ar ? ' الدوران والنبض المستمران حركة واجهة لسهولة القراءة فقط؛ ليسا نبضاً مقاساً من الشبكة الرئيسية ولا يصوّران معاملات. عند وصول عيّنات سجلات موثقة يتحول النبض إلى الإيقاع المقاس ويُوسم بذلك. وإعداد تقليل الحركة يوقف الحركة التلقائية مع بقاء السحب ولوحة المفاتيح.' : ' The continuous rotation and pulse are interface animation for readability only; they are not a measured Mainnet pulse and do not depict transactions. When verified ledger samples arrive, the pulse rate switches to the measured cadence and is labelled as such. Reduced-motion settings stop the automatic motion while keeping drag and keyboard control.')}
      </p>
      {model.solutionTrigger && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.04] p-3"><Sparkles className="h-4 w-4 text-cyan-200" /><p className="flex-1 text-xs text-slate-300">{ar ? 'جهّز موجز مراجعة خاصاً من أحدث إشارات الشبكة والخريطة العامة.' : 'Prepare a private review brief from the latest public network and map observations.'}</p><button type="button" onClick={generateSolution} className="rounded bg-cyan-200 px-3 py-2 text-xs font-bold text-slate-950">{ar ? 'تجهيز موجز المراجعة' : 'Prepare review brief'}</button></div>}
    </section>
  );
}
