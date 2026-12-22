-- Public-only content plane for Foresight Paths.
-- This migration is applied to the dedicated public-cache D1 database only.
-- It contains no identity, wallet, payment, entitlement, balance, or financial tables.
-- Source records are imported later through a bounded, idempotent ingestion path.

CREATE TABLE IF NOT EXISTS public_source_registry (
  source_key TEXT PRIMARY KEY CHECK(length(trim(source_key)) BETWEEN 1 AND 120),
  source_id TEXT NOT NULL UNIQUE CHECK(length(trim(source_id)) BETWEEN 1 AND 80),
  display_name TEXT NOT NULL CHECK(length(trim(display_name)) BETWEEN 1 AND 240),
  source_type TEXT NOT NULL CHECK(length(trim(source_type)) BETWEEN 1 AND 80),
  endpoint_host TEXT NOT NULL CHECK(length(trim(endpoint_host)) BETWEEN 1 AND 253),
  attribution_url TEXT NOT NULL CHECK(attribution_url LIKE 'https://%' AND length(attribution_url) <= 2048),
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  coverage_note TEXT NOT NULL CHECK(length(coverage_note) <= 2000),
  last_checked_at TEXT,
  last_success_at TEXT,
  last_error_at TEXT,
  last_error_code TEXT CHECK(last_error_code IS NULL OR length(last_error_code) <= 120),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  provenance_sha256 TEXT NOT NULL CHECK(length(provenance_sha256)=64 AND provenance_sha256 NOT GLOB '*[^0-9a-f]*'),
  freshness_state TEXT NOT NULL DEFAULT 'unknown' CHECK(freshness_state IN ('fresh','stale','unknown')),
  imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(source_key, source_id)
);

CREATE TABLE IF NOT EXISTS public_news_items (
  id TEXT PRIMARY KEY CHECK(length(trim(id)) BETWEEN 1 AND 100),
  source_id TEXT NOT NULL,
  source_key TEXT NOT NULL REFERENCES public_source_registry(source_key) ON DELETE RESTRICT,
  external_id TEXT NOT NULL CHECK(length(trim(external_id)) BETWEEN 1 AND 512),
  category TEXT NOT NULL CHECK(length(trim(category)) BETWEEN 1 AND 120),
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 1000),
  summary TEXT CHECK(summary IS NULL OR length(summary) <= 12000),
  canonical_url TEXT NOT NULL CHECK(canonical_url LIKE 'https://%' AND length(canonical_url) <= 4096),
  source_domain TEXT NOT NULL CHECK(length(trim(source_domain)) BETWEEN 1 AND 253),
  language_code TEXT CHECK(language_code IS NULL OR length(language_code) <= 24),
  source_country TEXT CHECK(source_country IS NULL OR length(source_country) <= 8),
  published_at TEXT,
  observed_at TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  content_hash TEXT CHECK(content_hash IS NULL OR length(content_hash) <= 256),
  evidence_class TEXT NOT NULL CHECK(length(trim(evidence_class)) BETWEEN 1 AND 120),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)),
  provenance_sha256 TEXT NOT NULL CHECK(length(provenance_sha256)=64 AND provenance_sha256 NOT GLOB '*[^0-9a-f]*'),
  freshness_state TEXT NOT NULL DEFAULT 'unknown' CHECK(freshness_state IN ('fresh','stale','unknown')),
  imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(source_key, external_id),
  FOREIGN KEY(source_key, source_id) REFERENCES public_source_registry(source_key, source_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS public_news_published_idx
  ON public_news_items(published_at DESC, observed_at DESC);
CREATE INDEX IF NOT EXISTS public_news_category_published_idx
  ON public_news_items(category, published_at DESC);
CREATE INDEX IF NOT EXISTS public_news_source_observed_idx
  ON public_news_items(source_key, observed_at DESC);

CREATE TABLE IF NOT EXISTS public_hazard_events (
  id TEXT PRIMARY KEY CHECK(length(trim(id)) BETWEEN 1 AND 100),
  source_id TEXT NOT NULL,
  source_key TEXT NOT NULL REFERENCES public_source_registry(source_key) ON DELETE RESTRICT,
  external_id TEXT NOT NULL CHECK(length(trim(external_id)) BETWEEN 1 AND 512),
  hazard_type TEXT NOT NULL CHECK(length(trim(hazard_type)) BETWEEN 1 AND 120),
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 1000),
  description TEXT CHECK(description IS NULL OR length(description) <= 16000),
  severity_label TEXT CHECK(severity_label IS NULL OR length(severity_label) <= 120),
  magnitude REAL,
  latitude REAL CHECK(latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude REAL CHECK(longitude IS NULL OR longitude BETWEEN -180 AND 180),
  location_label TEXT CHECK(location_label IS NULL OR length(location_label) <= 1000),
  occurred_at TEXT,
  observed_at TEXT NOT NULL,
  source_url TEXT NOT NULL CHECK(source_url LIKE 'https://%' AND length(source_url) <= 4096),
  status TEXT NOT NULL CHECK(length(trim(status)) BETWEEN 1 AND 80),
  properties_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(properties_json)),
  provenance_sha256 TEXT NOT NULL CHECK(length(provenance_sha256)=64 AND provenance_sha256 NOT GLOB '*[^0-9a-f]*'),
  freshness_state TEXT NOT NULL DEFAULT 'unknown' CHECK(freshness_state IN ('fresh','stale','unknown')),
  imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(source_key, external_id),
  FOREIGN KEY(source_key, source_id) REFERENCES public_source_registry(source_key, source_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS public_hazard_observed_idx
  ON public_hazard_events(observed_at DESC);
CREATE INDEX IF NOT EXISTS public_hazard_type_severity_idx
  ON public_hazard_events(hazard_type, severity_label, observed_at DESC);
CREATE INDEX IF NOT EXISTS public_hazard_geo_idx
  ON public_hazard_events(latitude, longitude);

CREATE TABLE IF NOT EXISTS public_cisa_kev_items (
  cve_id TEXT PRIMARY KEY CHECK(cve_id GLOB 'CVE-[0-9][0-9][0-9][0-9]-[0-9]*'),
  source_key TEXT NOT NULL REFERENCES public_source_registry(source_key) ON DELETE RESTRICT,
  vendor_project TEXT NOT NULL CHECK(length(trim(vendor_project)) BETWEEN 1 AND 512),
  product TEXT NOT NULL CHECK(length(trim(product)) BETWEEN 1 AND 512),
  vulnerability_name TEXT NOT NULL CHECK(length(trim(vulnerability_name)) BETWEEN 1 AND 1000),
  date_added TEXT NOT NULL,
  short_description TEXT NOT NULL CHECK(length(trim(short_description)) BETWEEN 1 AND 12000),
  required_action TEXT NOT NULL CHECK(length(trim(required_action)) BETWEEN 1 AND 6000),
  due_date TEXT NOT NULL,
  known_ransomware_campaign_use TEXT CHECK(known_ransomware_campaign_use IS NULL OR length(known_ransomware_campaign_use) <= 120),
  forensic_triage TEXT,
  cwes_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(cwes_json) AND json_type(cwes_json)='array'),
  catalog_version TEXT NOT NULL CHECK(length(trim(catalog_version)) <= 120),
  catalog_date_released TEXT NOT NULL,
  source_url TEXT NOT NULL CHECK(source_url LIKE 'https://%' AND length(source_url) <= 4096),
  observed_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  provenance_sha256 TEXT NOT NULL CHECK(length(provenance_sha256)=64 AND provenance_sha256 NOT GLOB '*[^0-9a-f]*'),
  freshness_state TEXT NOT NULL DEFAULT 'unknown' CHECK(freshness_state IN ('fresh','stale','unknown')),
  imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS public_cisa_due_date_idx
  ON public_cisa_kev_items(due_date);
CREATE INDEX IF NOT EXISTS public_cisa_observed_idx
  ON public_cisa_kev_items(observed_at DESC);

CREATE TABLE IF NOT EXISTS public_data_import_runs (
  run_id TEXT PRIMARY KEY,
  dataset_key TEXT NOT NULL CHECK(dataset_key IN ('source_registry','news_items','hazard_events','cisa_kev_items')),
  source_snapshot_sha256 TEXT NOT NULL CHECK(length(source_snapshot_sha256)=64 AND source_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  requested_rows INTEGER NOT NULL CHECK(requested_rows BETWEEN 0 AND 100000),
  written_rows INTEGER NOT NULL CHECK(written_rows BETWEEN 0 AND requested_rows),
  skipped_rows INTEGER NOT NULL CHECK(skipped_rows BETWEEN 0 AND requested_rows),
  status TEXT NOT NULL CHECK(status IN ('started','completed','partial','failed')),
  error_code TEXT CHECK(error_code IS NULL OR length(error_code) <= 120),
  started_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS public_import_runs_dataset_time_idx
  ON public_data_import_runs(dataset_key, started_at DESC);
