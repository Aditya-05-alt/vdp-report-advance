-- All Dealers: Make / Model / Type inventory mix (Units × VDP views).
-- Units = current inventory: Hoot live, else the latest Scrap snapshot per dealer.
-- VDP   = smart_vdp_vehicle_daily_advance (daily cache of smart_final_data VDP
--         views), matched per vehicle (VIN, else stock #). Vehicles no longer in
--         stock keep their views under the attributes recorded in final data.
-- Returns one row per dealer × make × model × type × condition; the UI groups
-- further (on-screen tables sum across dealers; the workbook keeps them split).

DROP FUNCTION IF EXISTS public.get_all_dealers_inventory_mix_json_advance(date, date, text[]);
DROP FUNCTION IF EXISTS public.get_all_dealers_inventory_mix_advance(date, date, text[]);

CREATE OR REPLACE FUNCTION public.get_all_dealers_inventory_mix_advance(
  p_from       date,
  p_to         date,
  p_client_ids text[] DEFAULT NULL
)
RETURNS TABLE (
  client_id  text,
  make       text,
  model      text,
  type       text,
  condition  text,
  units      bigint,
  vdp        bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '30s'
AS $$
DECLARE
  v_all boolean := COALESCE(array_length(p_client_ids, 1), 0) = 0;
BEGIN
  IF p_from IS NULL OR p_to IS NULL OR p_from > p_to THEN
    RAISE EXCEPTION 'Invalid date range: % .. %', p_from, p_to;
  END IF;

  RETURN QUERY
  WITH hoot AS (
    SELECT DISTINCT ON (h.ga4_customer_id, vk)
      h.ga4_customer_id::text AS cid,
      UPPER(COALESCE(NULLIF(TRIM(h.vin), ''), NULLIF(TRIM(h.stock_number), ''))) AS vk,
      NULLIF(TRIM(h.make), '')      AS i_make,
      NULLIF(TRIM(h.model), '')     AS i_model,
      NULLIF(TRIM(h.type_), '')     AS i_type,
      NULLIF(TRIM(h.condition), '') AS i_condition
    FROM public.smart_hoot_inventory_live h
    WHERE (v_all OR h.ga4_customer_id = ANY (p_client_ids))
      AND COALESCE(NULLIF(TRIM(h.vin), ''), NULLIF(TRIM(h.stock_number), '')) IS NOT NULL
    ORDER BY h.ga4_customer_id, vk, h.synced_at DESC NULLS LAST
  ),
  hoot_dealers AS (
    SELECT DISTINCT cid FROM hoot
  ),
  dealers AS (
    SELECT DISTINCT hc.ga4_customer_id::text AS cid
    FROM public.smart_hoot_config hc
    WHERE hc.is_active IS TRUE
      AND COALESCE(hc.ga4_customer_id::text, '') <> ''
      AND (v_all OR hc.ga4_customer_id::text = ANY (p_client_ids))
  ),
  scrap_latest AS (
    SELECT dl.cid, x.d
    FROM dealers dl
    CROSS JOIN LATERAL (
      SELECT s.update_date AS d
      FROM public.smart_scrap_inventory s
      WHERE s.customer_id = dl.cid
      ORDER BY s.update_date DESC
      LIMIT 1
    ) x
    WHERE dl.cid NOT IN (SELECT cid FROM hoot_dealers)
  ),
  scrap AS (
    SELECT DISTINCT ON (s.customer_id, vk)
      s.customer_id::text AS cid,
      UPPER(COALESCE(NULLIF(TRIM(s.vin), ''), NULLIF(TRIM(s.stock_number), ''))) AS vk,
      NULLIF(TRIM(s.make), '')      AS i_make,
      NULLIF(TRIM(s.model), '')     AS i_model,
      NULLIF(TRIM(s.type_), '')     AS i_type,
      NULLIF(TRIM(s.condition), '') AS i_condition
    FROM scrap_latest sl
    INNER JOIN public.smart_scrap_inventory s
      ON s.customer_id = sl.cid
     AND s.update_date = sl.d
    WHERE COALESCE(NULLIF(TRIM(s.vin), ''), NULLIF(TRIM(s.stock_number), '')) IS NOT NULL
    ORDER BY s.customer_id, vk, s.updated_at DESC NULLS LAST
  ),
  inventory AS (
    SELECT * FROM hoot
    UNION ALL
    SELECT * FROM scrap
  ),
  views_by_vehicle AS (
    SELECT
      c.client_id AS cid,
      NULLIF(c.vk, '')        AS vk,
      MAX(c.make)             AS f_make,
      MAX(c.model)            AS f_model,
      MAX(c.type)             AS f_type,
      MAX(c.condition)        AS f_condition,
      SUM(c.views)::bigint    AS views
    FROM public.smart_vdp_vehicle_daily_advance c
    WHERE c.report_date BETWEEN p_from AND p_to
      AND (v_all OR c.client_id = ANY (p_client_ids))
    GROUP BY c.client_id, c.vk
  ),
  combined AS (
    SELECT
      COALESCE(i.cid, v.cid)                    AS c_cid,
      COALESCE(i.i_make, v.f_make, 'Unknown')   AS c_make,
      COALESCE(i.i_model, v.f_model, 'Unknown') AS c_model,
      COALESCE(i.i_type, v.f_type, 'Unknown')   AS c_type,
      COALESCE(i.i_condition, v.f_condition, '') AS c_condition_raw,
      CASE WHEN i.vk IS NOT NULL THEN 1 ELSE 0 END AS c_unit,
      COALESCE(v.views, 0)::bigint AS c_views
    FROM inventory i
    FULL OUTER JOIN views_by_vehicle v
      ON v.cid = i.cid
     AND v.vk = i.vk
  ),
  normalized AS (
    SELECT
      c_cid,
      lower(c_make)  AS k_make,
      lower(c_model) AS k_model,
      lower(c_type)  AS k_type,
      c_make, c_model, c_type,
      CASE
        WHEN UPPER(c_condition_raw) LIKE 'NEW%' THEN 'New'
        WHEN UPPER(c_condition_raw) LIKE 'USED%'
          OR UPPER(c_condition_raw) LIKE 'PRE%OWN%' THEN 'Used'
        ELSE 'Unknown'
      END AS c_condition,
      c_unit,
      c_views
    FROM combined
  )
  SELECT
    n.c_cid                                  AS client_id,
    mode() WITHIN GROUP (ORDER BY n.c_make)  AS make,
    mode() WITHIN GROUP (ORDER BY n.c_model) AS model,
    mode() WITHIN GROUP (ORDER BY n.c_type)  AS type,
    n.c_condition                    AS condition,
    SUM(n.c_unit)::bigint            AS units,
    SUM(n.c_views)::bigint           AS vdp
  FROM normalized n
  GROUP BY n.c_cid, n.k_make, n.k_model, n.k_type, n.c_condition
  HAVING SUM(n.c_unit) > 0 OR SUM(n.c_views) > 0
  ORDER BY SUM(n.c_views) DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_all_dealers_inventory_mix_advance(date, date, text[])
  FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_all_dealers_inventory_mix_advance(date, date, text[])
  TO anon, authenticated, service_role;

-- Single-row JSON wrapper so the API gets all ~9k rows in one call
-- (PostgREST caps table results at 1000 rows per request).
CREATE OR REPLACE FUNCTION public.get_all_dealers_inventory_mix_json_advance(
  p_from       date,
  p_to         date,
  p_client_ids text[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '30s'
AS $$
  SELECT COALESCE(jsonb_agg(to_jsonb(m)), '[]'::jsonb)
  FROM public.get_all_dealers_inventory_mix_advance(p_from, p_to, p_client_ids) m;
$$;

REVOKE ALL ON FUNCTION public.get_all_dealers_inventory_mix_json_advance(date, date, text[])
  FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_all_dealers_inventory_mix_json_advance(date, date, text[])
  TO anon, authenticated, service_role;
