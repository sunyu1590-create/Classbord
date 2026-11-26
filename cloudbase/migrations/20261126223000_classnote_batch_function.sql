CREATE OR REPLACE FUNCTION public.classnote_batch(p_queries jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_sql text;
  v_count integer := 0;
BEGIN
  IF jsonb_typeof(p_queries) <> 'array' THEN
    RAISE EXCEPTION 'p_queries must be a JSON array';
  END IF;

  FOR v_sql IN SELECT jsonb_array_elements_text(p_queries)
  LOOP
    EXECUTE v_sql;
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.classnote_batch(jsonb) FROM PUBLIC;

DO $$
DECLARE
  v_role text;
BEGIN
  FOR v_role IN
    SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%'
  LOOP
    EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', v_role);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', v_role);
    EXECUTE format('GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO %I', v_role);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.classnote_batch(jsonb) TO %I', v_role);
  END LOOP;
END;
$$;
