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
