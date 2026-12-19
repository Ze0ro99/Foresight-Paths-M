-- Keep catalog and Pi chain read models strictly read-only to client roles.
-- The affected views use security_invoker=true; this change also removes
-- unnecessary view/table DML grants and preserves SELECT for public dashboards.
REVOKE ALL PRIVILEGES ON TABLE
  public.agent_catalog_templates,
  public.agent_catalog_counts,
  public.pi_chain_activity_windows,
  public.pi_chain_indexer_status,
  public.pi_chain_network_overview,
  public.pi_chain_recent_activity
  FROM anon, authenticated;

GRANT SELECT ON TABLE
  public.agent_catalog_templates,
  public.agent_catalog_counts,
  public.pi_chain_activity_windows,
  public.pi_chain_indexer_status,
  public.pi_chain_network_overview,
  public.pi_chain_recent_activity
  TO anon, authenticated;

-- The Community/Voice migrations precede this file in repository order.
-- Remove the default PUBLIC/anon execute grants before those features are
-- accepted and applied to Mainnet; authenticated Pi OIDC users retain access.
REVOKE ALL PRIVILEGES ON FUNCTION public.community_is_moderator()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.community_is_moderator()
  TO authenticated, service_role;

REVOKE ALL PRIVILEGES ON FUNCTION public.community_moderate_message(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.community_moderate_message(uuid, text, text)
  TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
