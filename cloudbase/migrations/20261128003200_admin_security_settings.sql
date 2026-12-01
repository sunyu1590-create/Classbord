CREATE TABLE IF NOT EXISTS public.admin_security_settings (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  login_enabled SMALLINT NOT NULL DEFAULT 1 CHECK (login_enabled IN (0, 1)),
  password_hash TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);
INSERT INTO public.admin_security_settings (id, login_enabled, password_hash, updated_at)
VALUES (1, 1, '', '') ON CONFLICT (id) DO NOTHING;
DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.admin_security_settings TO %I', v_role);
  END LOOP;
END;
$$;
