-- Daily per-vehicle VDP views cache for the All Dealers Make / Model / Type mix.
-- smart_final_data is ~22 GB, so a month-wide scan takes 15–20s; this narrow
-- table keeps get_all_dealers_inventory_mix_advance around a second.
-- Populated by refresh_vdp_vehicle_daily_advance(date).

CREATE TABLE IF NOT EXISTS public.smart_vdp_vehicle_daily_advance (
  report_date date   NOT NULL,
  client_id   text   NOT NULL,
  vk          text   NOT NULL,          -- UPPER(VIN, else stock #); '' when unknown
  make        text,
  model       text,
  type        text,
  condition   text,
  views       bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (report_date, client_id, vk)
);

CREATE INDEX IF NOT EXISTS idx_vdp_vehicle_daily_adv_client_date
  ON public.smart_vdp_vehicle_daily_advance (client_id, report_date);

-- Latest Scrap snapshot per dealer (units in the inventory mix).
CREATE INDEX IF NOT EXISTS idx_smart_scrap_inventory_customer_update_date
  ON public.smart_scrap_inventory (customer_id, update_date DESC);

GRANT SELECT ON public.smart_vdp_vehicle_daily_advance TO anon, authenticated, service_role;
GRANT ALL ON public.smart_vdp_vehicle_daily_advance TO service_role;

CREATE OR REPLACE FUNCTION public.refresh_vdp_vehicle_daily_advance(p_day date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '120s'
AS $$
DECLARE
  r RECORD;
  v_count integer := 0;
  v_ins integer;
BEGIN
  IF p_day IS NULL THEN RETURN 0; END IF;
  DELETE FROM public.smart_vdp_vehicle_daily_advance WHERE report_date = p_day;
  FOR r IN
    SELECT DISTINCT h.ga4_customer_id::text AS cid
    FROM public.smart_hoot_config h
    WHERE h.is_active IS TRUE
      AND COALESCE(h.ga4_customer_id::text, '') <> ''
  LOOP
    INSERT INTO public.smart_vdp_vehicle_daily_advance (
      report_date, client_id, vk, make, model, type, condition, views
    )
    SELECT
      f.report_date,
      f.client_id::text,
      COALESCE(UPPER(COALESCE(NULLIF(TRIM(f.inv_vin), ''), NULLIF(TRIM(f.inv_stock_number), ''))), ''),
      MAX(NULLIF(TRIM(f.inv_make), '')),
      MAX(NULLIF(TRIM(f.inv_model), '')),
      MAX(COALESCE(NULLIF(TRIM(f.inv_custom_type), ''), NULLIF(TRIM(f.inv_type), ''))),
      MAX(NULLIF(TRIM(f.inv_condition), '')),
      SUM(COALESCE(f.views, 0))::bigint
    FROM public.smart_final_data f
    WHERE f.client_id = r.cid
      AND f.report_date = p_day
      AND (f.ga4_page_type ILIKE 'VDP%' OR f.vdp_conditions IS TRUE)
    GROUP BY 1, 2, 3
    HAVING SUM(COALESCE(f.views, 0)) > 0;
    GET DIAGNOSTICS v_ins = ROW_COUNT;
    v_count := v_count + v_ins;
  END LOOP;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_vdp_vehicle_daily_advance(date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.refresh_vdp_vehicle_daily_advance(date) TO service_role;

-- Backfill example (run once after deploy):
-- SELECT public.refresh_vdp_vehicle_daily_advance(d::date)
-- FROM generate_series(CURRENT_DATE - 65, CURRENT_DATE, '1 day') d;
--
-- Production crons (pg_cron, UTC) — run after final_data sync + logic2 cleanup:
--   refresh-vdp-vehicle-daily-advance              → 20 11 * * * (last 10 days)
--   refresh-vdp-vehicle-daily-advance-evening      → 45 23 * * * (yesterday + today)
--   refresh-vdp-vehicle-daily-advance-weekly-prior → 30 5 * * 0  (days 10–65 back)
