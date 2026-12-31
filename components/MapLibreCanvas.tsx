'use client';

import { withLocaleTreeFallback } from '@/lib/locale-fallback.mjs';

import { useEffect, useMemo, useRef, useState } from 'react';
import { NASA_GIBS_IMAGERY } from '@/lib/nasa-gibs-imagery.mjs';
import { buildGreatCircleSegments } from '@/lib/map-flow-geometry.mjs';
import { buildAircraftHeadingVectorFeatures } from '@/lib/map/aircraft-heading-vectors.mjs';
import { planProjectionTransition } from '@/lib/map/map-modes.mjs';
import { hasOpenMapTilesVectorSource, WORLD_BOUNDARY_LAYERS } from '@/lib/world-boundary-style.mjs';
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
  sourceDataType?: string;
  tile?: unknown;
  features?: Array<{
    properties?: Record<string, unknown>;
    geometry?: { coordinates?: number[] };
  }>;
  lngLat?: { lng: number; lat: number };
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
  cooperativeGestures?: { enable(): void; disable(): void; isEnabled?(): boolean };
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
  FullscreenControl: new (options?: Record<string, unknown>) => unknown;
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

const FALLBACK_VECTOR_STYLE_URL = 'https://demotiles.maplibre.org/style.json';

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
    const cleanup = () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      script?.removeEventListener('load', onLoad);
      script?.removeEventListener('error', onError);
    };
    const onLoad = () => {
      cleanup();
      if (window.__foresightMapLibre) resolve(window.__foresightMapLibre);
      else reject(new Error('MapLibre runtime loaded without exposing its module.'));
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

    script.addEventListener('load', onLoad, { once: true });
    script.addEventListener('error', onError, { once: true });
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
  link.href = 'https://unpkg.com/maplibre-gl@6.20.0/dist/maplibre-gl.css';
  link.dataset.maplibreCss = 'true';
  link.addEventListener('error', () => {
    if (link.dataset.maplibreCssFallback === 'true') return;
    link.dataset.maplibreCssFallback = 'true';
    link.href = 'https://cdn.jsdelivr.net/npm/maplibre-gl@6.20.0/dist/maplibre-gl.css';
  }, { once: true });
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
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMapLike | null>(null);
  const onSelectItemRef = useRef(onSelectItem);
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
  const [projectionWarning, setProjectionWarning] = useState(false);
  const [projectionTransitioning, setProjectionTransitioning] = useState(false);
  const projectionTimersRef = useRef<number[]>([]);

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
          '',
          'event',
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
    onUseClassicRef.current = onUseClassic;
    localeRef.current = locale;
    pointsRef.current = points;
    linesRef.current = lines;
    trajectoryLinesRef.current = trajectoryLines;
    satelliteImageryRef.current = showSatelliteImagery;
  }, [onSelectItem, onUseClassic, locale, points, lines, trajectoryLines, showSatelliteImagery]);

  useEffect(() => {
    let disposed = false;
    let map: MapLibreMapLike | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let styleFallbackTimeout: number | null = null;
    const handleMapResize = () => {
      if (!disposed && map && containerRef.current?.isConnected) map.resize();
      // One-finger pan/pinch must work in fullscreen/expanded mode; the
      // cooperative (two-finger) guard only protects page scroll when embedded.
      try {
        if (document.fullscreenElement) map?.cooperativeGestures?.disable();
        else map?.cooperativeGestures?.enable();
      } catch { /* older runtimes without the handler keep embedded behaviour */ }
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
          style: 'https://tiles.openfreemap.org/styles/dark',
          center,
          zoom,
          minZoom: 1,
          maxZoom: 18,
          cooperativeGestures: true,
          // Cap render resolution so the globe stays smooth on phones.
          pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
          attributionControl: { compact: true },
        });
        mapRef.current = map;
        // Runtime loading has its own bounded CDN retry window. Once the map
        // instance exists, give the primary and fallback styles a fresh window.
        if (startupTimeout !== null) window.clearTimeout(startupTimeout);
        startupTimeout = window.setTimeout(() => {
          if (!disposed && !hasLoadedRef.current) {
            setStatus('error');
            onUseClassicRef.current();
          }
        }, 25_000);
        styleFallbackTimeout = window.setTimeout(() => {
          if (disposed || hasLoadedRef.current || !map) return;
          // A slow or unavailable OpenFreeMap style should not leave the
          // vector map blank; use MapLibre's public demo vector style instead.
          setTileWarning(true);
          try {
            map.setStyle(FALLBACK_VECTOR_STYLE_URL);
          } catch {
            // The existing startup watchdog still selects the classic map.
          }
        }, 8_000);
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(handleMapResize);
          resizeObserver.observe(containerRef.current);
        }
        window.addEventListener('resize', handleMapResize, { passive: true });
        document.addEventListener('fullscreenchange', handleMapResize);
        map.on('error', () => {
          // MapLibre error events include recoverable tile, glyph and sprite
          // failures. Keep the base map mounted and surface partial coverage.
          // The startup watchdog handles a genuinely stalled style load.
          setTileWarning(true);
        });
        map.addControl(new runtime.NavigationControl({ visualizePitch: true }), 'top-right');
        map.addControl(new runtime.FullscreenControl({ container: containerRef.current.parentElement ?? undefined }), 'top-right');
        map.addControl(new runtime.ScaleControl({ unit: 'metric' }), 'bottom-left');

        map.on('style.load', () => {
          if (disposed || !map || hasLoadedRef.current) return;
          hasLoadedRef.current = true;
          if (styleFallbackTimeout !== null) {
            window.clearTimeout(styleFallbackTimeout);
            styleFallbackTimeout = null;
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
          if (hasOpenMapTilesVectorSource(activeStyle)) {
            for (const boundaryLayer of WORLD_BOUNDARY_LAYERS) {
              map.addLayer(boundaryLayer as Record<string, unknown>, firstSymbolLayer);
            }
            setCountryBoundaryStatus('ready');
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

          map.addSource('fp-map-points', {
            type: 'geojson',
            data: pointsRef.current,
            cluster: true,
            clusterMaxZoom: 5,
            clusterRadius: 46,
          });
          map.addLayer({
            id: 'fp-map-clusters-glow',
            type: 'circle',
            source: 'fp-map-points',
            filter: ['has', 'point_count'],
            paint: {
              'circle-color': ['step', ['get', 'point_count'], '#38BDF8', 25, '#A78BFA', 100, '#FB7185'],
              'circle-radius': ['step', ['get', 'point_count'], 25, 32, 40],
              'circle-blur': 2.2,
              'circle-opacity': 0.2,
            },
          });
          map.addLayer({
            id: 'fp-map-clusters',
            type: 'circle',
            source: 'fp-map-points',
            filter: ['has', 'point_count'],
            paint: {
              'circle-color': ['step', ['get', 'point_count'], '#2563EB', 25, '#7C3AED', 100, '#BE123C'],
              'circle-radius': ['step', ['get', 'point_count'], 14, 25, 18, 100, 23],
              'circle-stroke-color': '#BAE6FD',
              'circle-stroke-width': 1.4,
              'circle-opacity': 0.9,
            },
          });
          map.addLayer({
            id: 'fp-map-cluster-count',
            type: 'symbol',
            source: 'fp-map-points',
            filter: ['has', 'point_count'],
            layout: {
              'text-field': ['get', 'point_count_abbreviated'],
              'text-font': ['Open Sans Bold'],
              'text-size': 11,
            },
            paint: { 'text-color': '#FFFFFF', 'text-halo-color': '#172554', 'text-halo-width': 1 },
          });
          map.addLayer({
            id: 'fp-map-points-glow',
            type: 'circle',
            source: 'fp-map-points',
            filter: ['!', ['has', 'point_count']],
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
            filter: ['!', ['has', 'point_count']],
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
                ['match', ['get', 'kind'], 'verified', 5.5, 'reported', 5.5, 'chokepoint', 5.2, 'aircraft', 5.8, 'vessel', 5.8, 4.4],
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
            filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'kind'], 'aircraft']],
            layout: {
              'text-field': '✈',
              'text-font': ['Open Sans Bold'],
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
            filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'kind'], 'vessel']],
            layout: {
              'text-field': '▲',
              'text-font': ['Open Sans Bold'],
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

          map.on('click', 'fp-map-clusters', (event) => {
            const feature = event.features?.[0];
            const properties = feature?.properties;
            const coordinates = feature?.geometry?.coordinates;
            const clusterId = Number(properties?.cluster_id);
            if (!Number.isFinite(clusterId) || !coordinates || coordinates.length < 2) return;
            map?.getSource('fp-map-points')?.getClusterExpansionZoom?.(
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

          map.on('click', 'fp-map-points', (event) => {
            const feature = event.features?.[0];
            const properties = feature?.properties;
            if (!properties) return;

            const kind = String(properties.kind || '');
            const selectedKind = String(properties.selectedKind || '');
            const id = String(properties.id || '');
            if (id && selectedKind === 'event') onSelectItemRef.current({ kind: 'event', id });
            if (id && selectedKind === 'forecast') onSelectItemRef.current({ kind: 'forecast', id });
            if (id && selectedKind === 'global_signal') onSelectItemRef.current({ kind: 'global_signal', id });
            if (id && selectedKind === 'encrypted_node') onSelectItemRef.current({ kind: 'encrypted_node', id });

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
              [popupArabic ? 'الوقت' : 'Observed time', String(properties.timestamp || '')],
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
      .catch(() => {
        if (startupTimeout !== null) {
          window.clearTimeout(startupTimeout);
          startupTimeout = null;
        }
        if (!disposed) {
          setStatus('error');
          onUseClassicRef.current();
        }
      });

    return () => {
      disposed = true;
      if (startupTimeout !== null) window.clearTimeout(startupTimeout);
      if (styleFallbackTimeout !== null) window.clearTimeout(styleFallbackTimeout);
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

  useEffect(() => {
    mapRef.current?.getSource('fp-map-points')?.setData(points);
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
    <div data-testid="maplibre-situation-map" className="fp-maplibre-fullscreen-root absolute inset-0 z-[1] overflow-hidden bg-[#06101D]" dir="ltr">
      <div
        ref={containerRef}
        className="absolute inset-0 h-full w-full"
        style={{
          opacity: projectionTransitioning ? 0.35 : 1,
          transform: projectionTransitioning ? 'scale(0.985)' : 'scale(1)',
          transition: 'opacity 180ms ease, transform 180ms ease',
        }}
        aria-label={ar ? 'الخريطة الجغرافية التفاعلية' : 'Interactive geospatial map'}
      />
      <div className={`pointer-events-none absolute left-3 top-3 z-10 max-w-[min(82vw,340px)] ${status === 'ready' && !tileWarning ? 'max-sm:hidden' : ''} rounded-xl border border-cyan-200/15 bg-[#06101D]/88 px-3 py-2.5 text-[11px] text-slate-100 shadow-[0_10px_40px_rgba(2,8,23,0.42)] backdrop-blur-xl`}>
        <div className="font-semibold">{statusText}</div>
        <div className="mt-1 text-[10px] text-slate-400">
          OpenFreeMap · OpenMapTiles · OpenStreetMap
        </div>
        {countryBoundaryStatus === 'ready' && (
          <div className="mt-1 text-[10px] text-cyan-100">
            {ar
              ? 'حدود دول عالمية · تقسيمات إدارية عند التقريب · المناطق المتنازع عليها بخط متقطع'
              : 'Global country borders · local subdivisions on zoom · disputed lines dashed'}
          </div>
        )}
        {countryBoundaryStatus === 'fallback' && status === 'ready' && (
          <div className="mt-1 text-[10px] text-amber-200">
            {ar ? 'تعذر تحميل طبقة الحدود الإضافية؛ يظل نمط الخريطة الأساسي متاحاً.' : 'Enhanced border overlay unavailable; base map boundaries remain enabled.'}
          </div>
        )}
        {showSatelliteImagery && (
          <div className="mt-1 text-[10px] text-emerald-200">
            NASA GIBS · Terra/MODIS · latest available scene
          </div>
        )}
        {tileWarning && status === 'ready' && (
          <div role="status" className="mt-1 text-amber-200">
            {ar ? 'بعض طلبات البلاطات لم تكتمل؛ قد تظهر أجزاء من الخريطة فارغة.' : 'Some tile requests failed; parts of the basemap may be blank.'}
          </div>
        )}
      </div>

      {status === 'ready' && (
        <button
          type="button"
          onClick={() => {
            const root = containerRef.current?.parentElement;
            if (document.fullscreenElement) void document.exitFullscreen?.();
            else void root?.requestFullscreen?.();
          }}
          aria-label={ar ? 'توسيع الخريطة ملء الشاشة' : 'Expand map to full screen'}
          className="absolute bottom-16 left-3 z-20 inline-flex min-h-11 items-center justify-center rounded-xl border border-cyan-200/25 bg-[#07131B]/95 px-3 py-2 text-[11px] font-semibold text-cyan-50 shadow-xl backdrop-blur transition hover:border-cyan-200/60 hover:bg-[#0C2430] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
        >
          {ar ? '⛶ توسيع الخريطة' : '⛶ Expand map'}
        </button>
      )}
      {status === 'ready' && (
        <div
          role="group"
          aria-label={ar ? 'شكل الخريطة' : 'Map shape'}
          className="absolute bottom-16 right-3 z-20 flex items-center gap-0.5 rounded-xl border border-cyan-200/25 bg-[#07131B]/95 p-0.5 shadow-xl backdrop-blur"
        >
          <button
            type="button"
            onClick={() => selectProjection('mercator')}
            aria-pressed={projectionMode === 'mercator'}
            aria-label={projectionCopy.flatAriaLabel}
            className={`inline-flex min-h-11 items-center justify-center rounded-lg px-3 py-2 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200 ${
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
            className={`inline-flex min-h-11 items-center justify-center rounded-lg px-3 py-2 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200 ${
              projectionMode === 'globe' ? 'bg-cyan-700 text-white' : 'text-cyan-50 hover:bg-[#0C2430]'
            }`}
          >
            {projectionCopy.showGlobe}
          </button>
        </div>
      )}

      {projectionWarning && status === 'ready' && (
        <div role="status" className="pointer-events-none absolute bottom-28 right-3 z-20 max-w-[min(82vw,300px)] rounded-lg border border-amber-300/25 bg-[#17130A]/95 px-3 py-2 text-[10px] text-amber-100 shadow-lg">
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
          <button type="button" onClick={onUseClassic} className="mt-3 rounded-md border border-cyan-300/40 bg-cyan-950/70 px-3 py-2 font-semibold text-cyan-100 hover:bg-cyan-900">
            {ar ? 'العودة إلى الخريطة الأصلية' : 'Return to classic map'}
          </button>
        </div>
      )}

      <div aria-label={ar ? 'مفتاح طبقات الخريطة' : 'Map layer legend'} className="pointer-events-none absolute bottom-3 left-3 z-10 flex max-w-[min(94%,720px)] flex-nowrap gap-x-3 gap-y-1.5 overflow-x-auto sm:flex-wrap rounded-xl border border-white/10 bg-[#06101D]/90 px-3 py-2.5 text-[9px] text-slate-200 shadow-[0_10px_40px_rgba(2,8,23,0.42)] backdrop-blur-xl">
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
