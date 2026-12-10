-- Keep the existing source key so the established ingestion RPC and cache remain compatible.
-- Update only the source's descriptive registry metadata; no news records or user data are rewritten.
update public.source_registry
set display_name = 'Multi-publisher RSS fallback',
    endpoint_host = 'multiple-public-rss',
    attribution_url = 'https://feeds.bbci.co.uk/news/world/rss.xml',
    coverage_note = 'Fallback media discovery used when GDELT is unavailable. BBC topic feeds, Al Jazeera, DW, The Guardian, NPR and France 24 are queried independently with bounded requests; article publisher attribution and publication timestamps are preserved. Coverage and availability vary; publisher count is not proof of independent corroboration.',
    metadata = jsonb_build_object(
      'provider', 'Multi-publisher RSS',
      'feeds', jsonb_build_array(
        'https://feeds.bbci.co.uk/news/world/rss.xml',
        'https://feeds.bbci.co.uk/news/technology/rss.xml',
        'https://feeds.bbci.co.uk/news/business/rss.xml',
        'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml',
        'https://feeds.bbci.co.uk/news/health/rss.xml',
        'https://feeds.bbci.co.uk/news/middle_east/rss.xml',
        'https://www.aljazeera.com/xml/rss/all.xml',
        'https://rss.dw.com/rdf/rss-en-all',
        'https://www.theguardian.com/world/rss',
        'https://feeds.npr.org/1001/rss.xml',
        'https://www.france24.com/en/rss'
      ),
      'timestamp_semantics', 'publisher_publication',
      'independent_corroboration', false,
      'request_timeout_ms', 2800,
      'max_response_bytes', 1000000
    ),
    updated_at = now()
where source_key = 'bbc-news-rss';
