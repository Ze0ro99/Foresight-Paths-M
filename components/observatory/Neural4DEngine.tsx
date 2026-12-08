'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Layers, Sparkles } from 'lucide-react';
import type { ObservatoryTelemetry } from '@/lib/obsidian/canvas-mapper';
import { exportToObsidianJsonCanvas } from '@/lib/obsidian/canvas-mapper';
import { createNeural4DDraft, deriveNeural4DModel, NEURAL4D_PHASES } from '@/lib/obsidian/neural4d-model.mjs';

type Props = {
  telemetry: ObservatoryTelemetry;
  onGenerateSolution?: (draft: ReturnType<typeof createNeural4DDraft>) => void;
};

const VERTEX_SHADER = `
attribute vec2 aPosition;
attribute vec3 aColor;
attribute float aPhase;
attribute float aStage;
uniform float uTime;
uniform float uPulse;
uniform float uRisk;
uniform float uRotation;
uniform float uPhaseFilter;
varying vec3 vColor;
varying float vAlpha;
varying float vVisible;
void main() {
  float x = aPosition.x * cos(uRotation) - aPosition.y * sin(uRotation);
  float y = aPosition.x * sin(uRotation) + aPosition.y * cos(uRotation);
  gl_Position = vec4(x, y, 0.0, 1.0);
  float pulse = 0.5 + 0.5 * sin(uTime * (0.6 + uPulse) + aPhase * 6.28318);
  gl_PointSize = 2.0 + pulse * (3.0 + uRisk * 4.0);
  vColor = aColor;
  vAlpha = 0.25 + pulse * 0.65;
  vVisible = (uPhaseFilter < 0.0 || abs(aStage - uPhaseFilter) < 0.5) ? 1.0 : 0.0;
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

export default function Neural4DEngine({ telemetry, onGenerateSolution }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [phase, setPhase] = useState('ALL');
  const [rotation, setRotation] = useState(0);
  const model = useMemo(() => deriveNeural4DModel(telemetry), [telemetry]);
  const draft = useMemo(() => createNeural4DDraft(telemetry), [telemetry]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) return;
    const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vertex || !fragment) return;
    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      return;
    }
    gl.useProgram(program);
    const position = gl.getAttribLocation(program, 'aPosition');
    const color = gl.getAttribLocation(program, 'aColor');
    const phaseAttribute = gl.getAttribLocation(program, 'aPhase');
    const stageAttribute = gl.getAttribLocation(program, 'aStage');
    const timeUniform = gl.getUniformLocation(program, 'uTime');
    const pulseUniform = gl.getUniformLocation(program, 'uPulse');
    const riskUniform = gl.getUniformLocation(program, 'uRisk');
    const rotationUniform = gl.getUniformLocation(program, 'uRotation');
    const phaseUniform = gl.getUniformLocation(program, 'uPhaseFilter');
    const buffer = gl.createBuffer();
    if (!buffer) return;

    const phaseColors = [[0.0, 0.88, 1.0], [0.65, 0.35, 0.95], [1.0, 0.62, 0.08], [0.12, 0.82, 0.52]];
    const data: number[] = [];
    const count = model.threadCount;
    for (let i = 0; i < count; i += 1) {
      const stage = i % 4;
      const t = (i / Math.max(1, count - 1));
      const x = -0.88 + t * 1.76;
      const y = (Math.sin(i * 12.9898) * 0.5 + Math.cos(i * 4.1414) * 0.25) * (0.3 + model.risk * 0.5);
      const c = phaseColors[stage];
      data.push(x, y, c[0], c[1], c[2], (i * 0.6180339887) % 1, stage);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    const stride = 7 * Float32Array.BYTES_PER_ELEMENT;
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(color);
    gl.vertexAttribPointer(color, 3, gl.FLOAT, false, stride, 2 * Float32Array.BYTES_PER_ELEMENT);
    gl.enableVertexAttribArray(phaseAttribute);
    gl.vertexAttribPointer(phaseAttribute, 1, gl.FLOAT, false, stride, 5 * Float32Array.BYTES_PER_ELEMENT);
    gl.enableVertexAttribArray(stageAttribute);
    gl.vertexAttribPointer(stageAttribute, 1, gl.FLOAT, false, stride, 6 * Float32Array.BYTES_PER_ELEMENT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.clearColor(0.015, 0.02, 0.04, 0.0);

    let raf = 0;
    let time = 0;
    let lastFrame = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    const animate = (now: number) => {
      raf = window.requestAnimationFrame(animate);
      if (document.hidden || (saveData && now - lastFrame < 1000) || (reducedMotion && time > 0)) return;
      if (now - lastFrame < 1000 / 30) return;
      lastFrame = now;
      time += 0.016;
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(timeUniform, time);
      gl.uniform1f(pulseUniform, model.pulseHz);
      gl.uniform1f(riskUniform, model.risk);
      gl.uniform1f(rotationUniform, rotation);
      gl.uniform1f(phaseUniform, phase === 'ALL' ? -1 : NEURAL4D_PHASES.indexOf(phase));
      gl.drawArrays(gl.POINTS, 0, count);
    };
    raf = window.requestAnimationFrame(animate);
    return () => {
      window.cancelAnimationFrame(raf);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
    };
  }, [model, phase, rotation]);

  const exportCanvas = () => downloadFile('foresight-4d-topology.canvas', JSON.stringify(exportToObsidianJsonCanvas(telemetry), null, 2), 'application/json');
  const exportMarkdown = () => downloadFile('foresight-4d-topology.md', [
    '# Foresight Paths — 4D Neural Engine', '',
    '## Live telemetry snapshot',
    '- Source status: ' + model.dataStatus,
    '- Source timestamp: ' + (model.dataTimestamp || 'unavailable'),
    '- Rnext: ' + (model.risk * 100).toFixed(1) + '% (heuristic)',
    '- Φπ: ' + telemetry.metrics.phiPi.toFixed(3),
    '- Documented / disputed / symbolic: ' + telemetry.metrics.evidenceDocumented + ' / ' + telemetry.metrics.evidenceDisputed + ' / ' + telemetry.metrics.evidenceSymbolic,
    '- Pi SDK connected: ' + telemetry.piNetwork.sdkConnected,
    '- Hermes paired: ' + model.hermesConnected,
    '',
    '## Review boundary',
    '- Visual threads are deterministic render cues, not individual records, causal proof, blockchain transaction pulses, or calibrated probabilities.',
    '- Agent and Soroban outputs are drafts only; no signing, deployment, payment, or automatic action is enabled.',
  ].join('\n'), 'text/markdown;charset=utf-8');

  return (
    <section className="mt-5 overflow-hidden rounded-2xl border border-cyan-300/15 bg-[#050811] p-4" aria-label="4D Neural Engine">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-200"><Layers className="h-4 w-4" /> 4D Neural Engine · Local WebGL</p><h2 className="mt-1 text-base font-bold text-white">Detection → Audit → Investigation → Solutions</h2></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportCanvas} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-200"><Download className="mr-1 inline h-3 w-3" /> .canvas</button>
          <button type="button" onClick={exportMarkdown} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-200"><Download className="mr-1 inline h-3 w-3" /> .md</button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">{['ALL', ...NEURAL4D_PHASES].map((item) => <button key={item} type="button" onClick={() => setPhase(item)} className={'rounded px-2 py-1 text-[10px] ' + (phase === item ? 'bg-cyan-300 text-slate-950' : 'bg-white/5 text-slate-400')}>{item}</button>)}</div>
      <canvas ref={canvasRef} className="mt-3 h-[320px] w-full rounded-lg bg-[radial-gradient(ellipse_at_center,#122033_0%,#04060b_75%)]" role="img" aria-label="WebGL visual map of source-derived 4D flow; threads are illustrative render cues" />
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs md:grid-cols-4">
        <div className="rounded bg-white/[0.04] p-2"><p className="text-slate-400">Verified-source records</p><p className="font-bold text-white">{model.sourceCount}</p></div>
        <div className="rounded bg-white/[0.04] p-2"><p className="text-slate-400">Rnext heuristic</p><p className="font-bold text-rose-200">{(model.risk * 100).toFixed(1)}%</p></div>
        <div className="rounded bg-white/[0.04] p-2"><p className="text-slate-400">Pulse control Φπ (Hz proxy)</p><p className="font-bold text-cyan-200">{model.pulseHz.toFixed(2)}</p></div>
        <div className="rounded bg-white/[0.04] p-2"><p className="text-slate-400">Hermes local boost</p><p className="font-bold text-amber-200">{model.hermesConnected ? 'Paired' : 'Not paired'}</p></div>
      </div>
      <p className="mt-2 text-[10px] leading-5 text-slate-500">T is a visual time animation. Pi ledger heartbeat is not connected unless a verified telemetry source supplies it. Visual density scales within a fixed 72-thread budget; Hermes pairing is read from telemetry only.</p>
      {model.solutionTrigger && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-300/20 bg-amber-300/[0.04] p-3"><Sparkles className="h-4 w-4 text-amber-200" /><p className="flex-1 text-xs text-amber-100">Risk threshold or local Hermes pairing suggests draft-only agent and hash-only Soroban work.</p><button type="button" onClick={() => onGenerateSolution?.(draft)} className="rounded bg-emerald-300 px-3 py-2 text-xs font-bold text-slate-950">Draft Agent & Contract</button></div>}
    </section>
  );
}
