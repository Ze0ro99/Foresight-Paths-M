-- Buried-disaster fix for the read-only hazard snapshot.
--
-- Previously get_recent_public_map_hazards() ordered by observed_at (fetch
-- time) and limited to 50. Every row written by one refresh shares ~the
-- same observed_at, so a fresh M6.0 could be sliced out of the snapshot
-- below stale minor episodes purely by fetch order.
--
-- This replaces only the ordering/selection: rows are scored by provider
-- significance plus occurrence recency (occurred_at, never observed_at),
-- and each source is capped at half the window in the first pass so one
-- source's burst cannot fill the snapshot; leftover slots then fill by
-- score. Same signature, same columns, same SECURITY INVOKER boundary,
-- same grants. Additive and idempotent: safe to re-apply.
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
  with eligible as (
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
      h.source_url,
      (
        case
          when sr.source_key = 'usgs-earthquakes' and h.magnitude is not null
            then (h.magnitude - 4) * 30
          when h.severity_label ilike '%red%' then 90
          when h.severity_label ilike '%orange%' then 62
          when h.severity_label ilike '%green%' then 25
          else 10
        end
        + greatest(0, 48 - greatest(0, extract(epoch from (now() - h.occurred_at)) / 3600))
      ) as significance_score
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
  ),
  ranked as (
    select
      eligible.*,
      row_number() over (
        partition by eligible.source_key
        order by eligible.significance_score desc, eligible.occurred_at desc
      ) as source_rank
    from eligible
  )
  select
    ranked.source_key,
    ranked.external_id,
    ranked.provider_event_id,
    ranked.provider_episode_id,
    ranked.provider_event_type,
    ranked.hazard_type,
    ranked.title,
    ranked.severity_label,
    ranked.magnitude,
    ranked.latitude,
    ranked.longitude,
    ranked.location_label,
    ranked.occurred_at,
    ranked.observed_at,
    ranked.source_url
  from ranked
  order by
    (ranked.source_rank > 25) asc,
    ranked.significance_score desc,
    ranked.occurred_at desc
  limit 50;
$function$;

revoke all on function public.get_recent_public_map_hazards() from public;
grant execute on function public.get_recent_public_map_hazards() to anon, authenticated, service_role;

-- Refresh PostgREST's cached RPC return shape after the replacement.
notify pgrst, 'reload schema';
