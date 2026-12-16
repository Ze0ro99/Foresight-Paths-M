-- Expose only the structured GDACS event identifiers required to form
-- record-specific source links for cached map events. SECURITY INVOKER and
-- the existing table grants/RLS remain the data-access boundary.
-- Postgres cannot change a RETURNS TABLE shape via CREATE OR REPLACE.
drop function if exists public.get_recent_public_map_hazards();

create function public.get_recent_public_map_hazards()
returns table (
  source_key text,
  external_id text,
  provider_event_id text,
  provider_episode_id text,
  provider_event_type text,
  hazard_type text,
  title text,
  severity_label text,
  magnitude numeric,
  latitude numeric,
  longitude numeric,
  location_label text,
  occurred_at timestamptz,
  observed_at timestamptz,
  source_url text
)
language sql
stable
security invoker
set search_path = ''
as $function$
  select
    sr.source_key,
    h.external_id,
    nullif(btrim(h.properties ->> 'event_id'), '') as provider_event_id,
    nullif(btrim(h.properties ->> 'episode_id'), '') as provider_episode_id,
    nullif(upper(btrim(h.properties ->> 'event_type')), '') as provider_event_type,
    h.hazard_type,
    h.title,
    h.severity_label,
    h.magnitude,
    h.latitude,
    h.longitude,
    h.location_label,
    h.occurred_at,
    h.observed_at,
    h.source_url
  from public.hazard_events as h
  join public.source_registry as sr on sr.id = h.source_id
  where sr.enabled is true
    and sr.source_key in ('usgs-earthquakes', 'nasa-eonet', 'gdacs-global-disasters')
    and h.status in ('active', 'updated')
    and h.observed_at >= now() - interval '6 hours'
    and h.latitude between -90 and 90
    and h.longitude between -180 and 180
    and (
      (sr.source_key = 'usgs-earthquakes' and h.source_url like 'https://earthquake.usgs.gov/%')
      or (sr.source_key = 'nasa-eonet' and h.source_url like 'https://eonet.gsfc.nasa.gov/%')
      or (sr.source_key = 'gdacs-global-disasters' and h.source_url like 'https://www.gdacs.org/%')
    )
  order by h.observed_at desc
  limit 50;
$function$;

revoke all on function public.get_recent_public_map_hazards() from public;
grant execute on function public.get_recent_public_map_hazards() to anon, authenticated, service_role;


-- Refresh PostgREST's cached RPC return shape after the RETURNS TABLE change.
notify pgrst, 'reload schema';
