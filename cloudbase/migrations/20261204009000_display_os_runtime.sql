-- Display OS has independent, class- and terminal-scoped configuration and runtime selection.
-- Existing Classic OS settings are intentionally not migrated or overwritten.
CREATE TABLE IF NOT EXISTS public.display_os_configs (
  class_id TEXT NOT NULL DEFAULT COALESCE(NULLIF(current_setting('classnote.class_id',true),''),'default'),
  scope_key TEXT NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 1,
  revision BIGINT NOT NULL DEFAULT 1,
  config_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (class_id, scope_key)
);
CREATE TABLE IF NOT EXISTS public.display_os_systems (
  class_id TEXT NOT NULL DEFAULT COALESCE(NULLIF(current_setting('classnote.class_id',true),''),'default'),
  terminal_id TEXT NOT NULL,
  active_system TEXT NOT NULL DEFAULT 'classic' CHECK (active_system IN ('classic','display-os')),
  desired_system TEXT NOT NULL DEFAULT 'classic' CHECK (desired_system IN ('classic','display-os')),
  system_revision BIGINT NOT NULL DEFAULT 0,
  applied_config_revision BIGINT NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (class_id, terminal_id)
);
CREATE INDEX IF NOT EXISTS idx_display_os_systems_terminal ON public.display_os_systems(terminal_id);
ALTER TABLE public.display_os_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.display_os_configs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS display_os_configs_class_scope ON public.display_os_configs;
CREATE POLICY display_os_configs_class_scope ON public.display_os_configs
  USING (class_id=public.classnote_current_class_id())
  WITH CHECK (class_id=public.classnote_current_class_id());
ALTER TABLE public.display_os_systems ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.display_os_systems FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS display_os_systems_class_scope ON public.display_os_systems;
CREATE POLICY display_os_systems_class_scope ON public.display_os_systems
  USING (class_id=public.classnote_current_class_id())
  WITH CHECK (class_id=public.classnote_current_class_id());
DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.display_os_configs TO %I',v_role);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.display_os_systems TO %I',v_role);
  END LOOP;
END;
$$;
