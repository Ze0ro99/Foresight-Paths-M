'use client';

import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';

import { useEffect, useMemo, useRef, useState } from 'react';
import { NASA_GIBS_IMAGERY } from '@/lib/nasa-gibs-imagery.mjs';
import { buildGreatCircleSegments } from '@/lib/map-flow-geometry.mjs';
import { buildAircraftHeadingVectorFeatures } from '@/lib/map/aircraft-heading-vectors.mjs';
import { buildMapPointClusterCollections, MAP_POINT_CLUSTER_GROUPS } from '@/lib/map/map-point-clusters.mjs';
import { planProjectionTransition } from '@/lib/map/map-modes.mjs';
import { useMapExpand } from '@/lib/map/use-map-expand';
import { hasOpenMapTilesVectorSource, WORLD_BOUNDARY_LAYERS } from '@/lib/world-boundary-style.mjs';
import {
  applyTileEvent,
  BASEMAP_LABEL_FONT,
  buildBasemapStyle,
  classifyMapError,
  createTileHealth,
  nextTileRetryDelayMs,
} from '@/lib/map/basemap-style.mjs';
import type {
  AppLocale,
  ChokepointNode,
  GeodesicArc,
  EncryptedMapNode,
  ForecastBranch,
  GlobalSensedSignal,
  LiveEvent,
  SelectedMapItem,
  SubseaCableSpan,
} from '@/lib/types';

export interface AircraftTrafficPoint {
  id: string;
  lat: number;
  lng: number;
  track: number;
  altitudeFt: number | null;
  speedKnots: number | null;
  observedAt: string;
}

export interface VesselTrafficPoint {
  id: string;
  lat: number;
  lng: number;
  courseDeg: number | null;
  headingDeg: number | null;
  speedKnots: number | null;
  navStatus: number | null;
  observedAt: string;
  freshness?: 'live' | 'recent';
  ageMinutes?: number;
}

export interface InspectedMapPoint {
  kind: string;
  title: string;
  detail: string;
  source: string;
  tier: string;
  timestamp: string;
  occurredAt: string;
  observedAt: string;
  url: string;
}

export interface EvidenceMapPoint {
  id: string;
  lat: number;
  lng: number;
  title: string;
  status: 'reported' | 'verified';
  source: string;
  detail: string;
  url?: string | null;
  observedAt?: string;
}

type FeatureKind =
  | 'event'
  | 'forecast'
  | 'signal'
  | 'encrypted_node'
  | 'reported'
  | 'verified'
  | 'chokepoint'
  | 'aircraft'
  | 'vessel';

interface PointProperties {
  id: string;
  kind: FeatureKind;
  title: string;
  detail: string;
  source: string;
  tier: string;
  timestamp: string;
  occurredAt: string;
  observedAt: string;
  url: string;
  selectedKind: string;
  selected: boolean;
  heading: number;
}

interface PointFeature {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: PointProperties;
}

type LineGeometry =
  | { type: 'LineString'; coordinates: [number, number][] }
  | { type: 'MultiLineString'; coordinates: [number, number][][] };

interface LineFeature {
  type: 'Feature';
  geometry: LineGeometry;
  properties: {
    id: string;
    layer: 'cable' | 'trajectory' | 'aircraft-heading';
    name: string;
    status: string;
    horizonMinutes?: number;
    speedEstimated?: boolean;
    capacityTbps?: number;
    highlighted?: boolean;
    distanceKm?: number;
    propagationSpeedKmPerHour?: number;
    fromEventId?: string;
    toEventId?: string;
  };
}

interface FeatureCollection<TFeature> {
  type: 'FeatureCollection';
  features: TFeature[];
}

interface MapLibreEvent {
  error?: unknown;
  sourceId?: string;
  isSourceLoaded?: boolean;
  sourceDataType?: string;
  tile?: unknown;
  features?: Array<{
    properties?: Record<string, unknown>;
    geometry?: { coordinates?: number[] };
  }>;
  lngLat?: { lng: number; lat: number };
  point?: { x: number; y: number };
}

interface GeoJsonSourceLike {
  setData(data: FeatureCollection<PointFeature> | FeatureCollection<LineFeature>): void;
  getClusterExpansionZoom?(
    clusterId: number,
    callback: (error: Error | null, zoom?: number) => void,
  ): void;
}

interface MapLibrePopupLike {
  setLngLat(coordinates: [number, number]): MapLibrePopupLike;
  setDOMContent(element: Node): MapLibrePopupLike;
  addTo(map: MapLibreMapLike): MapLibrePopupLike;
}

interface MapLibreMapLike {
  dragPan?: { enable(): void; disable(): void };
  touchZoomRotate?: { enable(): void; disable(): void };
  doubleClickZoom?: { enable(): void; disable(): void };
  scrollZoom?: { enable(): void; disable(): void };
  queryRenderedFeatures?(
    geometry: [[number, number], [number, number]],
    options?: { layers?: string[] },
  ): Array<{ properties?: Record<string, unknown>; geometry?: { coordinates?: number[] }; layer?: { id?: string } }>;
  project?(lngLat: [number, number]): { x: number; y: number };
  setPaintProperty?(layerId: string, name: string, value: unknown): void;
  setProjection?(projection: { type: 'mercator' | 'globe' }): MapLibreMapLike;
  setSky?(sky: Record<string, unknown> | null): void;
  getZoom?(): number;
  getCenter?(): { lng: number; lat: number };
  setStyle(style: string | Record<string, unknown>): MapLibreMapLike;
  addControl(control: unknown, position?: string): void;
  addSource(id: string, source: Record<string, unknown>): void;
  addLayer(layer: Record<string, unknown>, beforeId?: string): void;
  getStyle(): {
    layers?: Array<{ id: string; type: string }>;
    sources?: Record<string, { type?: string }>;
  };
  getSource(id: string): GeoJsonSourceLike | undefined;
  setLayoutProperty(layerId: string, name: string, value: unknown): void;
  easeTo(options: { center: [number, number]; zoom: number; duration?: number }): void;
  resize(): void;
  on(
    type: string,
    layerOrHandler: string | ((event: MapLibreEvent) => void),
    handler?: (event: MapLibreEvent) => void,
  ): void;
  remove(): void;
}

interface MapLibreRuntime {
  Map: new (options: Record<string, unknown>) => MapLibreMapLike;
  NavigationControl: new (options?: Record<string, unknown>) => unknown;
  ScaleControl: new (options?: Record<string, unknown>) => unknown;
  Popup: new (options?: Record<string, unknown>) => MapLibrePopupLike;
}

declare global {
  interface Window {
    __foresightMapLibre?: MapLibreRuntime;
    __foresightMapLibrePromise?: Promise<MapLibreRuntime>;
  }
}

interface Props {
  locale: AppLocale;
  events: LiveEvent[];
  forecasts: ForecastBranch[];
  geodesicArcs: GeodesicArc[];
  signals: GlobalSensedSignal[];
  selectedItem: SelectedMapItem | null;
  encryptedNodes: EncryptedMapNode[];
  subseaCables: SubseaCableSpan[];
  chokepoints: ChokepointNode[];
  evidencePoints: EvidenceMapPoint[];
  aircraft: AircraftTrafficPoint[];
  showAircraft: boolean;
  vessels: VesselTrafficPoint[];
  showVessels: boolean;
  showSatelliteImagery: boolean;
  showEvents: boolean;
  showSignals: boolean;
  showInfrastructure: boolean;
  showSymbolic: boolean;
  filterMode: 'all' | 'events' | 'forecasts';
  center: [number, number];
  zoom: number;
  onSelectItem: (item: SelectedMapItem) => void;
  onUseClassic: () => void;
  // Phone bottom-sheet inspector: every marker kind (aircraft, vessel,
  // evidence, chokepoint...) reports here instead of a small map popup.
  onInspectPoint?: (point: InspectedMapPoint) => void;
}

const PROJECTION_COPY: Record<AppLocale, {
  showGlobe: string;
  showFlat: string;
  globeAriaLabel: string;
  flatAriaLabel: string;
}> = withLocaleTreeFallback({
  ar: {
    showGlobe: 'الكرة الأرضية',
    showFlat: 'الخريطة المسطحة',
    globeAriaLabel: 'عرض الكرة الأرضية ثلاثية الأبعاد',
    flatAriaLabel: 'العودة إلى الخريطة المسطحة',
  },
  en: {
    showGlobe: 'Earth globe',
    showFlat: 'Flat map',
    globeAriaLabel: 'Switch to the 3D Earth globe',
    flatAriaLabel: 'Switch to the flat map',
  },
  fr: {
    showGlobe: 'Globe terrestre',
    showFlat: 'Carte plane',
    globeAriaLabel: 'Passer au globe terrestre 3D',
    flatAriaLabel: 'Revenir à la carte plane',
  },
  id: {
    showGlobe: 'Bola dunia',
    showFlat: 'Peta datar',
    globeAriaLabel: 'Beralih ke globe bumi 3D',
    flatAriaLabel: 'Beralih ke peta datar',
  },
  vi: {
    showGlobe: 'Địa cầu',
    showFlat: 'Bản đồ phẳng',
    globeAriaLabel: 'Chuyển sang quả địa cầu 3D',
    flatAriaLabel: 'Chuyển về bản đồ phẳng',
  },
  es: {
    showGlobe: 'Globo terráqueo',
    showFlat: 'Mapa plano',
    globeAriaLabel: 'Cambiar al globo terráqueo 3D',
    flatAriaLabel: 'Volver al mapa plano',
  },
  zh: {
    showGlobe: '地球仪',
    showFlat: '平面地图',
    globeAriaLabel: '切换到三维地球',
    flatAriaLabel: '切换回平面地图',
  },
  hi: {
    showGlobe: 'पृथ्वी ग्लोब',
    showFlat: 'समतल मानचित्र',
    globeAriaLabel: '3D पृथ्वी ग्लोब पर जाएँ',
    flatAriaLabel: 'समतल मानचित्र पर वापस जाएँ',
  },
});

// Phase 29d: the basemap style is built locally (buildBasemapStyle) with
// local land geometry, so continents and data points render with zero
// network; OpenFreeMap tiles only enhance. The old remote dark style
// (background rgb(12,12,12)) plus heavy low-zoom tiles was the black map.

function emptyPointCollection(): FeatureCollection<PointFeature> {
  return { type: 'FeatureCollection', features: [] };
}

function emptyLineCollection(): FeatureCollection<LineFeature> {
  return { type: 'FeatureCollection', features: [] };
}

function loadMapLibreRuntime(): Promise<MapLibreRuntime> {
  if (window.__foresightMapLibre) return Promise.resolve(window.__foresightMapLibre);
  if (window.__foresightMapLibrePromise) return window.__foresightMapLibrePromise;

  const pending = new Promise<MapLibreRuntime>((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>('script[data-maplibre-runtime]');
    let timeoutId: number | null = null;
    let pollId: number | null = null;
    const cleanup = () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (pollId !== null) window.clearInterval(pollId);
      script?.removeEventListener('load', onLoad);
      script?.removeEventListener('error', onError);
      window.removeEventListener('foresight-maplibre-ready', onReady);
    };
    const onReady = () => {
      if (!window.__foresightMapLibre) return;
      cleanup();
      resolve(window.__foresightMapLibre);
    };
    const onLoad = () => {
      // The module script's load event can fire before its top-level
      // await finishes importing MapLibre, so the global may not exist
      // yet. Rejecting here dropped every first phone load onto the
      // classic map; wait for the ready event / poll instead, bounded
      // by the same overall timeout below.
      onReady();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Unable to load the MapLibre runtime.'));
    };

    if (!script) {
      script = document.createElement('script');
      script.type = 'module';
      script.src = '/maplibre-runtime.js';
      script.dataset.maplibreRuntime = 'true';
    }

    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError, { once: true });
    window.addEventListener('foresight-maplibre-ready', onReady);
    pollId = window.setInterval(onReady, 100);
    timeoutId = window.setTimeout(() => {
      cleanup();
      reject(new Error('Timed out while loading the MapLibre runtime.'));
    }, 15_000);
    if (!script.isConnected) document.head.appendChild(script);
  });

  window.__foresightMapLibrePromise = pending;
  void pending.catch(() => {
    if (window.__foresightMapLibrePromise === pending) {
      delete window.__foresightMapLibrePromise;
    }
    document.querySelector('script[data-maplibre-runtime]')?.remove();
  });
  return pending;
}

function ensureMapLibreCss() {
  if (document.querySelector('link[data-maplibre-css]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  // Vendored stylesheet first (same pinned build as the runtime); the
  // CDN copies are only fallbacks. Without this CSS the canvas loses
  // touch-action:none and pinch turns into page zoom.
  link.href = '/vendor/maplibre-gl-6.20.0.css';
  link.dataset.maplibreCss = 'true';
  link.addEventListener('error', () => {
    if (link.dataset.maplibreCssFallback === 'cdn') return;
    if (link.dataset.maplibreCssFallback === 'true') {
      link.dataset.maplibreCssFallback = 'cdn';
      link.href = 'https://cdn.jsdelivr.net/npm/maplibre-gl@6.20.0/dist/maplibre-gl.css';
      return;
    }
    link.dataset.maplibreCssFallback = 'true';
    link.href = 'https://unpkg.com/maplibre-gl@6.20.0/dist/maplibre-gl.css';
  });
  document.head.appendChild(link);
}

function safeExternalUrl(value: string): string | null {
  try {
    const url = new URL(value, window.location.origin);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export default function MapLibreCanvas({
  locale,
  events,
  forecasts,
  geodesicArcs,
  signals,
  selectedItem,
  encryptedNodes,
  subseaCables,
  chokepoints,
  evidencePoints,
  aircraft,
  showAircraft,
  vessels,
  showVessels,
  showSatelliteImagery,
  showEvents,
  showSignals,
  showInfrastructure,
  showSymbolic,
  filterMode,
  center,
  zoom,
  onSelectItem,
  onUseClassic,
  onInspectPoint,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMapLike | null>(null);
  const onSelectItemRef = useRef(onSelectItem);
  const onInspectPointRef = useRef(onInspectPoint);
  const onUseClassicRef = useRef(onUseClassic);
  const localeRef = useRef(locale);
  const pointsRef = useRef<FeatureCollection<PointFeature>>(emptyPointCollection());
  const linesRef = useRef<FeatureCollection<LineFeature>>(emptyLineCollection());
  const trajectoryLinesRef = useRef<FeatureCollection<LineFeature>>(emptyLineCollection());
  const satelliteImageryRef = useRef(showSatelliteImagery);
  const hasLoadedRef = useRef(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [tileWarning, setTileWarning] = useState(false);
  const [countryBoundaryStatus, setCountryBoundaryStatus] = useState<'ready' | 'fallback'>('fallback');
  const [projectionMode, setProjectionMode] = useState<'mercator' | 'globe'>('mercator');
  const projectionModeRef = useRef<'mercator' | 'globe'>('mercator');
  const [projectionWarning, setProjectionWarning] = useState(false);
  const [projectionTransitioning, setProjectionTransitioning] = useState(false);
  const projectionTimersRef = useRef<number[]>([]);
  const { rootRef, expanded, expandState, toggleExpand } = useMapExpand(() => {
    mapRef.current?.resize();
  });

  useEffect(() => () => {
    projectionTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    projectionTimersRef.current = [];
  }, []);
  const projectionCopy = PROJECTION_COPY[locale];
  const ar = locale === 'ar';

  const selectProjection = (nextProjection: 'mercator' | 'globe') => {
    const map = mapRef.current;
    if (!map?.setProjection || status !== 'ready' || projectionTransitioning) {
      if (nextProjection !== projectionMode) setProjectionWarning(true);
      return;
    }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const plan = planProjectionTransition({
      current: projectionMode,
      next: nextProjection,
      reducedMotion,
      currentZoom: map.getZoom?.(),
    });
    if (!plan.changed) return;

    const applyProjection = () => {
      try {
        map.setProjection?.({ type: nextProjection });
        // A soft atmosphere rim makes the ball read as a globe; guarded
        // because older runtimes may not expose the sky API.
        try {
          map.setSky?.(nextProjection === 'globe'
            ? { 'sky-color': '#0B1E3A', 'horizon-color': '#38BDF8', 'fog-color': '#06101D', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.4 }
            : null);
        } catch { /* projection already applied; sky is cosmetic */ }
        const centerNow = map.getCenter?.();
        if (centerNow && typeof plan.targetZoom === 'number') {
          map.easeTo({
            center: [centerNow.lng, centerNow.lat],
            zoom: plan.targetZoom,
            duration: plan.cameraDurationMs,
          });
        }
        setProjectionMode(nextProjection);
        projectionModeRef.current = nextProjection;
        setProjectionWarning(false);
      } catch {
        setProjectionWarning(true);
      }
    };

    if (!plan.animate) {
      applyProjection();
      return;
    }
    // Brief fade/scale crossfade around the projection swap so flat <->
    // globe feels continuous instead of a hard cut; the camera eases to a
    // globe-readable zoom at the same time.
    setProjectionTransitioning(true);
    projectionTimersRef.current.push(window.setTimeout(() => {
      applyProjection();
      projectionTimersRef.current.push(window.setTimeout(() => {
        setProjectionTransitioning(false);
      }, plan.fadeMs));
    }, plan.fadeMs));
  };

  const points = useMemo<FeatureCollection<PointFeature>>(() => {
    const features: PointFeature[] = [];
    const pushPoint = (
      id: string,
      kind: FeatureKind,
      lat: number,
      lng: number,
      title: string,
      detail: string,
      source: string,
      tier: string,
      timestamp = '',
      url = '',
      selectedKind = '',
      heading = 0,
      occurredAt = '',
      observedAt = '',
    ) => {
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [lng, lat] },
        properties: {
          id,
          kind,
          title,
          detail,
          source,
          tier,
          timestamp,
          occurredAt: occurredAt || (kind === 'event' || kind === 'signal' ? timestamp : ''),
          observedAt: observedAt || (kind === 'event' || kind === 'signal' ? '' : timestamp),
          url,
          selectedKind,
          selected: Boolean(selectedKind && selectedItem?.kind === selectedKind && selectedItem.id === id),
          heading,
        },
      });
    };

    if (showEvents) {
      if (filterMode === 'all' || filterMode === 'events') {
        events.forEach((event) => pushPoint(
          event.id,
          'event',
          event.coordinates.lat,
          event.coordinates.lng,
          event.title,
          event.summary,
          event.sourceName || 'Source not recorded',
          event.epistemicTier || 'not_recorded',
          event.timestamp,
          event.sourceUrl || '',
          'event',
          0,
          event.timestamp,
          event.observedAt || '',
        ));
      }
      if (filterMode === 'all' || filterMode === 'forecasts') {
        forecasts.forEach((forecast) => pushPoint(
          forecast.id,
          'forecast',
          forecast.projectedCoords.lat,
          forecast.projectedCoords.lng,
          forecast.title,
          forecast.triggerCondition,
          'Scenario model — not an observed event',
          'speculative',
          '',
          '',
          'forecast',
        ));
      }
    }

    if (showSignals) {
      signals.forEach((signal) => pushPoint(
        signal.id,
        'signal',
        signal.lat,
        signal.lng,
        signal.title,
        signal.locationName + ' · ' + signal.severityLabel,
        signal.source,
        signal.epistemicTier,
        signal.observedAtIso || signal.occurredAtIso || signal.publishedAtIso,
        signal.url || '',
        'global_signal',
        0,
        signal.occurredAtIso || signal.publishedAtIso,
        signal.observedAtIso || '',
      ));
    }

    if (showSymbolic) {
      encryptedNodes.forEach((node) => pushPoint(
        node.id,
        'encrypted_node',
        node.lat,
        node.lng,
        node.titleEn,
        'Interpretive layer only. ' + node.verifiedInfraFactAr,
        node.mapSource,
        node.epistemicTier,
        '',
        '',
        'encrypted_node',
      ));
    }

    if (showInfrastructure) {
      chokepoints.forEach((node) => pushPoint(
        node.id,
        'chokepoint',
        node.lat,
        node.lng,
        node.nameEn,
        'Maritime reference point · ' + node.status,
        'Maritime reference layer',
        'reference',
      ));
    }

    evidencePoints.forEach((point) => pushPoint(
      point.id,
      point.status,
      point.lat,
      point.lng,
      point.title,
      point.detail,
      point.source,
      point.status === 'verified' ? 'source_match' : 'reported_not_verified',
      point.observedAt || '',
      point.url || '',
      '',
    ));

    if (showAircraft) {
      aircraft.forEach((point) => {
        const detail = [
          point.altitudeFt === null ? null : `${Math.round(point.altitudeFt).toLocaleString()} ft`,
          point.speedKnots === null ? null : `${Math.round(point.speedKnots)} kt`,
          `${Math.round(point.track)}°`,
        ].filter(Boolean).join(' · ');
        pushPoint(
          point.id,
          'aircraft',
          point.lat,
          point.lng,
          locale === 'ar' ? 'طائرة مرصودة عبر ADS-B' : 'Aircraft observed via ADS-B',
          detail,
          'ADS-B.lol · public feed',
          'public_transponder_observation',
          point.observedAt,
          '',
          '',
          point.track,
        );
      });
    }

    if (showVessels) {
      const navStatusLabel = (status: number | null) => {
        if (status === null) return null;
        const labels: Record<number, [string, string]> = {
          0: ['Underway using engine', 'مبحرة بالمحرك'],
          1: ['At anchor', 'راسية'],
          2: ['Not under command', 'غير خاضعة للقيادة'],
          3: ['Restricted manoeuvrability', 'محدودة المناورة'],
          5: ['Moored', 'مربوطة بالميناء'],
          6: ['Aground', 'جانحة'],
          7: ['Engaged in fishing', 'تمارس الصيد'],
          8: ['Underway sailing', 'مبحرة شراعياً'],
        };
        const label = labels[status];
        return label ? label[locale === 'ar' ? 1 : 0] : null;
      };
      vessels.forEach((point) => {
        const direction = point.headingDeg ?? point.courseDeg;
        const detail = [
          point.speedKnots === null ? null : `${point.speedKnots.toFixed(1)} kt`,
          point.courseDeg === null ? null : `${Math.round(point.courseDeg)}°`,
          navStatusLabel(point.navStatus),
          point.freshness === 'recent'
            ? (locale === 'ar' ? `آخر رصد قبل ${point.ageMinutes ?? '?'} دقيقة` : `last seen ${point.ageMinutes ?? '?'} min ago`)
            : null,
        ].filter(Boolean).join(' · ');
        pushPoint(
          point.id,
          'vessel',
          point.lat,
          point.lng,
          locale === 'ar' ? 'سفينة مرصودة عبر AIS (البلطيق)' : 'Vessel observed via AIS (Baltic)',
          detail,
          'Digitraffic · CC BY 4.0',
          'public_transponder_observation',
          point.observedAt,
          '',
          '',
          direction ?? 0,
        );
      });
    }

    return { type: 'FeatureCollection', features };
  }, [
    events,
    forecasts,
    signals,
    encryptedNodes,
    chokepoints,
    evidencePoints,
    aircraft,
    showAircraft,
    vessels,
    showVessels,
    locale,
    showEvents,
    showSignals,
    showInfrastructure,
    showSymbolic,
    filterMode,
    selectedItem,
  ]);

  const lines = useMemo<FeatureCollection<LineFeature>>(() => ({
    type: 'FeatureCollection',
    features: [
      // Short, two-minute ADS-B heading projections are visual indicators only;
      // they are not filed airline routes, ETAs or predicted destinations.
      ...(showAircraft ? buildAircraftHeadingVectorFeatures(aircraft) as LineFeature[] : []),
      ...(showInfrastructure ? subseaCables.map((cable) => ({
        type: 'Feature' as const,
        geometry: {
          type: 'LineString' as const,
          coordinates: [
            [cable.from.lng, cable.from.lat] as [number, number],
            [cable.to.lng, cable.to.lat] as [number, number],
          ],
        },
        properties: {
          id: cable.id,
          layer: 'cable' as const,
          name: cable.name,
          status: cable.status,
          capacityTbps: cable.capacityTbps,
        },
      })) : []),
    ],
  }), [subseaCables, showInfrastructure, aircraft, showAircraft]);

  const trajectoryLines = useMemo<FeatureCollection<LineFeature>>(() => {
    const features: LineFeature[] = [];
    if (showEvents && (filterMode === 'all' || filterMode === 'events')) {
      for (const arc of geodesicArcs) {
        const segments = buildGreatCircleSegments(arc.fromCoords, arc.toCoords, 36) as [number, number][][];
        if (!segments.length) continue;
        const geometry: LineGeometry = segments.length === 1
          ? { type: 'LineString', coordinates: segments[0] }
          : { type: 'MultiLineString', coordinates: segments };
        features.push({
          type: 'Feature',
          geometry,
          properties: {
            id: arc.id,
            layer: 'trajectory',
            name: 'Parent-to-child event relationship',
            status: arc.highlighted ? 'selected' : 'observed',
            highlighted: arc.highlighted,
            distanceKm: arc.distanceKm,
            propagationSpeedKmPerHour: arc.propagationSpeedKmPerHour,
            fromEventId: arc.fromEventId,
            toEventId: arc.toEventId,
          },
        });
      }
    }
    return { type: 'FeatureCollection', features };
  }, [geodesicArcs, showEvents, filterMode]);

  useEffect(() => {
    onSelectItemRef.current = onSelectItem;
    onInspectPointRef.current = onInspectPoint;
    onUseClassicRef.current = onUseClassic;
    localeRef.current = locale;
    pointsRef.current = points;
    linesRef.current = lines;
    trajectoryLinesRef.current = trajectoryLines;
    satelliteImageryRef.current = showSatelliteImagery;
  }, [onSelectItem, onInspectPoint, onUseClassic, locale, points, lines, trajectoryLines, showSatelliteImagery]);

  useEffect(() => {
    let disposed = false;
    let map: MapLibreMapLike | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let tileRetryTimeout: number | null = null;
    let tileHealth = createTileHealth();
    const mapStartedAtMs = Date.now();
    const handleMapResize = () => {
      if (!disposed && map && containerRef.current?.isConnected) map.resize();
    };
    hasLoadedRef.current = false;
    let startupTimeout: number | null = window.setTimeout(() => {
      if (!disposed && !hasLoadedRef.current) {
        setStatus('error');
        onUseClassicRef.current();
      }
    }, 25_000);

    ensureMapLibreCss();
    loadMapLibreRuntime()
      .then((runtime) => {
        if (disposed || !containerRef.current) return;

        map = new runtime.Map({
          container: containerRef.current,
          // Local-first inline style: visible ocean + local continents
          // render instantly; OpenFreeMap tiles only enhance (phase29d).
          style: buildBasemapStyle(localeRef.current),
          center,
          zoom,
          minZoom: 1,
          maxZoom: 18,
          // Cooperative gestures were the root cause of the dead phone
          // map: one-finger pan was blocked behind an overlay and pinch
          // fought the page. This map owns its viewport, so one finger
          // pans and two fingers pinch-zoom everywhere; page scroll
          // outside the map is untouched.
          cooperativeGestures: false,
          // Cap render resolution so the globe stays smooth on phones.
          pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
          attributionControl: { compact: true },
        });
        mapRef.current = map;
        // Belt and braces: explicitly enable every touch/mouse gesture
        // handler in case a runtime default changes.
        try {
          map.dragPan?.enable();
          map.touchZoomRotate?.enable();
          map.doubleClickZoom?.enable();
          map.scrollZoom?.enable();
        } catch { /* handlers are enabled by default; never block load */ }
        // Runtime loading has its own bounded CDN retry window. Once the map
        // instance exists, give the primary and fallback styles a fresh window.
        if (startupTimeout !== null) window.clearTimeout(startupTimeout);
        startupTimeout = window.setTimeout(() => {
          if (!disposed && !hasLoadedRef.current) {
            setStatus('error');
            onUseClassicRef.current();
          }
        }, 25_000);
        // Bounded, quiet tile retry: if no enhancement tile has arrived
        // within the delay (slow 4G / provider hiccup), re-apply the
        // same local-first style to re-request tiles. Local continents
        // and data points stay visible throughout; after the retry
        // budget the map simply remains in its honest local mode.
        const scheduleTileRetry = () => {
          const delay = nextTileRetryDelayMs(tileHealth, Date.now() - mapStartedAtMs);
          if (delay === null || disposed) return;
          tileRetryTimeout = window.setTimeout(() => {
            if (disposed || !map) return;
            if (tileHealth.tileSuccesses > 0) return;
            tileHealth = applyTileEvent(tileHealth, { type: 'retry' });
            try {
              map.setStyle(buildBasemapStyle(localeRef.current));
            } catch { /* local map remains usable without tiles */ }
            scheduleTileRetry();
          }, Math.max(delay, 250));
        };
        scheduleTileRetry();
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(handleMapResize);
          resizeObserver.observe(containerRef.current);
        }
        window.addEventListener('resize', handleMapResize, { passive: true });
        document.addEventListener('fullscreenchange', handleMapResize);
        map.on('error', (event) => {
          // Only real tile/source failures raise the tile warning;
          // glyph/sprite hiccups must not (they caused a permanent
          // warning before). The warning clears on tile success/idle.
          if (classifyMapError(event) !== 'tile') return;
          tileHealth = applyTileEvent(tileHealth, { type: 'tile-error' });
          setTileWarning(tileHealth.warning);
        });
        map.on('sourcedata', (event) => {
          if (event.sourceId !== 'openmaptiles') return;
          // Require an actual tile, not just TileJSON metadata.
          if (!event.tile) return;
          tileHealth = applyTileEvent(tileHealth, { type: 'tile-success' });
          setTileWarning(tileHealth.warning);
          setCountryBoundaryStatus('ready');
        });
        map.on('idle', () => {
          tileHealth = applyTileEvent(tileHealth, { type: 'idle' });
          setTileWarning(tileHealth.warning);
        });
        map.addControl(new runtime.NavigationControl({ visualizePitch: true }), 'top-right');
        // No MapLibre FullscreenControl: it duplicated the labelled
        // expand button below, was a tiny unlabelled target on phones,
        // and silently did nothing where element fullscreen is refused.
        // The custom expand button (Fullscreen API + CSS fallback) is
        // the single, clear control.
        map.addControl(new runtime.ScaleControl({ unit: 'metric' }), 'bottom-left');

        map.on('style.load', () => {
          if (disposed || !map) return;
          // Inline local style: style.load fires without any network, so
          // events/aircraft/vessels draw even if every tile fails. This
          // handler also re-runs after a bounded tile retry re-applies
          // the style, reinstalling overlays idempotently.
          hasLoadedRef.current = true;
          // A tile retry re-applies the style, which resets projection;
          // restore the user's globe choice so it never silently flips.
          if (projectionModeRef.current === 'globe') {
            try { map.setProjection?.({ type: 'globe' }); } catch { /* flat remains usable */ }
          }
          try {
            // style.load means the vector style and its style resources have
          // initialized. It does not require every visible raster/vector tile
          // to have succeeded, so partial tile-provider outages stay visible
          // as a warning rather than forcing the whole map into classic mode.
          // NASA GIBS provides public satellite imagery. Place it beneath map labels
          // and above the vector basemap so labels and Foresight evidence remain legible.
          const activeStyle = map.getStyle();
          const firstSymbolLayer = activeStyle.layers?.find((layer) => layer.type === 'symbol')?.id;

          // Strengthen admin-0 borders worldwide and reveal admin subdivisions
          // where the OpenMapTiles source provides them. Natural Earth is used
          // at low zoom; OSM administrative lines are available at higher zoom.
          if (map.getSource('fp-map-points')) {
            // Overlays already installed for this style instance.
            setStatus('ready');
            return;
          }
          if (hasOpenMapTilesVectorSource(activeStyle)) {
            for (const boundaryLayer of WORLD_BOUNDARY_LAYERS) {
              map.addLayer(boundaryLayer as Record<string, unknown>, firstSymbolLayer);
            }
            // 'ready' only once tiles actually arrive (sourcedata);
            // until then local continent/Africa borders are what shows.
            if (tileHealth.tileSuccesses === 0) setCountryBoundaryStatus('fallback');
          } else {
            setCountryBoundaryStatus('fallback');
          }

          map.addSource('fp-nasa-satellite-imagery', {
            type: 'raster',
            tiles: [NASA_GIBS_IMAGERY.tileUrl],
            tileSize: NASA_GIBS_IMAGERY.tileSize,
            minzoom: NASA_GIBS_IMAGERY.minZoom,
            maxzoom: NASA_GIBS_IMAGERY.maxZoom,
            attribution: NASA_GIBS_IMAGERY.attribution,
          });
          map.addLayer({
            id: 'fp-nasa-satellite-imagery',
            type: 'raster',
            source: 'fp-nasa-satellite-imagery',
            layout: { visibility: satelliteImageryRef.current ? 'visible' : 'none' },
            paint: {
              'raster-opacity': 0.84,
              'raster-fade-duration': 250,
            },
          }, firstSymbolLayer);

          map.addSource('fp-event-trajectories', {
            type: 'geojson',
            data: trajectoryLinesRef.current,
          });
          map.addLayer({
            id: 'fp-event-trajectories-glow',
            type: 'line',
            source: 'fp-event-trajectories',
            filter: ['==', ['get', 'layer'], 'trajectory'],
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': ['case', ['boolean', ['get', 'highlighted'], false], '#FB7185', '#38BDF8'],
              'line-width': ['case', ['boolean', ['get', 'highlighted'], false], 9, 6],
              'line-blur': 3.5,
              'line-opacity': ['case', ['boolean', ['get', 'highlighted'], false], 0.3, 0.18],
            },
          }, firstSymbolLayer);
          map.addLayer({
            id: 'fp-event-trajectories-core',
            type: 'line',
            source: 'fp-event-trajectories',
            filter: ['==', ['get', 'layer'], 'trajectory'],
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': ['case', ['boolean', ['get', 'highlighted'], false], '#FDA4AF', '#7DD3FC'],
              'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.9, 4, 1.6, 8, 2.5],
              'line-dasharray': [2.4, 1.4],
              'line-opacity': ['case', ['boolean', ['get', 'highlighted'], false], 0.92, 0.48],
            },
          }, firstSymbolLayer);

          // Keep base markers unclustered. Each category gets its own
          // GeoJSON cluster source so counts cannot mix events, traffic, or infra.
          map.addSource('fp-map-points', {
            type: 'geojson',
            data: pointsRef.current,
            cluster: false,
          });
          const initialPointClusters = buildMapPointClusterCollections(pointsRef.current);
          for (const group of MAP_POINT_CLUSTER_GROUPS) {
            const sourceId = `fp-point-cluster-${group.id}`;
            map.addSource(sourceId, {
              type: 'geojson',
              data: initialPointClusters[group.id],
              cluster: true,
              clusterMaxZoom: 4,
              clusterRadius: 46,
            });
            map.addLayer({
              id: `fp-point-clusters-glow-${group.id}`,
              type: 'circle',
              source: sourceId,
              filter: ['has', 'point_count'],
              paint: {
                'circle-color': group.color,
                'circle-radius': ['step', ['get', 'point_count'], 22, 25, 28, 100, 36],
                'circle-blur': 2,
                'circle-opacity': 0.18,
              },
            });
            map.addLayer({
              id: `fp-point-clusters-${group.id}`,
              type: 'circle',
              source: sourceId,
              filter: ['has', 'point_count'],
              paint: {
                'circle-color': group.color,
                'circle-radius': ['step', ['get', 'point_count'], 13, 25, 17, 100, 22],
                'circle-stroke-color': '#E2E8F0',
                'circle-stroke-width': 1.25,
                'circle-opacity': 0.94,
              },
            });
            map.addLayer({
              id: `fp-point-cluster-count-${group.id}`,
              type: 'symbol',
              source: sourceId,
              filter: ['has', 'point_count'],
              layout: {
                'text-field': ['get', 'point_count_abbreviated'],
                'text-font': [BASEMAP_LABEL_FONT],
                'text-size': 11,
              },
              paint: { 'text-color': '#FFFFFF', 'text-halo-color': '#0F172A', 'text-halo-width': 1 },
            });
          }
          // Live pulse ring around observed-event/signal markers. Radius
          // and opacity are animated by a throttled rAF effect that
          // respects prefers-reduced-motion and pauses when hidden.
          map.addLayer({
            id: 'fp-map-points-pulse',
            type: 'circle',
            source: 'fp-map-points',
            filter: ['all',
              ['>=', ['zoom'], 5],
              ['match', ['get', 'kind'], ['event', 'signal', 'verified', 'reported'], true, false],
            ],
            paint: {
              'circle-color': [
                'match',
                ['get', 'kind'],
                'verified', '#22D3EE',
                'reported', '#F59E0B',
                'event', '#FB7185',
                'signal', '#FBBF24',
                '#CBD5E1',
              ],
              'circle-radius': 14,
              'circle-opacity': 0.18,
              'circle-stroke-color': [
                'match',
                ['get', 'kind'],
                'verified', '#22D3EE',
                'reported', '#F59E0B',
                'event', '#FB7185',
                'signal', '#FBBF24',
                '#CBD5E1',
              ],
              'circle-stroke-width': 1.4,
              'circle-stroke-opacity': 0.55,
            },
          });
          map.addLayer({
            id: 'fp-map-points-glow',
            type: 'circle',
            source: 'fp-map-points',
            filter: ['>=', ['zoom'], 5],
            paint: {
              'circle-color': [
                'match',
                ['get', 'kind'],
                'verified', '#22D3EE',
                'reported', '#F59E0B',
                'event', '#FB7185',
                'signal', '#FBBF24',
                'forecast', '#C084FC',
                'encrypted_node', '#A78BFA',
                'chokepoint', '#F97316',
                'aircraft', '#38BDF8',
                'vessel', '#2DD4BF',
                '#CBD5E1',
              ],
              'circle-radius': [
                'case',
                ['boolean', ['get', 'selected'], false], 17,
                ['match', ['get', 'kind'], 'signal', 12, 'event', 12, 'chokepoint', 11, 'aircraft', 11, 'vessel', 11, 9],
              ],
              'circle-blur': 2.1,
              'circle-opacity': ['case', ['boolean', ['get', 'selected'], false], 0.38, 0.2],
            },
          });
          map.addLayer({
            id: 'fp-map-points',
            type: 'circle',
            source: 'fp-map-points',
            filter: ['>=', ['zoom'], 5],
            paint: {
              'circle-color': [
                'match',
                ['get', 'kind'],
                'verified', '#22D3EE',
                'reported', '#F59E0B',
                'event', '#FB7185',
                'signal', '#FBBF24',
                'forecast', '#C084FC',
                'encrypted_node', '#A78BFA',
                'chokepoint', '#F97316',
                'aircraft', '#38BDF8',
                'vessel', '#2DD4BF',
                '#CBD5E1',
              ],
              'circle-radius': [
                'case',
                ['boolean', ['get', 'selected'], false], 7.5,
                ['match', ['get', 'kind'], 'verified', 5.5, 'reported', 5.5, 'chokepoint', 5.2, 'aircraft', 7, 'vessel', 7, 5],
              ],
              'circle-stroke-color': [
                'case',
                ['boolean', ['get', 'selected'], false],
                '#FFFFFF',
                '#07111F',
              ],
              'circle-stroke-width': ['case', ['boolean', ['get', 'selected'], false], 2.4, 1.45],
              'circle-opacity': 0.98,
            },
          });

          map.addLayer({
            id: 'fp-aircraft-symbols',
            type: 'symbol',
            source: 'fp-map-points',
            filter: ['all', ['>=', ['zoom'], 5], ['==', ['get', 'kind'], 'aircraft']],
            layout: {
              'text-field': '✈',
              'text-font': [BASEMAP_LABEL_FONT],
              'text-size': ['interpolate', ['linear'], ['zoom'], 1, 10, 5, 15, 8, 19],
              'text-rotate': ['get', 'heading'],
              'text-rotation-alignment': 'map',
              'text-allow-overlap': true,
              'text-ignore-placement': true,
            },
            paint: {
              'text-color': '#BAE6FD',
              'text-halo-color': '#082F49',
              'text-halo-width': 1.7,
            },
          });

          map.addLayer({
            id: 'fp-vessel-symbols',
            type: 'symbol',
            source: 'fp-map-points',
            filter: ['all', ['>=', ['zoom'], 5], ['==', ['get', 'kind'], 'vessel']],
            layout: {
              'text-field': '▲',
              'text-font': [BASEMAP_LABEL_FONT],
              'text-size': ['interpolate', ['linear'], ['zoom'], 1, 8, 5, 12, 8, 16],
              'text-rotate': ['get', 'heading'],
              'text-rotation-alignment': 'map',
              'text-allow-overlap': true,
              'text-ignore-placement': true,
            },
            paint: {
              'text-color': '#99F6E4',
              'text-halo-color': '#042F2E',
              'text-halo-width': 1.7,
            },
          });

          map.addSource('fp-cable-lines', { type: 'geojson', data: linesRef.current });
          map.addLayer({
            id: 'fp-cable-lines-glow',
            type: 'line',
            source: 'fp-cable-lines',
            filter: ['!=', ['get', 'layer'], 'aircraft-heading'],
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': ['match', ['get', 'status'], 'elevated_watch', '#F59E0B', '#22D3EE'],
              'line-width': 5,
              'line-blur': 2.4,
              'line-opacity': 0.16,
            },
          }, firstSymbolLayer);
          map.addLayer({
            id: 'fp-cable-lines',
            type: 'line',
            source: 'fp-cable-lines',
            filter: ['!=', ['get', 'layer'], 'aircraft-heading'],
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': ['match', ['get', 'status'], 'elevated_watch', '#FBBF24', '#67E8F9'],
              'line-width': 1.25,
              'line-dasharray': [2, 1.6],
              'line-opacity': 0.72,
            },
          }, firstSymbolLayer);
          map.addLayer({
            id: 'fp-aircraft-heading-glow',
            type: 'line',
            source: 'fp-cable-lines',
            filter: ['==', ['get', 'layer'], 'aircraft-heading'],
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': '#38BDF8',
              'line-width': 3.6,
              'line-blur': 1.8,
              'line-opacity': 0.28,
            },
          }, firstSymbolLayer);
          map.addLayer({
            id: 'fp-aircraft-heading-core',
            type: 'line',
            source: 'fp-cable-lines',
            filter: ['==', ['get', 'layer'], 'aircraft-heading'],
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': '#7DD3FC',
              'line-width': 1.35,
              'line-dasharray': [1.2, 1],
              'line-opacity': 0.92,
            },
          }, firstSymbolLayer);

          // One tap handler with a 24px tolerance box: marker circles are
          // only ~10px wide, so exact-pixel layer clicks missed most
          // phone taps. The nearest feature inside the box wins.
          map.on('click', (event) => {
            if (!map || !event.point) return;
            const tolerance = 24;
            let features: Array<{ properties?: Record<string, unknown>; geometry?: { coordinates?: number[] }; layer?: { id?: string } }> = [];
            try {
              features = map.queryRenderedFeatures?.(
                [
                  [event.point.x - tolerance, event.point.y - tolerance],
                  [event.point.x + tolerance, event.point.y + tolerance],
                ],
                {
                  layers: [
                    ...MAP_POINT_CLUSTER_GROUPS.flatMap((group) => [
                      `fp-point-clusters-${group.id}`,
                      `fp-point-cluster-count-${group.id}`,
                    ]),
                    'fp-map-points',
                  ],
                },
              ) ?? [];
            } catch {
              features = [];
            }
            if (!features.length) return;
            const nearest = features
              .map((feature) => {
                const coords = feature.geometry?.coordinates;
                let distance = Number.POSITIVE_INFINITY;
                if (coords && coords.length >= 2 && map?.project) {
                  try {
                    const projected = map.project([Number(coords[0]), Number(coords[1])]);
                    distance = Math.hypot(projected.x - event.point!.x, projected.y - event.point!.y);
                  } catch { /* keep Infinity; first feature still usable */ }
                }
                return { feature, distance };
              })
              .sort((a, b) => a.distance - b.distance)[0]?.feature;
            if (!nearest) return;
            const properties = nearest.properties;
            if (!properties) return;

            const clusterLayerId = String(nearest.layer?.id || '');
            const clusterGroup = MAP_POINT_CLUSTER_GROUPS.find((group) =>
              clusterLayerId === `fp-point-clusters-${group.id}`
              || clusterLayerId === `fp-point-cluster-count-${group.id}`,
            );
            if (clusterGroup || properties.cluster_id !== undefined) {
              const coordinates = nearest.geometry?.coordinates;
              const clusterId = Number(properties.cluster_id);
              if (!clusterGroup || !Number.isFinite(clusterId) || !coordinates || coordinates.length < 2) return;
              const clusterSourceId = `fp-point-cluster-${clusterGroup.id}`;
              map?.getSource(clusterSourceId)?.getClusterExpansionZoom?.(
                clusterId,
                (error, nextZoom) => {
                  if (!error && typeof nextZoom === 'number') {
                    map?.easeTo({
                      center: [Number(coordinates[0]), Number(coordinates[1])],
                      zoom: nextZoom,
                      duration: 450,
                    });
                  }
                },
              );
              return;
            }

            const kind = String(properties.kind || '');
            const selectedKind = String(properties.selectedKind || '');
            const id = String(properties.id || '');
            if (id && selectedKind === 'event') onSelectItemRef.current({ kind: 'event', id });
            if (id && selectedKind === 'forecast') onSelectItemRef.current({ kind: 'forecast', id });
            if (id && selectedKind === 'global_signal') onSelectItemRef.current({ kind: 'global_signal', id });
            if (id && selectedKind === 'encrypted_node') onSelectItemRef.current({ kind: 'encrypted_node', id });

            // On phones the details open in a bottom sheet (handled by
            // the parent) for every marker kind; a small anchored popup
            // is clipped by the screen edge and its close target is tiny.
            const phoneSheet = typeof window !== 'undefined'
              && window.matchMedia('(max-width: 767px)').matches
              && Boolean(onInspectPointRef.current);
            if (phoneSheet) {
              onInspectPointRef.current?.({
                kind,
                title: String(properties.title || 'Map feature'),
                detail: String(properties.detail || ''),
                source: String(properties.source || ''),
                tier: String(properties.tier || ''),
                timestamp: String(properties.timestamp || ''),
                occurredAt: String(properties.occurredAt || ''),
                observedAt: String(properties.observedAt || ''),
                url: String(properties.url || ''),
              });
              return;
            }

            const popupArabic = localeRef.current === 'ar';
            const content = document.createElement('div');
            content.dir = popupArabic ? 'rtl' : 'ltr';
            content.style.maxWidth = '260px';
            content.style.color = '#0F172A';
            content.style.fontSize = '12px';

            const heading = document.createElement('strong');
            heading.textContent = String(properties.title || 'Map feature');
            heading.style.display = 'block';
            heading.style.marginBottom = '6px';
            content.appendChild(heading);

            const rows = [
              [popupArabic ? 'التصنيف' : 'Layer', kind],
              [popupArabic ? 'المصدر' : 'Source', String(properties.source || 'Not recorded')],
              [popupArabic ? 'التحقق' : 'Evidence tier', String(properties.tier || 'Not recorded')],
              [popupArabic ? 'التفاصيل' : 'Details', String(properties.detail || '')],
              [popupArabic ? 'وقت الوقوع' : 'Occurred time', String(properties.occurredAt || '')],
              [popupArabic ? 'وقت الرصد' : 'Observed / captured time', String(properties.observedAt || '')],
            ];
            rows.forEach(([label, value]) => {
              if (!value) return;
              const row = document.createElement('p');
              row.style.margin = '3px 0';
              row.textContent = label + ': ' + value;
              content.appendChild(row);
            });

            const sourceUrl = safeExternalUrl(String(properties.url || ''));
            if (sourceUrl) {
              const link = document.createElement('a');
              link.href = sourceUrl;
              link.target = '_blank';
              link.rel = 'noopener noreferrer';
              link.textContent = popupArabic ? 'فتح سجل المصدر' : 'Open source record';
              link.style.display = 'inline-block';
              link.style.marginTop = '6px';
              link.style.color = '#0E7490';
              content.appendChild(link);
            }

            if (map && event.lngLat) {
              new runtime.Popup({ closeButton: true, maxWidth: '300px' })
                .setLngLat([event.lngLat.lng, event.lngLat.lat])
                .setDOMContent(content)
                .addTo(map);
            }
          });

          map.on('click', 'fp-event-trajectories-core', (event) => {
            const properties = event.features?.[0]?.properties;
            const toEventId = String(properties?.toEventId || '');
            if (toEventId) onSelectItemRef.current({ kind: 'event', id: toEventId });
          });

          map.on('mouseenter', 'fp-event-trajectories-core', () => {
            if (map && containerRef.current) containerRef.current.style.cursor = 'pointer';
          });
          map.on('mouseleave', 'fp-event-trajectories-core', () => {
            if (containerRef.current) containerRef.current.style.cursor = '';
          });

          map.on('mouseenter', 'fp-map-points', () => {
            if (map && containerRef.current) containerRef.current.style.cursor = 'pointer';
          });
          map.on('mouseleave', 'fp-map-points', () => {
            if (containerRef.current) containerRef.current.style.cursor = '';
          });
          } catch {
            // The public vector basemap remains useful even if an optional
            // Foresight overlay fails to install. Keep MapLibre visible and
            // report the partial map state instead of switching maps blindly.
            setTileWarning(true);
            setCountryBoundaryStatus('fallback');
          } finally {
            if (startupTimeout !== null) {
              window.clearTimeout(startupTimeout);
              startupTimeout = null;
            }
            setStatus('ready');
          }
        });
      })
      .catch((error: unknown) => {
        if (startupTimeout !== null) {
          window.clearTimeout(startupTimeout);
          startupTimeout = null;
        }
        if (!disposed) {
          // Keep the failure reason in the console for support; the user
          // simply gets the classic map instead of a blank panel.
          console.warn('[Foresight map] vector engine unavailable, using classic map:', error);
          setStatus('error');
          onUseClassicRef.current();
        }
      });

    return () => {
      disposed = true;
      if (startupTimeout !== null) window.clearTimeout(startupTimeout);
      if (tileRetryTimeout !== null) window.clearTimeout(tileRetryTimeout);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleMapResize);
      document.removeEventListener('fullscreenchange', handleMapResize);
      hasLoadedRef.current = false;
      mapRef.current = null;
      map?.remove();
    };
  // Map initialization is deliberately one-shot; data and camera updates are handled below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (status !== 'ready') return;
    mapRef.current?.setLayoutProperty(
      'fp-nasa-satellite-imagery',
      'visibility',
      showSatelliteImagery ? 'visible' : 'none',
    );
  }, [showSatelliteImagery, status]);

  // Animated live pulse: throttled rAF, paused while the tab is hidden,
  // static ring under prefers-reduced-motion. One paint update per frame
  // for one layer keeps phone GPUs idle.
  useEffect(() => {
    if (status !== 'ready') return;
    const map = mapRef.current;
    if (!map?.setPaintProperty) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      try {
        map.setPaintProperty('fp-map-points-pulse', 'circle-radius', 14);
        map.setPaintProperty('fp-map-points-pulse', 'circle-opacity', 0.16);
        map.setPaintProperty('fp-map-points-pulse', 'circle-stroke-opacity', 0.5);
      } catch { /* layer may not exist after a style fallback */ }
      return;
    }
    let frame = 0;
    let lastPaint = 0;
    const tick = (now: number) => {
      frame = window.requestAnimationFrame(tick);
      if (document.visibilityState !== 'visible') return;
      if (now - lastPaint < 33) return;
      lastPaint = now;
      const phase = (now % 1800) / 1800;
      try {
        map.setPaintProperty?.('fp-map-points-pulse', 'circle-radius', 10 + phase * 18);
        map.setPaintProperty?.('fp-map-points-pulse', 'circle-opacity', 0.22 * (1 - phase));
        map.setPaintProperty?.('fp-map-points-pulse', 'circle-stroke-opacity', 0.6 * (1 - phase));
      } catch { /* style swapped mid-frame; next frame retries */ }
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [status]);

  useEffect(() => {
    const map = mapRef.current;
    map?.getSource('fp-map-points')?.setData(points);
    if (!map) return;
    const clusters = buildMapPointClusterCollections(points);
    for (const group of MAP_POINT_CLUSTER_GROUPS) {
      map.getSource(`fp-point-cluster-${group.id}`)?.setData(clusters[group.id]);
    }
  }, [points, status]);

  useEffect(() => {
    mapRef.current?.getSource('fp-cable-lines')?.setData(lines);
  }, [lines, status]);

  useEffect(() => {
    mapRef.current?.getSource('fp-event-trajectories')?.setData(trajectoryLines);
  }, [trajectoryLines, status]);

  useEffect(() => {
    mapRef.current?.easeTo({ center, zoom, duration: 650 });
  }, [center, zoom]);

  const statusText = status === 'loading'
    ? (ar ? 'جارٍ تحميل محرك الخريطة...' : 'Loading vector map engine…')
    : status === 'error'
      ? (ar ? 'تعذر تحميل MapLibre أو إنشاء سياق WebGL.' : 'MapLibre could not load or initialize WebGL.')
      : (ar ? 'خريطة موقف عالمية داكنة وتفاعلية' : 'Dark interactive global situation map');

  return (
    <div
      ref={rootRef}
      data-testid="maplibre-situation-map"
      data-expanded={expandState}
      className={`fp-maplibre-fullscreen-root absolute inset-0 z-[1] overflow-hidden bg-[#06101D] ${expandState === 'pseudo' ? 'fp-map-expanded' : ''}`}
      dir="ltr"
    >
      <div
        ref={containerRef}
        className="absolute inset-0 h-full w-full touch-none"
        style={{
          opacity: projectionTransitioning ? 0.35 : 1,
          transform: projectionTransitioning ? 'scale(0.985)' : 'scale(1)',
          transition: 'opacity 180ms ease, transform 180ms ease',
        }}
        aria-label={ar ? 'الخريطة الجغرافية التفاعلية' : 'Interactive geospatial map'}
      />
      <div className={`pointer-events-none absolute left-3 top-16 z-10 max-w-[min(72vw,340px)] sm:top-3 ${status === 'ready' && !tileWarning ? 'max-sm:hidden' : ''} rounded-xl border border-cyan-200/15 bg-[#06101D]/88 px-3 py-2.5 text-[11px] text-slate-100 shadow-[0_10px_40px_rgba(2,8,23,0.42)] backdrop-blur-xl`}>
        <div className="font-semibold">{statusText}</div>
        <div className="mt-1 text-[10px] text-slate-400 max-sm:hidden">
          OpenFreeMap · OpenMapTiles · OpenStreetMap · Natural Earth
        </div>
        {countryBoundaryStatus === 'ready' && (
          <div className="mt-1 text-[10px] text-cyan-100 max-sm:hidden">
            {ar
              ? 'حدود دول عالمية · تقسيمات إدارية عند التقريب · المناطق المتنازع عليها بخط متقطع'
              : 'Global country borders · local subdivisions on zoom · disputed lines dashed'}
          </div>
        )}
        {countryBoundaryStatus === 'fallback' && status === 'ready' && (
          <div className="mt-1 text-[10px] text-amber-200 max-sm:hidden">
            {ar ? 'الحدود المحلية ظاهرة؛ حدود الدول التفصيلية تظهر عند وصول تفاصيل الخريطة.' : 'Local borders shown; detailed country borders appear when map details arrive.'}
          </div>
        )}
        {showSatelliteImagery && (
          <div className="mt-1 text-[10px] text-emerald-200 max-sm:hidden">
            NASA GIBS · Terra/MODIS · latest available scene
          </div>
        )}
        {tileWarning && status === 'ready' && (
          <div role="status" className="mt-1 text-amber-200">
            {ar ? 'تفاصيل الخريطة لم تصل بعد؛ القارات والحدود المحلية والنقاط ظاهرة، وتُعاد المحاولة تلقائياً.' : 'Map details have not arrived yet; continents, local borders and points are shown, retrying automatically.'}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => void toggleExpand()}
        aria-pressed={expanded}
        aria-label={expanded
          ? (ar ? 'إغلاق ملء الشاشة والعودة إلى الخريطة' : 'Close full screen and return to the map')
          : (ar ? 'توسيع الخريطة ملء الشاشة' : 'Expand map to full screen')}
        data-testid="map-expand-toggle"
        className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 z-20 inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-cyan-200/25 bg-[#07131B]/95 px-3 py-2 text-[12px] font-semibold text-cyan-50 shadow-xl backdrop-blur transition hover:border-cyan-200/60 hover:bg-[#0C2430] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200 sm:bottom-16"
      >
        {expanded
          ? (ar ? '✕ إغلاق' : '✕ Close')
          : (ar ? '⛶ توسيع الخريطة' : '⛶ Expand map')}
      </button>
      <div
          role="group"
          aria-label={ar ? 'شكل الخريطة' : 'Map shape'}
          data-map-status={status}
          className={`absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] right-3 z-20 flex items-center gap-0.5 rounded-xl border border-cyan-200/25 bg-[#07131B]/95 p-0.5 shadow-xl backdrop-blur sm:bottom-16 ${status === 'ready' ? '' : 'opacity-70'}`}
        >
          <button
            type="button"
            onClick={() => selectProjection('mercator')}
            aria-pressed={projectionMode === 'mercator'}
            aria-label={projectionCopy.flatAriaLabel}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 py-2 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200 ${
              projectionMode === 'mercator' ? 'bg-cyan-700 text-white' : 'text-cyan-50 hover:bg-[#0C2430]'
            }`}
          >
            {projectionCopy.showFlat}
          </button>
          <button
            type="button"
            onClick={() => selectProjection('globe')}
            aria-pressed={projectionMode === 'globe'}
            aria-label={projectionCopy.globeAriaLabel}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 py-2 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200 ${
              projectionMode === 'globe' ? 'bg-cyan-700 text-white' : 'text-cyan-50 hover:bg-[#0C2430]'
            }`}
          >
            {projectionCopy.showGlobe}
          </button>
      </div>

      {projectionWarning && (
        <div role="status" className="pointer-events-none absolute bottom-16 right-3 z-20 sm:bottom-28 max-w-[min(82vw,300px)] rounded-lg border border-amber-300/25 bg-[#17130A]/95 px-3 py-2 text-[10px] text-amber-100 shadow-lg">
          {ar ? 'تعذر تغيير إسقاط الخريطة؛ بقي العرض الحالي كما هو.' : 'The requested map projection is unavailable; the current view was kept.'}
        </div>
      )}

      {status === 'loading' && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#07070B]/30">
          <div className="rounded-lg border border-cyan-400/20 bg-[#07131B]/95 px-4 py-3 text-xs text-cyan-100">
            {ar ? 'يتم تهيئة محرك MapLibre...' : 'Initializing MapLibre…'}
          </div>
        </div>
      )}

      {status === 'error' && (
        <div role="alert" className="absolute inset-x-4 top-16 z-20 mx-auto max-w-md rounded-xl border border-amber-400/30 bg-[#101124]/95 p-4 text-center text-xs text-slate-100 shadow-2xl">
          <p>{ar ? 'تم الإبقاء على الخريطة الأصلية كخيار آمن.' : 'The original map remains available as a safe fallback.'}</p>
          <button type="button" onClick={onUseClassic} className="mt-3 inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-cyan-300/40 bg-cyan-950/70 px-3 py-2 font-semibold text-cyan-100 hover:bg-cyan-900">
            {ar ? 'العودة إلى الخريطة الأصلية' : 'Return to classic map'}
          </button>
        </div>
      )}

      <div aria-label={ar ? 'مفتاح طبقات الخريطة' : 'Map layer legend'} className="pointer-events-none absolute bottom-3 left-3 z-10 hidden max-w-[min(94%,720px)] flex-nowrap gap-x-3 gap-y-1.5 overflow-x-auto sm:flex sm:flex-wrap rounded-xl border border-white/10 bg-[#06101D]/90 px-3 py-2.5 text-[9px] text-slate-200 shadow-[0_10px_40px_rgba(2,8,23,0.42)] backdrop-blur-xl">
        <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_8px_#67E8F9]" />{ar ? 'مطابقة مصدرية' : 'Source match'}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_#FBBF24]" />{ar ? 'موقع مبلغ عنه' : 'Reported place'}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-rose-400 shadow-[0_0_8px_#FB7185]" />{ar ? 'حدث مرصود' : 'Observed event'}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-violet-400 shadow-[0_0_8px_#C084FC]" />{ar ? 'فرع سيناريو' : 'Scenario branch'}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-[2px] w-4 rounded bg-sky-300 shadow-[0_0_7px_#38BDF8]" />{ar ? 'ارتباط حدث (ليس سببية)' : 'Event relation (not causality)'}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-[2px] w-4 border-t border-dashed border-amber-300" />{ar ? 'نقاط ربط كابل بحري' : 'Subsea cable endpoints'}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-[2px] w-4 bg-cyan-300/70" />{ar ? 'حدود الدول' : 'Country borders'}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-[2px] w-4 border-t border-dashed border-amber-300/70" />{ar ? 'حدود متنازع عليها' : 'Disputed boundaries'}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rotate-45 bg-sky-200 shadow-[0_0_8px_#BAE6FD]" />{ar ? 'طائرة ADS-B' : 'ADS-B aircraft'}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-[2px] w-4 bg-sky-200/80" />{ar ? 'إسقاط اتجاه دقيقتين (ليس مساراً مودعاً)' : '2-min heading projection (not a filed route)'}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-orange-300 shadow-[0_0_8px_#FDBA74]" />{ar ? 'نقطة اختناق' : 'Chokepoint'}</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rotate-45 bg-teal-300 shadow-[0_0_8px_#2DD4BF]" />{ar ? 'سفينة AIS (فنلندا/البلطيق فقط)' : 'AIS vessel (Finnish/Baltic waters only)'}</span>
      </div>
    </div>
  );
}
