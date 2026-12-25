\set ON_ERROR_STOP on
SET ROLE service_role;

DO $contract$
DECLARE
  v_result jsonb;
  v_ids text[] := ARRAY['referred-01','referred-02','referred-03','referred-04','referred-05'];
  v_records jsonb;
  v_records_17 jsonb;
  v_duplicate_records jsonb;
  v_uid text;
  v_i integer;
  v_expiry_before timestamptz;
  v_expiry_after timestamptz;
  v_count integer;
BEGIN
  -- Permission and RLS assertions: private campaign and legacy claim data
  -- cannot be read or executed by anon/authenticated roles.
  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('pi_community_compensation_campaigns'),
      ('pi_community_compensation_nominations'),
      ('pi_community_compensation_confirmations'),
      ('pi_community_compensation_rewards'),
      ('pi_legacy_paid_account_claims')
    ) AS t(table_name)
    WHERE
      pg_catalog.has_table_privilege('anon', 'public.' || t.table_name, 'SELECT')
      OR pg_catalog.has_table_privilege('anon', 'public.' || t.table_name, 'INSERT')
      OR pg_catalog.has_table_privilege('anon', 'public.' || t.table_name, 'UPDATE')
      OR pg_catalog.has_table_privilege('anon', 'public.' || t.table_name, 'DELETE')
      OR pg_catalog.has_table_privilege('authenticated', 'public.' || t.table_name, 'SELECT')
      OR pg_catalog.has_table_privilege('authenticated', 'public.' || t.table_name, 'INSERT')
      OR pg_catalog.has_table_privilege('authenticated', 'public.' || t.table_name, 'UPDATE')
      OR pg_catalog.has_table_privilege('authenticated', 'public.' || t.table_name, 'DELETE')
  ) THEN
    RAISE EXCEPTION 'ANON_OR_AUTHENTICATED_TABLE_PRIVILEGE_PRESENT';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('pi_community_compensation_campaigns'),
      ('pi_community_compensation_nominations'),
      ('pi_community_compensation_confirmations'),
      ('pi_community_compensation_rewards'),
      ('pi_legacy_paid_account_claims')
    ) AS t(table_name)
    WHERE NOT pg_catalog.has_table_privilege('service_role', 'public.' || t.table_name, 'SELECT')
       OR NOT pg_catalog.has_table_privilege('service_role', 'public.' || t.table_name, 'INSERT')
       OR NOT pg_catalog.has_table_privilege('service_role', 'public.' || t.table_name, 'UPDATE')
       OR NOT pg_catalog.has_table_privilege('service_role', 'public.' || t.table_name, 'DELETE')
  ) THEN
    RAISE EXCEPTION 'SERVICE_ROLE_TABLE_GRANTS_MISSING';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_class
    WHERE oid IN (
      'public.pi_community_compensation_campaigns'::regclass,
      'public.pi_community_compensation_nominations'::regclass,
      'public.pi_community_compensation_confirmations'::regclass,
      'public.pi_community_compensation_rewards'::regclass,
      'public.pi_legacy_paid_account_claims'::regclass
    )
    AND NOT relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS_NOT_ENABLED_FOR_PRIVATE_CAMPAIGN_TABLE';
  END IF;

  IF pg_catalog.has_function_privilege(
       'anon', 'public.submit_pi_community_compensation_nominations(text,text[])', 'EXECUTE'
     )
     OR pg_catalog.has_function_privilege(
       'authenticated', 'public.claim_pi_legacy_paid_account(text)', 'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'UNAUTHENTICATED_ROLE_CAN_EXECUTE_PRIVATE_RPC';
  END IF;

  IF NOT pg_catalog.has_function_privilege(
       'service_role', 'public.submit_pi_community_compensation_nominations(text,text[])', 'EXECUTE'
     )
     OR NOT pg_catalog.has_function_privilege(
       'service_role', 'public.claim_pi_legacy_paid_account(text)', 'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'SERVICE_ROLE_RPC_GRANT_MISSING';
  END IF;

  IF (
    SELECT bool_or(p.prosecdef)
    FROM pg_catalog.pg_proc p
    WHERE p.oid IN (
      'public.award_pi_community_compensation(text)'::regprocedure,
      'public.submit_pi_community_compensation_nominations(text,text[])'::regprocedure,
      'public.confirm_pi_community_compensation_referrer(text,text)'::regprocedure,
      'public.claim_pi_legacy_paid_account(text)'::regprocedure
    )
  ) THEN
    RAISE EXCEPTION 'PRIVATE_RPC_MUST_REMAIN_SECURITY_INVOKER';
  END IF;

  -- Seed five distinct, already-enrolled referees and their referrer.
  INSERT INTO public.pi_referral_profiles (pi_uid, referral_code)
  VALUES
    ('referrer-01','0000000000000001'),
    ('referred-01','0000000000000002'),
    ('referred-02','0000000000000003'),
    ('referred-03','0000000000000004'),
    ('referred-04','0000000000000005'),
    ('referred-05','0000000000000006');

  v_result := public.submit_pi_community_compensation_nominations(
    'referrer-01', ARRAY['referred-01','referred-02','referred-03','referred-04']
  );
  IF v_result ->> 'status' <> 'exactly_five_ids_required' THEN
    RAISE EXCEPTION 'EXPECTED_EXACTLY_FIVE_IDS_REQUIRED, GOT %', v_result;
  END IF;

  v_result := public.submit_pi_community_compensation_nominations(
    'referrer-not-enrolled', v_ids
  );
  IF v_result ->> 'status' <> 'referrer_not_enrolled' THEN
    RAISE EXCEPTION 'EXPECTED_REFERRER_NOT_ENROLLED, GOT %', v_result;
  END IF;

  v_result := public.submit_pi_community_compensation_nominations(
    'referrer-01', ARRAY['referred-01','referred-01','referred-03','referred-04','referred-05']
  );
  IF v_result ->> 'status' <> 'invalid_or_duplicate_ids' THEN
    RAISE EXCEPTION 'EXPECTED_DUPLICATE_UID_REJECTION, GOT %', v_result;
  END IF;

  v_result := public.submit_pi_community_compensation_nominations(
    'referrer-01', ARRAY['referrer-01','referred-02','referred-03','referred-04','referred-05']
  );
  IF v_result ->> 'status' <> 'invalid_or_duplicate_ids' THEN
    RAISE EXCEPTION 'EXPECTED_SELF_REFERRAL_REJECTION, GOT %', v_result;
  END IF;

  v_result := public.submit_pi_community_compensation_nominations(
    'referrer-01', ARRAY['missing-01','missing-02','missing-03','missing-04','missing-05']
  );
  IF v_result ->> 'status' <> 'all_five_users_must_sign_in_first' THEN
    RAISE EXCEPTION 'EXPECTED_ALL_FIVE_ENROLLED, GOT %', v_result;
  END IF;

  v_result := public.submit_pi_community_compensation_nominations('referrer-01', v_ids);
  IF v_result ->> 'status' <> 'submitted'
     OR (v_result ->> 'nominatedCount')::integer <> 5 THEN
    RAISE EXCEPTION 'EXPECTED_FIVE_NOMINATIONS, GOT %', v_result;
  END IF;

  v_result := public.submit_pi_community_compensation_nominations('referrer-01', v_ids);
  IF v_result ->> 'status' <> 'campaign_submission_already_used' THEN
    RAISE EXCEPTION 'EXPECTED_ONE_TIME_NOMINATION_GUARD, GOT %', v_result;
  END IF;

  v_result := public.confirm_pi_community_compensation_referrer('referred-01', 'wrong-referrer');
  IF v_result ->> 'status' <> 'no_matching_nomination' THEN
    RAISE EXCEPTION 'EXPECTED_MATCHING_NOMINATION_GUARD, GOT %', v_result;
  END IF;

  FOR v_i IN 1..5 LOOP
    v_uid := 'referred-' || pg_catalog.lpad(v_i::text, 2, '0');
    v_result := public.confirm_pi_community_compensation_referrer(v_uid, 'referrer-01');
    IF v_i < 5 AND v_result ->> 'status' <> 'confirmed' THEN
      RAISE EXCEPTION 'EXPECTED_CONFIRMED_FOR_%: %', v_uid, v_result;
    END IF;
    IF v_i = 5 AND v_result ->> 'status' <> 'awarded' THEN
      RAISE EXCEPTION 'EXPECTED_AWARD_ON_FIFTH_CONFIRMATION: %', v_result;
    END IF;
  END LOOP;

  v_result := public.get_pi_community_compensation_status('referrer-01');
  IF v_result ->> 'nominatedCount' <> '5'
     OR v_result ->> 'confirmedCount' <> '5'
     OR v_result ->> 'rewarded' <> 'true'
     OR v_result ->> 'rewardDays' <> '45' THEN
    RAISE EXCEPTION 'COMMUNITY_45_DAY_REWARD_NOT_RECONCILED: %', v_result;
  END IF;

  SELECT expires_at INTO v_expiry_before
  FROM public.pi_subscription_entitlements WHERE owner_pi_uid='referrer-01';
  v_result := public.award_pi_community_compensation('referrer-01');
  IF v_result ->> 'status' <> 'already_awarded' THEN
    RAISE EXCEPTION 'EXPECTED_IDEMPOTENT_AWARD: %', v_result;
  END IF;
  v_result := public.confirm_pi_community_compensation_referrer('referred-01', 'referrer-01');
  SELECT expires_at INTO v_expiry_after
  FROM public.pi_subscription_entitlements WHERE owner_pi_uid='referrer-01';
  IF v_expiry_after <> v_expiry_before THEN
    RAISE EXCEPTION 'DUPLICATE_CONFIRMATION_EXTENDED_ENTITLEMENT';
  END IF;

  -- Existing historical attribution cannot be overwritten by a campaign.
  INSERT INTO public.pi_referral_profiles (pi_uid, referral_code)
  VALUES
    ('other-referrer','0000000000000007'),
    ('historical-referrer','0000000000000008'),
    ('mismatch-01','0000000000000009'),
    ('mismatch-02','0000000000000010'),
    ('mismatch-03','0000000000000011'),
    ('mismatch-04','0000000000000012'),
    ('mismatch-05','0000000000000013');

  INSERT INTO public.pi_referrals (referred_pi_uid, referrer_pi_uid, referral_code)
  VALUES ('mismatch-01','historical-referrer','0000000000000008');

  v_result := public.submit_pi_community_compensation_nominations(
    'other-referrer', ARRAY['mismatch-01','mismatch-02','mismatch-03','mismatch-04','mismatch-05']
  );
  IF v_result ->> 'status' <> 'submitted' THEN
    RAISE EXCEPTION 'SECOND_NON_OVERLAPPING_CAMPAIGN_GROUP_FAILED: %', v_result;
  END IF;

  v_result := public.confirm_pi_community_compensation_referrer('mismatch-01','other-referrer');
  IF v_result ->> 'status' <> 'existing_referral_attribution_mismatch' THEN
    RAISE EXCEPTION 'HISTORICAL_ATTRIBUTION_WAS_NOT_PRESERVED: %', v_result;
  END IF;

  -- Build exactly 18 synthetic, unique rows with Pi-address-shaped values.
  SELECT pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'pi_uid', 'legacy-uid-' || pg_catalog.lpad(g.i::text, 2, '0'),
      'wallet_address', 'G' || pg_catalog.repeat(pg_catalog.substr('ABCDEFGHJKLMNPQRSTUVWXYZ234567', g.i, 1), 55),
      'payment_id', 'legacy-payment-' || pg_catalog.lpad(g.i::text, 2, '0'),
      'txid', pg_catalog.md5('legacy-tx-' || g.i::text) || pg_catalog.md5('legacy-tx-extra-' || g.i::text),
      'amount_stroops', 1000,
      'payment_memo', 'Foresight Paths Premium — 30 days'
    )
    ORDER BY g.i
  ) INTO v_records
  FROM pg_catalog.generate_series(1,18) AS g(i);

  SELECT pg_catalog.jsonb_agg(item ORDER BY ordinality)
    INTO v_records_17
    FROM pg_catalog.jsonb_array_elements(v_records) WITH ORDINALITY AS x(item, ordinality)
   WHERE ordinality <= 17;

  v_result := public.import_pi_legacy_paid_accounts('admin-pi-uid', v_records_17);
  IF v_result ->> 'status' <> 'exactly_18_verified_payments_required' THEN
    RAISE EXCEPTION 'EXPECTED_EXACTLY_18_IMPORT_GUARD: %', v_result;
  END IF;

  v_duplicate_records := pg_catalog.jsonb_set(
    v_records,
    '{17,pi_uid}',
    pg_catalog.to_jsonb(v_records -> 0 ->> 'pi_uid'),
    false
  );
  v_result := public.import_pi_legacy_paid_accounts('admin-pi-uid', v_duplicate_records);
  IF v_result ->> 'status' <> 'invalid_or_duplicate_import_rows' THEN
    RAISE EXCEPTION 'EXPECTED_DUPLICATE_IMPORT_REJECTION: %', v_result;
  END IF;

  INSERT INTO public.pi_subscription_entitlements (
    owner_pi_uid, plan_key, status, started_at, expires_at,
    last_payment_id, entitlement_source, updated_at
  ) VALUES (
    'legacy-uid-02','monthly-30d','active',
    pg_catalog.now() - interval '5 days',
    pg_catalog.now() + interval '10 days',
    'existing-verified-payment','pi_paid',pg_catalog.now()
  );

  v_result := public.import_pi_legacy_paid_accounts('admin-pi-uid', v_records);
  IF v_result ->> 'status' <> 'imported'
     OR (v_result ->> 'importedCount')::integer <> 18 THEN
    RAISE EXCEPTION 'EXPECTED_ATOMIC_18_ROW_IMPORT: %', v_result;
  END IF;

  v_result := public.import_pi_legacy_paid_accounts('admin-pi-uid', v_records);
  IF v_result ->> 'status' <> 'already_imported' THEN
    RAISE EXCEPTION 'EXPECTED_IDEMPOTENT_18_ROW_IMPORT: %', v_result;
  END IF;

  v_result := public.claim_pi_legacy_paid_account('legacy-uid-01');
  IF v_result ->> 'status' <> 'granted' OR (v_result ->> 'rewardDays')::integer <> 30 THEN
    RAISE EXCEPTION 'EXPECTED_30_DAY_LEGACY_CLAIM: %', v_result;
  END IF;

  v_result := public.claim_pi_legacy_paid_account('legacy-uid-02');
  IF v_result ->> 'status' <> 'granted' THEN
    RAISE EXCEPTION 'EXPECTED_EXISTING_ENTITLEMENT_EXTENSION: %', v_result;
  END IF;

  SELECT expires_at INTO v_expiry_before
  FROM public.pi_subscription_entitlements WHERE owner_pi_uid='legacy-uid-01';

  v_result := public.claim_pi_legacy_paid_account('legacy-uid-01');
  SELECT expires_at INTO v_expiry_after
  FROM public.pi_subscription_entitlements WHERE owner_pi_uid='legacy-uid-01';
  IF v_result ->> 'status' <> 'already_claimed' OR v_expiry_after <> v_expiry_before THEN
    RAISE EXCEPTION 'LEGACY_CLAIM_IS_NOT_IDEMPOTENT: %', v_result;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.pi_subscription_entitlements
    WHERE owner_pi_uid='legacy-uid-02'
      AND entitlement_source='mixed'
      AND expires_at > pg_catalog.now() + interval '39 days'
      AND expires_at < pg_catalog.now() + interval '41 days'
  ) THEN
    RAISE EXCEPTION 'EXISTING_PAID_ENTITLEMENT_WAS_NOT_EXTENDED_BY_30_DAYS';
  END IF;

  v_result := public.claim_pi_legacy_paid_account('not-eligible-user');
  IF v_result ->> 'status' <> 'not_eligible' THEN
    RAISE EXCEPTION 'NON_ELIGIBLE_UID_RECEIVED_LEGACY_CLAIM: %', v_result;
  END IF;

  v_result := public.get_pi_legacy_paid_import_status();
  IF v_result ->> 'importedCount' <> '18'
     OR v_result ->> 'claimedCount' <> '2'
     OR v_result ->> 'unclaimedCount' <> '16' THEN
    RAISE EXCEPTION 'LEGACY_IMPORT_STATUS_COUNT_MISMATCH: %', v_result;
  END IF;
END
$contract$;

RESET ROLE;

SELECT 'v2.1.0 PostgreSQL 17 migration contract: PASS' AS result;
