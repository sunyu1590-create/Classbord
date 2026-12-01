CREATE TABLE IF NOT EXISTS public.display_config_presets (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 120),
  settings_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS public.display_config_history (
  id BIGSERIAL PRIMARY KEY,
  actor_sid TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('settings','preset')),
  from_settings_json TEXT NOT NULL,
  to_settings_json TEXT NOT NULL,
  is_undone SMALLINT NOT NULL DEFAULT 0 CHECK (is_undone IN (0,1)),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_display_config_history_actor ON public.display_config_history(actor_sid,id DESC);
DO $$
DECLARE v_role text;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%'
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.display_config_presets, public.display_config_history TO %I', v_role);
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.display_config_presets_id_seq, public.display_config_history_id_seq TO %I', v_role);
  END LOOP;
END;
$$;
