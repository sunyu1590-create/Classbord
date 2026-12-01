CREATE TABLE IF NOT EXISTS public.device_pairing_attempt_limits (
  attempt_key TEXT PRIMARY KEY,
  window_started_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 20),
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pairing_attempt_updated ON public.device_pairing_attempt_limits(updated_at);
DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.device_pairing_attempt_limits TO %I', v_role);
  END LOOP;
END;
$$;
