'use client';

import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Crosshair, Layers3, LoaderCircle, X } from 'lucide-react';
import type { AppLocale } from '@/lib/types';
import type { EvidenceMapPoint } from './MapLibreCanvas';

type ViewBox = { x: number; y: number; w: number; h: number };
type Match = { id: string; title: string; place: string; magnitude: number | null; occurredAt: string; distanceKm: number; url: string | null; coordinates: { lat: number; lng: number } };
type Article = { title: string; url: string; domain: string; observedAt: string | null };
type Result = {
  status: 'ok' | 'partial' | 'unavailable';
  location: { coordinates: { lat: number; lng: number } | null };
  evidence: {
    media: { grade: string; distinctPublisherDomains: number; articles: Article[] };
    geospatial: { grade: string; explanation: string; matches: Match[] };
  };
  sources: { acled: { status: string }; nasaFirms: { status: string }; gdacs: { status: string } };
};
interface Props {
  locale: AppLocale;
  viewBox: ViewBox;
  renderSvgMarkers?: boolean;
  onMapPointsChange?: (points: EvidenceMapPoint[]) => void;
}

const MAP_W = 1200;
const MAP_H = 580;
function project(lat: number, lng: number) {
  return {
    x: ((Math.max(-180, Math.min(180, lng)) + 180) / 360) * MAP_W,
    y: ((90 - Math.max(-78, Math.min(78, lat))) / 180) * MAP_H,
  };
}

function toEvidenceMapPoints(result: Result, ar: boolean): EvidenceMapPoint[] {
  const points: EvidenceMapPoint[] = [];
  if (result.location.coordinates) {
    points.push({
      id: 'reported-location',
      lat: result.location.coordinates.lat,
      lng: result.location.coordinates.lng,
      title: ar ? 'الموقع المبلّغ عنه' : 'Reported location',
      status: 'reported',
      source: ar ? 'إحداثيات مقدّمة من المستخدم' : 'User-supplied coordinates',
      detail: ar ? 'إحداثيات البلاغ — غير متحققة بصورة مستقلة' : 'Reported coordinates — not independently verified',
    });
  }
  result.evidence.geospatial.matches.forEach((match) => points.push({
    id: match.id,
    lat: match.coordinates.lat,
    lng: match.coordinates.lng,
    title: match.title || match.place,
    status: 'verified',
    source: 'USGS',
    detail: (ar ? 'مطابقة قريبة · ' : 'Nearby source match · ') + match.distanceKm + ' km · ' + (match.magnitude === null ? 'M —' : 'M ' + match.magnitude),
    url: match.url,
    observedAt: match.occurredAt,
  }));
  return points;
}

export default function GeospatialEvidenceLayer({ locale, viewBox, renderSvgMarkers = true, onMapPointsChange }: Props) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [eventType, setEventType] = useState('earthquake');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showOnMap, setShowOnMap] = useState(true);
  const ar = locale === 'ar';

  const markers = useMemo(() => {
    if (!result || !showOnMap) return [];
    const points: Array<{ id: string; lat: number; lng: number; verified: boolean; label: string }> = [];
    if (result.location.coordinates) points.push({
      id: 'reported', lat: result.location.coordinates.lat, lng: result.location.coordinates.lng,
      verified: false, label: ar ? 'موقع مبلغ عنه — غير متحقق' : 'Reported location — unverified',
    });
    result.evidence.geospatial.matches.forEach((match) => points.push({
      id: match.id, lat: match.coordinates.lat, lng: match.coordinates.lng,
      verified: true, label: match.title || match.place,
    }));
    return points;
  }, [result, showOnMap, ar]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setResult(null);
    onMapPointsChange?.([]);
    if ((latitude.trim() && !longitude.trim()) || (!latitude.trim() && longitude.trim())) {
      setError(ar ? 'أدخل خط العرض والطول معًا.' : 'Enter both coordinates, or leave both blank.');
      return;
    }
    const lat = latitude.trim() ? Number(latitude) : undefined;
    const lng = longitude.trim() ? Number(longitude) : undefined;
    if (lat !== undefined && (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || (lng as number) < -180 || (lng as number) > 180)) {
      setError(ar ? 'الإحداثيات خارج النطاق الصحيح.' : 'Coordinates are outside the valid range.');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/geospatial/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), location: location.trim(), eventType,
          ...(lat !== undefined ? { latitude: lat, longitude: lng } : {}) }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error === 'RATE_LIMITED'
          ? (ar ? 'تم بلوغ حد الطلبات. حاول لاحقًا.' : 'Rate limit reached. Try again shortly.')
          : (ar ? 'تعذر إكمال التحقق من المصادر.' : 'Source verification failed.'));
      }
      const parsed = payload as Result;
      onMapPointsChange?.(toEvidenceMapPoints(parsed, ar));
      setResult(parsed);
      setShowOnMap(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (ar ? 'حدث خطأ غير متوقع.' : 'Unexpected error.'));
    } finally {
      setLoading(false);
    }
  }

  const statusLabel = (value: string) => value === 'ok' ? (ar ? 'متاح' : 'Available')
    : value === 'partial' ? (ar ? 'جزئي' : 'Partial')
    : value === 'unavailable' ? (ar ? 'غير متاح' : 'Unavailable') : value;

  return (
    <div className="pointer-events-none absolute inset-0 z-30">
      {renderSvgMarkers && markers.length > 0 && (
        <svg aria-label={ar ? 'طبقة نتائج التحقق الجغرافي' : 'Geospatial verification result layer'}
          viewBox={[viewBox.x, viewBox.y, viewBox.w, viewBox.h].join(' ')}
          preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
          {markers.map((marker) => {
            const point = project(marker.lat, marker.lng);
            return <g key={marker.id}><title>{marker.label}</title>
              {marker.verified && <circle cx={point.x} cy={point.y} r="11" fill="#22D3EE" fillOpacity="0.14" stroke="#22D3EE" strokeWidth="1.5" />}
              <circle cx={point.x} cy={point.y} r={marker.verified ? 4.5 : 5.5} fill={marker.verified ? '#22D3EE' : '#F59E0B'} stroke="#07070B" strokeWidth="2" />
            </g>;
          })}
        </svg>
      )}
      <div className="pointer-events-auto absolute right-3 top-3 flex max-w-[min(94vw,390px)] flex-col items-end gap-2 sm:right-5 sm:top-5">
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open}
          className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/40 bg-[#07131B]/95 px-3 py-2 text-xs font-semibold text-cyan-100 shadow-xl backdrop-blur hover:border-cyan-300">
          <Crosshair className="h-4 w-4" />{ar ? 'التحقق الجغرافي' : 'Geospatial verification'}
          {result && <span className="rounded bg-cyan-950 px-1.5 py-0.5 text-[10px]">{result.evidence.geospatial.matches.length} USGS</span>}
        </button>
        {open && (
          <section aria-label={ar ? 'أداة التحقق الجغرافي' : 'Geospatial verification tool'}
            className="max-h-[min(76vh,680px)] w-[min(94vw,390px)] overflow-y-auto rounded-xl border border-cyan-400/25 bg-[#080D16]/[.97] p-3 text-left text-xs text-slate-100 shadow-2xl backdrop-blur-xl">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div><h2 className="text-sm font-bold text-white">{ar ? 'فحص الأدلة المكانية' : 'Spatial evidence check'}</h2>
                <p className="mt-0.5 text-[10px] text-slate-400">GDELT · USGS</p></div>
              <button type="button" onClick={() => setOpen(false)} aria-label={ar ? 'إغلاق' : 'Close'} className="rounded p-1 text-slate-400 hover:bg-white/10"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={submit} className="space-y-2.5">
              <label className="block"><span className="mb-1 block text-[10px] font-semibold text-slate-300">{ar ? 'عنوان البلاغ' : 'Report headline'}</span>
                <input required minLength={4} maxLength={180} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={ar ? 'زلزال مبلغ عنه قرب عمّان' : 'Reported earthquake near Amman'} className="w-full rounded-md border border-slate-700 bg-[#0D1522] px-2.5 py-2 text-xs text-white outline-none focus:border-cyan-400" /></label>
              <label className="block"><span className="mb-1 block text-[10px] font-semibold text-slate-300">{ar ? 'الموقع المذكور' : 'Reported place'}</span>
                <input required minLength={2} maxLength={120} value={location} onChange={(e) => setLocation(e.target.value)} placeholder={ar ? 'عمّان، الأردن' : 'Amman, Jordan'} className="w-full rounded-md border border-slate-700 bg-[#0D1522] px-2.5 py-2 text-xs text-white outline-none focus:border-cyan-400" /></label>
              <label className="block"><span className="mb-1 block text-[10px] font-semibold text-slate-300">{ar ? 'نوع الحدث' : 'Event type'}</span>
                <select value={eventType} onChange={(e) => setEventType(e.target.value)} className="w-full rounded-md border border-slate-700 bg-[#0D1522] px-2 py-2 text-xs text-white">
                  <option value="earthquake">{ar ? 'زلزال' : 'Earthquake'}</option><option value="flood">{ar ? 'فيضان' : 'Flood'}</option>
                  <option value="fire">{ar ? 'حريق' : 'Fire'}</option><option value="storm">{ar ? 'عاصفة' : 'Storm'}</option>
                  <option value="cyber">{ar ? 'حادث سيبراني' : 'Cyber incident'}</option><option value="other">{ar ? 'أخرى' : 'Other'}</option>
                </select></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block"><span className="mb-1 block text-[10px] text-slate-400">{ar ? 'خط العرض (اختياري)' : 'Latitude (optional)'}</span>
                  <input inputMode="decimal" value={latitude} onChange={(e) => setLatitude(e.target.value)} placeholder="31.95" className="w-full rounded-md border border-slate-700 bg-[#0D1522] px-2.5 py-2 font-mono text-xs text-white" /></label>
                <label className="block"><span className="mb-1 block text-[10px] text-slate-400">{ar ? 'خط الطول (اختياري)' : 'Longitude (optional)'}</span>
                  <input inputMode="decimal" value={longitude} onChange={(e) => setLongitude(e.target.value)} placeholder="35.91" className="w-full rounded-md border border-slate-700 bg-[#0D1522] px-2.5 py-2 font-mono text-xs text-white" /></label>
              </div>
              <p className="text-[10px] leading-relaxed text-slate-500">{ar ? 'لا يتم تحويل أسماء المدن إلى إحداثيات تلقائيًا. الإحداثيات المدخلة تبقى غير متحققة حتى يدعمها مصدر مستقل.' : 'Place names are not geocoded automatically. Supplied coordinates remain unverified unless an independent source supports a specific observation.'}</p>
              <button type="submit" disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-md bg-cyan-700 px-3 py-2.5 font-semibold text-white hover:bg-cyan-600 disabled:opacity-60">
                {loading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Crosshair className="h-4 w-4" />}
                {loading ? (ar ? 'جارٍ فحص المصادر…' : 'Checking sources…') : (ar ? 'تحقق وارسم النتائج' : 'Verify and plot results')}
              </button>
            </form>
            {error && <p role="alert" className="mt-3 rounded-md border border-rose-500/30 bg-rose-950/30 p-2 text-[11px] text-rose-200">{error}</p>}
            {result && <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between"><span className="font-semibold">{ar ? 'حالة المصادر' : 'Source status'}</span>
                <span className={result.status === 'ok' ? 'rounded bg-emerald-950 px-2 py-1 text-[10px] text-emerald-300' : result.status === 'partial' ? 'rounded bg-amber-950 px-2 py-1 text-[10px] text-amber-200' : 'rounded bg-rose-950 px-2 py-1 text-[10px] text-rose-200'}>{statusLabel(result.status)}</span></div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-md border border-white/10 bg-white/[.03] p-2"><div className="text-[10px] text-slate-400">GDELT</div><div className="mt-1 font-semibold">{result.evidence.media.grade}</div><div className="text-[10px] text-slate-400">{result.evidence.media.distinctPublisherDomains} {ar ? 'نطاقات ناشرين' : 'publisher domains'}</div></div>
                <div className="rounded-md border border-white/10 bg-white/[.03] p-2"><div className="text-[10px] text-slate-400">USGS</div><div className="mt-1 font-semibold">{result.evidence.geospatial.grade}</div><div className="text-[10px] text-slate-400">{result.evidence.geospatial.matches.length} {ar ? 'مطابقات قريبة' : 'nearby matches'}</div></div>
              </div>
              <p className="text-[10px] leading-relaxed text-slate-300">{result.evidence.geospatial.explanation}</p>
              <label className="flex items-center justify-between rounded-md border border-white/10 px-2 py-2 text-[10px] text-slate-300">
                <span className="inline-flex items-center gap-1.5"><Layers3 className="h-3.5 w-3.5" />{ar ? 'إظهار النتائج على الخريطة' : 'Show results on map'}</span>
                <input type="checkbox" checked={showOnMap} onChange={(e) => {
                  const checked = e.target.checked;
                  setShowOnMap(checked);
                  onMapPointsChange?.(checked && result ? toEvidenceMapPoints(result, ar) : []);
                }} className="h-4 w-4 accent-cyan-400" />
              </label>
              {result.evidence.geospatial.matches.map((match) => <div key={match.id} className="rounded-md border border-cyan-400/20 bg-cyan-950/20 p-2">
                <div className="font-semibold text-white">{match.title || match.place}</div>
                <div className="mt-1 text-[10px] text-slate-300">{match.distanceKm} km · {match.magnitude === null ? 'M —' : 'M ' + match.magnitude}</div>
                {match.url && <a href={match.url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[10px] text-cyan-300 underline">{ar ? 'سجل المصدر' : 'Open USGS record'}</a>}
              </div>)}
              {result.evidence.media.articles.slice(0, 5).map((article) => <a key={article.url} href={article.url} target="_blank" rel="noreferrer" className="block rounded-md border border-white/10 p-2 text-[10px] text-slate-200 hover:border-amber-300/50"><span className="font-semibold">{article.title}</span><span className="mt-0.5 block text-slate-500">{article.domain}</span></a>)}
              <div className="text-[10px] text-slate-500">{ar ? 'مزودون غير مهيئين' : 'Not configured'}: ACLED {statusLabel(result.sources.acled.status)} · FIRMS {statusLabel(result.sources.nasaFirms.status)} · GDACS {statusLabel(result.sources.gdacs.status)}</div>
              <p className="text-[10px] leading-relaxed text-amber-200/80">{ar ? 'المطابقة القريبة توثق رصدًا زلزاليًا محددًا ولا تثبت جميع تفاصيل البلاغ أو السببية.' : 'A nearby match documents a specific seismic observation; it does not prove every detail of the report or causation.'}</p>
            </div>}
          </section>
        )}
      </div>
    </div>
  );
}
