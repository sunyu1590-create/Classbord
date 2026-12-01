-- Display presentation and content selection are independent per screen terminal.
CREATE TABLE IF NOT EXISTS public.display_device_states (
  class_id TEXT NOT NULL DEFAULT COALESCE(NULLIF(current_setting('classnote.class_id',true),''),'default')
    REFERENCES public.classes(class_id) ON DELETE CASCADE,
  terminal_id TEXT NOT NULL REFERENCES public.class_devices(terminal_id) ON DELETE CASCADE,
  settings_json TEXT NOT NULL DEFAULT '{}',
  config_revision INTEGER NOT NULL DEFAULT 0,
  control_source TEXT NOT NULL DEFAULT 'history' CHECK (control_source IN ('history','queue')),
  current_entry_id BIGINT,
  current_page INTEGER NOT NULL DEFAULT 1 CHECK (current_page BETWEEN 1 AND 1000),
  control_revision INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (class_id, terminal_id)
);
CREATE INDEX IF NOT EXISTS idx_display_device_states_terminal ON public.display_device_states(terminal_id);
ALTER TABLE public.display_device_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.display_device_states FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS display_device_states_class_scope ON public.display_device_states;
CREATE POLICY display_device_states_class_scope ON public.display_device_states
  USING (class_id=public.classnote_current_class_id())
  WITH CHECK (class_id=public.classnote_current_class_id());
DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.display_device_states TO %I',v_role);
  END LOOP;
END;
$$;
