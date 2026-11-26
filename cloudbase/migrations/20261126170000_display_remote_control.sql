CREATE TABLE IF NOT EXISTS public.display_state (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  settings TEXT NOT NULL,
  config_revision BIGINT NOT NULL DEFAULT 1,
  control_source TEXT NOT NULL DEFAULT 'history' CHECK (control_source IN ('history', 'queue')),
  current_entry_id BIGINT,
  current_page INTEGER NOT NULL DEFAULT 1 CHECK (current_page >= 1),
  control_revision BIGINT NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

INSERT INTO public.display_state (
  id, settings, config_revision, control_source, current_entry_id, current_page, control_revision, updated_at
) VALUES (
  1,
  '{"mode":"standard","theme":"dark","title_size":58,"body_size":30,"line_height":1.7,"library_visible":true,"library_width":23,"show_brand":true,"show_clock":true,"hide_header_in_immersive":false,"auto_standby":false,"empty_strategy":"latest","wake_on_publish":true,"auto_page_turn":false,"page_interval":12}',
  1, 'history', NULL, 1, 1, now()::text
) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.display_terminals (
  terminal_id TEXT PRIMARY KEY,
  terminal_kind TEXT NOT NULL DEFAULT 'screen' CHECK (terminal_kind IN ('screen', 'preview')),
  last_seen TEXT NOT NULL,
  entry_id BIGINT,
  current_page INTEGER NOT NULL DEFAULT 1,
  mode TEXT NOT NULL DEFAULT 'standard',
  config_revision BIGINT NOT NULL DEFAULT 1,
  control_revision BIGINT NOT NULL DEFAULT 1
);

DO $$
DECLARE
  v_role text;
BEGIN
  FOR v_role IN
    SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%'
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.display_state TO %I', v_role);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.display_terminals TO %I', v_role);
  END LOOP;
END;
$$;
