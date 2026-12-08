'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  buildDeterministicEventAnalysis,
  buildTrajectoryGraph,
  computePiTrajectoryMetrics,
  computePlatformImpactMatrix,
  computeScenarioProbabilities,
  generateNextForecasts,
} from '@/lib/trajectory-engine';
import { localizeEvent } from '@/lib/i18n';
import { SEMIOTIC_MARKERS, SEED_EVENTS } from '@/lib/seed-data';
import type { AppLocale, EventDraftInput, LiveEvent } from '@/lib/types';
import RiskAgentGeneratorView from './RiskAgentGeneratorView';
import VisualPathBuilder from './VisualPathBuilder';
import { STUDIO_COPY } from '@/lib/studio-i18n';
import type { Neural4DSolutionDraft } from '@/components/observatory/Neural4DEngine';

function readText(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim().slice(0, 800)
    : fallback;
}

function readNumber(
  value: unknown,
  minimum: number,
  maximum: number,
  fallback: number,
): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(maximum, Math.max(minimum, value))
    : fallback;
}

export default function AgentContractStudioPortal({
  locale,
}: {
  locale: AppLocale;
}) {
  const copy = STUDIO_COPY[locale];
  const [events, setEvents] = useState<LiveEvent[]>(() => SEED_EVENTS.slice(0, 4));
  const [selectedEventId, setSelectedEventId] = useState<string | null>(
    () => SEED_EVENTS[3]?.id ?? SEED_EVENTS[0]?.id ?? null,
  );
  const [isStreaming, setIsStreaming] = useState(false);
  const [isSimulatingAi, setIsSimulatingAi] = useState(false);
  const [error, setError] = useState('');
  const [neuralDraft, setNeuralDraft] = useState<Neural4DSolutionDraft | null>(null);

  useEffect(() => {
    const readDraft = () => {
      try {
        const raw = window.sessionStorage.getItem('foresight.neural4d.solution-draft.v1');
        if (!raw) return;
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (
          parsed.schema !== 'foresight.neural4d.solution-draft.v1' ||
          parsed.executionBoundary !== 'draft_only' ||
          typeof parsed.timestamp !== 'string' ||
          typeof parsed.triggerMetric !== 'string' ||
          typeof parsed.recommendedAgent !== 'string' ||
          typeof parsed.sorobanContractType !== 'string' ||
          typeof parsed.agentBlueprintMarkdown !== 'string' ||
          typeof parsed.sorobanContractSpecMarkdown !== 'string'
        ) return;
        setNeuralDraft({
          schema: 'foresight.neural4d.solution-draft.v1',
          timestamp: parsed.timestamp.slice(0, 40),
          triggerMetric: parsed.triggerMetric.slice(0, 160),
          recommendedAgent: parsed.recommendedAgent.slice(0, 140),
          sorobanContractType: parsed.sorobanContractType.slice(0, 180),
          readinessIndex: typeof parsed.readinessIndex === 'number' && Number.isFinite(parsed.readinessIndex)
            ? Math.max(0, Math.min(100, parsed.readinessIndex))
            : 0,
          hermesBoosted: parsed.hermesBoosted === true,
          piMainnetContext: typeof parsed.piMainnetContext === 'string' ? parsed.piMainnetContext.slice(0, 180) : 'Unavailable',
          agentBlueprintMarkdown: parsed.agentBlueprintMarkdown.slice(0, 5000),
          sorobanContractSpecMarkdown: parsed.sorobanContractSpecMarkdown.slice(0, 5000),
          executionBoundary: 'draft_only',
        });
      } catch {
        // Ignore malformed local drafts; do not send them to a server.
      }
    };
    window.requestAnimationFrame(readDraft);
    window.addEventListener('foresight:neural4d-draft', readDraft);
    window.addEventListener('storage', readDraft);
    return () => {
      window.removeEventListener('foresight:neural4d-draft', readDraft);
      window.removeEventListener('storage', readDraft);
    };
  }, []);

  const clearNeuralDraft = () => {
    try { window.sessionStorage.removeItem('foresight.neural4d.solution-draft.v1'); } catch { /* local storage may be unavailable */ }
    setNeuralDraft(null);
  };

  const localizedEvents = useMemo(
    () => events.map((event) => localizeEvent(event, locale)),
    [events, locale],
  );
  const probabilities = useMemo(
    () => computeScenarioProbabilities(localizedEvents),
    [localizedEvents],
  );
  const mathMetrics = useMemo(
    () =>
      computePiTrajectoryMetrics(
        localizedEvents,
        SEMIOTIC_MARKERS,
        probabilities,
        locale,
      ),
    [localizedEvents, probabilities, locale],
  );
  const forecasts = useMemo(
    () => generateNextForecasts(localizedEvents, probabilities, mathMetrics, locale),
    [localizedEvents, probabilities, mathMetrics, locale],
  );
  const graph = useMemo(
    () => buildTrajectoryGraph(localizedEvents, selectedEventId, forecasts, locale),
    [localizedEvents, selectedEventId, forecasts, locale],
  );
  const platformMatrix = useMemo(
    () => computePlatformImpactMatrix(localizedEvents, locale),
    [localizedEvents, locale],
  );
  const remainingSeedEvents = useMemo(
    () => SEED_EVENTS.filter((seed) => !events.some((event) => event.id === seed.id)),
    [events],
  );

  useEffect(() => {
    if (!isStreaming) return;

    const timer = window.setInterval(() => {
      setEvents((current) => {
        const nextSeed = SEED_EVENTS.find(
          (seed) => !current.some((event) => event.id === seed.id),
        );
        if (!nextSeed) {
          setIsStreaming(false);
          return current;
        }
        setSelectedEventId(nextSeed.id);
        return [...current, nextSeed];
      });
    }, 3200);

    return () => window.clearInterval(timer);
  }, [isStreaming]);

  const handleStepForward = () => {
    const nextSeed = remainingSeedEvents[0];
    if (!nextSeed) return;
    setEvents((current) => [...current, nextSeed]);
    setSelectedEventId(nextSeed.id);
  };

  const handleResetTimeline = () => {
    const initialEvents = SEED_EVENTS.slice(0, 3);
    setIsStreaming(false);
    setEvents(initialEvents);
    setSelectedEventId(initialEvents[initialEvents.length - 1]?.id ?? null);
    setError('');
  };

  const handleSimulateAiEvent = async () => {
    setError('');
    setIsSimulatingAi(true);

    try {
      const response = await fetch('/api/analyze-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'simulate_next',
          locale,
          contextEvents: localizedEvents,
          mathMetrics,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        note?: string;
        mode?: string;
        analysis?: Record<string, unknown>;
        analysisQuality?: LiveEvent['aiAnalysisQuality'];
      };

      if (!response.ok || !payload.analysis) {
        throw new Error(copy.forecastFailed);
      }
      if (payload.mode === 'deterministic_fallback') {
        setError(payload.note || copy.forecastFailed);
        return;
      }

      const analysis = payload.analysis;
      const rawCoordinates =
        analysis.coordinates && typeof analysis.coordinates === 'object'
          ? (analysis.coordinates as Record<string, unknown>)
          : {};
      const lastEvent = localizedEvents[localizedEvents.length - 1];

      const draft: EventDraftInput = {
        title: readText(analysis.title, copy.fallbackTitle),
        summary: readText(analysis.summary, copy.fallbackSummary),
        sector: 'finance',
        track: 'contagion',
        threatMechanism: 'algo_contagion',
        platformLayer: 'financial_hft',
        city: readText(rawCoordinates.city, copy.unverifiedLocation),
        lat: readNumber(rawCoordinates.lat, -90, 90, 35.6762),
        lng: readNumber(rawCoordinates.lng, -180, 180, 139.6503),
        sourceName: copy.modelSource,
        reliabilityGrade: 'D4',
        spofNode: readText(analysis.spofNode, copy.unverifiedProjection),
        parentEventId: lastEvent?.id ?? null,
        marketImpactBps: readNumber(analysis.marketImpactBps, 0, 5000, 0),
        latencySpikeMs: readNumber(analysis.latencySpikeMs, 0, 10000, 0),
        disinfoVelocity: readNumber(analysis.disinfoVelocity, 0, 100, 0),
      };

      const nextEvent = buildDeterministicEventAnalysis(
        draft,
        events.length + 1,
        (lastEvent?.elapsedMinutes ?? 0) + 18,
        locale,
      );
      const enriched: LiveEvent = {
        ...nextEvent,
        title: readText(analysis.title, nextEvent.title),
        summary: readText(analysis.summary, nextEvent.summary),
        technicalDetails: readText(analysis.technicalDetails, nextEvent.technicalDetails),
        sourceName: draft.sourceName,
        reliabilityGrade: 'D4',
        spofNode: draft.spofNode,
        coordinates: {
          ...nextEvent.coordinates,
          lat: draft.lat ?? nextEvent.coordinates.lat,
          lng: draft.lng ?? nextEvent.coordinates.lng,
          city: draft.city ?? nextEvent.coordinates.city,
        },
        aiAnalyzed: true,
        aiAnalysisQuality: payload.analysisQuality,
      };

      setEvents((current) => [...current, enriched]);
      setSelectedEventId(enriched.id);
    } catch {
      setError(copy.analysisFailed);
    } finally {
      setIsSimulatingAi(false);
    }
  };

  return (
    <>
      {neuralDraft && (
        <section aria-labelledby="neural4d-studio-draft" className="mb-5 rounded-xl border border-emerald-300/25 bg-emerald-300/[0.045] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-200">4D Neural Engine · Local hand-off</p>
              <h2 id="neural4d-studio-draft" className="mt-1 text-sm font-bold text-white">
                {locale === 'ar' ? 'مسودة توصية واردة من المرصد' : 'Observatory recommendation draft'}
              </h2>
              <p className="mt-1 text-[10px] text-slate-400">{neuralDraft.triggerMetric} · {new Date(neuralDraft.timestamp).toLocaleString(locale)}</p>
            </div>
            <button type="button" onClick={clearNeuralDraft} className="rounded-md border border-white/15 px-3 py-1.5 text-[10px] font-semibold text-slate-300 hover:bg-white/[0.06]">
              {locale === 'ar' ? 'إغلاق المسودة' : 'Dismiss draft'}
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-white/10 bg-black/20 p-3">
              <p className="text-[10px] text-slate-400">{locale === 'ar' ? 'الوكيل المقترح' : 'Suggested agent'}</p>
              <p className="mt-1 text-xs font-semibold text-white">{neuralDraft.recommendedAgent}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/20 p-3">
              <p className="text-[10px] text-slate-400">{locale === 'ar' ? 'تصور عقد Soroban' : 'Soroban contract concept'}</p>
              <p className="mt-1 text-xs font-semibold text-white">{neuralDraft.sorobanContractType}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[10px] text-slate-400">
            <span>{locale === 'ar' ? 'مؤشر الجاهزية الاستدلالي' : 'Heuristic readiness'}: {neuralDraft.readinessIndex}/100</span>
            <span>{neuralDraft.hermesBoosted ? 'Hermes paired' : 'Hermes pairing not verified'}</span>
            <span>{neuralDraft.piMainnetContext}</span>
          </div>
          <p className="mt-3 rounded-md border border-amber-300/15 bg-amber-300/[0.04] p-2 text-[10px] leading-5 text-amber-100/90">
            {locale === 'ar'
              ? 'هذه مسودة محلية لتوجيه التصميم فقط. راجع الأدلة والفرضيات، وعدّل المواصفات قبل الحفظ أو الاستخدام؛ لا يوجد توقيع أو نشر أو تنفيذ تلقائي.'
              : 'This is a local design brief only. Review the evidence and hypotheses and edit the specification before saving or use; no signing, deployment or automatic execution occurs.'}
          </p>
          <div className="mt-3 grid gap-2 md:grid-cols-2">
            <details className="rounded-lg border border-white/10 bg-black/20 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-emerald-100">{locale === 'ar' ? 'مخطط الوكيل' : 'Agent blueprint'}</summary>
              <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-[10px] leading-5 text-slate-300">{neuralDraft.agentBlueprintMarkdown}</pre>
            </details>
            <details className="rounded-lg border border-white/10 bg-black/20 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-emerald-100">{locale === 'ar' ? 'مواصفات عقد Soroban' : 'Soroban contract specification'}</summary>
              <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-[10px] leading-5 text-slate-300">{neuralDraft.sorobanContractSpecMarkdown}</pre>
            </details>
          </div>
        </section>
      )}
      {error && (
        <p role="alert" className="mb-4 rounded-lg border border-rose-400/30 bg-rose-950/20 p-3 text-sm text-rose-200">
          {error}
        </p>
      )}
      <VisualPathBuilder locale={locale} />
      <RiskAgentGeneratorView
        locale={locale}
        events={localizedEvents}
        graph={graph}
        probabilities={probabilities}
        mathMetrics={mathMetrics}
        forecasts={forecasts}
        platformMatrix={platformMatrix}
        selectedEventId={selectedEventId}
        onSelectEventOnMap={setSelectedEventId}
        isStreaming={isStreaming}
        onToggleStream={() => setIsStreaming((value) => !value)}
        onStepForward={handleStepForward}
        onResetTimeline={handleResetTimeline}
        onSimulateAiEvent={() => void handleSimulateAiEvent()}
        isSimulatingAi={isSimulatingAi}
        hasMoreSeedEvents={remainingSeedEvents.length > 0}
      />
    </>
  );
}
