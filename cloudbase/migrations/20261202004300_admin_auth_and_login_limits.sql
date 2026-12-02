ALTER TABLE public.admin_sessions
  ADD COLUMN IF NOT EXISTS password_authenticated SMALLINT NOT NULL DEFAULT 0
  CHECK (password_authenticated IN (0,1));

CREATE TABLE IF NOT EXISTS public.admin_login_attempt_limits (
  source_key TEXT PRIMARY KEY,
  window_started_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 100),
  blocked_until TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_login_attempt_updated ON public.admin_login_attempt_limits(updated_at);
DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.admin_login_attempt_limits TO %I', v_role);
  END LOOP;
END;
$$;
