'use client';

import { useEffect, useRef, useState } from 'react';
import type { ForecastBranch, GeodesicArc, GlobalSensedSignal, LiveEvent, SelectedMapItem } from '@/lib/types';

type Feature = {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] } | { type: 'LineString'; coordinates: [number, number][] };
  properties: { id: string; kind: SelectedMapItem['kind']; label: string; color: string };
};
type FeatureCollection = { type: 'FeatureCollection'; features: Feature[] };
type MapInstance = {
  addControl(control: unknown, position?: string): void;
  addSource(id: string, source: Record<string, unknown>): void;
  addLayer(layer: Record<string, unknown>): void;
  on(event: string, layerOrHandler: string | ((event: { point: unknown; features?: Array<{ properties?: Record<string, unknown> }> }) => void), handler?: (event: { point: unknown; features?: Array<{ properties?: Record<string, unknown> }> }) => void): void;
  off(event: string, handler: (event: { point: unknown; features?: Array<{ properties?: Record<string, unknown> }> }) => void): void;
  queryRenderedFeatures(point: unknown, options: { layers: string[] }): Array<{ properties?: Record<string, unknown> }>;
  setLayoutProperty(layer: string, name: string, value: string): void;
  resize(): void;
  remove(): void;
};
type MapLibreApi = {
  Map: new (options: Record<string, unknown>) => MapInstance;
  NavigationControl: new () => unknown;
};
declare global {
  interface Window { maplibregl?: MapLibreApi }
}

interface Props {
  locale: 'ar' | 'en' | 'fr' | 'id' | 'vi';
  events: LiveEvent[];
  forecasts: ForecastBranch[];
  globalSignals: GlobalSensedSignal[];
  geodesicArcs: GeodesicArc[];
  onSelectItem: (item: SelectedMapItem) => void;
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

export default function MapLibreWorldMap({ locale, events, forecasts, globalSignals, geodesicArcs, onSelectItem }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapInstance | null>(null);
  const onSelectItemRef = useRef(onSelectItem);
  useEffect(() => { onSelectItemRef.current = onSelectItem; }, [onSelectItem]);
  const [satellite, setSatellite] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [libraryReady, setLibraryReady] = useState(() => typeof window !== 'undefined' && Boolean(window.maplibregl));
  const [mapError, setMapError] = useState(false);
  const ar = locale === 'ar';

  useEffect(() => {
    if (window.maplibregl) return;
    const existing = document.querySelector<HTMLScriptElement>('script[src*="maplibre-gl.js"]');
    const script = existing ?? document.createElement('script');
    const handleLoad = () => { if (window.maplibregl) setLibraryReady(true); else setMapError(true); };
    const handleError = () => setMapError(true);
    script.addEventListener('load', handleLoad);
    script.addEventListener('error', handleError);
    if (!existing) { script.src = 'https://cdn.jsdelivr.net/npm/maplibre-gl@5.6.2/dist/maplibre-gl.js'; script.async = true; document.head.appendChild(script); }
    return () => { script.removeEventListener('load', handleLoad); script.removeEventListener('error', handleError); };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const api = window.maplibregl;
    if (!container || !api || !libraryReady || mapRef.current) return;

    const map = new api.Map({
      container,
      center: [15, 22],
      zoom: 1.35,
      minZoom: 1,
      maxZoom: 12,
      attributionControl: true,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap contributors',
          },
          satellite: {
            type: 'raster',
            tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
            tileSize: 256,
            attribution: 'Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
          },
        },
        layers: [
          { id: 'osm-base', type: 'raster', source: 'osm', paint: { 'raster-opacity': 1 } },
          { id: 'satellite', type: 'raster', source: 'satellite', layout: { visibility: 'none' }, paint: { 'raster-opacity': 1 } },
        ],
      },
    });
    mapRef.current = map;
    map.addControl(new api.NavigationControl(), 'top-left');
    const handleClick = (event: { point: unknown }) => {
      const feature = map.queryRenderedFeatures(event.point, { layers: ['observations'] })[0];
      const properties = feature?.properties;
      if (typeof properties?.id === 'string' && typeof properties.kind === 'string') {
        onSelectItemRef.current({ kind: properties.kind as SelectedMapItem['kind'], id: properties.id });
      }
    };
    map.on('error', () => setMapError(true));
    map.on('load', () => {
      map.addSource('observations-data', { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'observations',
        type: 'circle',
        source: 'observations-data',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 4, 7, 8],
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#F8FAFC',
          'circle-stroke-width': 1.2,
          'circle-opacity': 0.92,
        },
      });
      map.on('click', 'observations', handleClick);
      map.addSource('connections-data', { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'connections',
        type: 'line',
        source: 'connections-data',
        paint: { 'line-color': '#22D3EE', 'line-width': 1.5, 'line-opacity': 0.55, 'line-dasharray': [2, 2] },
      });
      setMapReady(true);
    });
    const observer = new ResizeObserver(() => map.resize());
    observer.observe(container);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [libraryReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const features: Feature[] = [
      ...events.map((event) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [event.coordinates.lng, event.coordinates.lat] as [number, number] },
        properties: { id: event.id, kind: 'event' as const, label: event.title, color: '#F43F5E' },
      })),
      ...forecasts.map((forecast) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [forecast.projectedCoords.lng, forecast.projectedCoords.lat] as [number, number] },
        properties: { id: forecast.id, kind: 'forecast' as const, label: forecast.title, color: '#A78BFA' },
      })),
      ...globalSignals.map((signal) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [signal.lng, signal.lat] as [number, number] },
        properties: { id: signal.id, kind: 'global_signal' as const, label: signal.title, color: '#F59E0B' },
      })),
    ];
    const lines: FeatureCollection = {
      type: 'FeatureCollection',
      features: geodesicArcs.map((arc) => ({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: [[arc.fromCoords.lng, arc.fromCoords.lat], [arc.toCoords.lng, arc.toCoords.lat]] },
        properties: { id: arc.id, kind: 'event', label: arc.id, color: '#22D3EE' },
      })),
    };
    const observationSource = map as MapInstance & { getSource?: (id: string) => { setData: (data: FeatureCollection) => void } | undefined };
    observationSource.getSource?.('observations-data')?.setData({ type: 'FeatureCollection', features });
    observationSource.getSource?.('connections-data')?.setData(lines);
  }, [events, forecasts, globalSignals, geodesicArcs, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.setLayoutProperty('satellite', 'visibility', satellite ? 'visible' : 'none');
  }, [satellite, mapReady]);

  return (
    <div className="absolute inset-0 bg-[#07070B]" dir="ltr">
      <div ref={containerRef} className="absolute inset-0" aria-label={ar ? 'خريطة عالمية تفاعلية' : 'Interactive global map'} />
      <div className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-lg border border-white/15 bg-[#080D16]/95 p-2 shadow-xl backdrop-blur">
        <button type="button" onClick={() => setSatellite(false)} aria-pressed={!satellite}
          className={`rounded px-2.5 py-1.5 text-xs font-semibold ${!satellite ? 'bg-cyan-700 text-white' : 'text-slate-300 hover:bg-white/10'}`}>
          {ar ? 'الشوارع' : 'Streets'}
        </button>
        <button type="button" onClick={() => setSatellite(true)} aria-pressed={satellite}
          className={`rounded px-2.5 py-1.5 text-xs font-semibold ${satellite ? 'bg-cyan-700 text-white' : 'text-slate-300 hover:bg-white/10'}`}>
          {ar ? 'الأقمار الصناعية' : 'Satellite'}
        </button>
      </div>
      {!mapReady && <div className="absolute inset-0 grid place-items-center bg-[#07070B] text-xs text-slate-400">{mapError ? (ar ? 'تعذر تحميل الخريطة. يمكنك العودة إلى الخريطة الكلاسيكية.' : 'Map failed to load. You can switch back to Classic.') : (ar ? 'جارٍ تحميل محرك الخريطة…' : 'Loading map engine…')}</div>}
      <div className="absolute bottom-3 left-3 z-10 rounded-md border border-white/10 bg-[#080D16]/90 px-2.5 py-1.5 text-[10px] text-slate-300">
        {ar ? 'البيانات المعروضة: أحداث وإشارات ومسارات — التوقعات ليست وقائع مؤكدة.' : 'Displayed data: events, signals and paths — forecasts are not confirmed incidents.'}
      </div>
    </div>
  );
}
