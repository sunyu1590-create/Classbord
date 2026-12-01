CREATE TABLE IF NOT EXISTS public.class_schedule_specials (
  id BIGSERIAL PRIMARY KEY,
  schedule_date TEXT NOT NULL CHECK (schedule_date ~ '^\d{4}-\d{2}-\d{2}$'),
  action TEXT NOT NULL CHECK (action IN ('add','cancel')),
  course_id BIGINT NOT NULL DEFAULT 0,
  title TEXT NOT NULL DEFAULT '',
  start_time TEXT NOT NULL DEFAULT '',
  end_time TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((action='cancel' AND course_id > 0) OR (action='add' AND length(title) BETWEEN 1 AND 120 AND start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND start_time < end_time))
);
CREATE INDEX IF NOT EXISTS idx_class_schedule_specials_date ON public.class_schedule_specials(schedule_date,action);

CREATE TABLE IF NOT EXISTS public.display_plans (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  weekdays_json TEXT NOT NULL DEFAULT '[]',
  plan_date TEXT NOT NULL DEFAULT '',
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0,
  enabled SMALLINT NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND start_time < end_time)
);
CREATE INDEX IF NOT EXISTS idx_display_plans_enabled ON public.display_plans(enabled,priority,start_time);

CREATE TABLE IF NOT EXISTS public.display_scenarios (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  icon TEXT NOT NULL DEFAULT 'monitor-play',
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.workspace_preferences (
  id SMALLINT PRIMARY KEY CHECK (id=1),
  quick_tools_json TEXT NOT NULL DEFAULT '[]',
  recent_items_json TEXT NOT NULL DEFAULT '[]',
  search_history_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);
INSERT INTO public.workspace_preferences(id,quick_tools_json,recent_items_json,search_history_json,updated_at)
VALUES(1,'["courses","timers","announcements","whiteboard","media","tasks","layouts","plans"]','[]','[]','')
ON CONFLICT(id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.information_layouts (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  preset TEXT NOT NULL DEFAULT 'custom',
  widgets_json TEXT NOT NULL DEFAULT '[]',
  active SMALLINT NOT NULL DEFAULT 0 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_information_layout_active ON public.information_layouts(active,id);

CREATE TABLE IF NOT EXISTS public.whiteboard_state (
  id SMALLINT PRIMARY KEY CHECK (id=1),
  document_json TEXT NOT NULL DEFAULT '{"strokes":[],"redo":[]}',
  revision BIGINT NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
INSERT INTO public.whiteboard_state(id,document_json,revision,updated_at)
VALUES(1,'{"strokes":[],"redo":[]}',0,'')
ON CONFLICT(id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.media_assets (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('image','video','pdf')),
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  bytes BIGINT NOT NULL CHECK (bytes > 0),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS public.display_media_queue (
  id BIGSERIAL PRIMARY KEY,
  media_id TEXT NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 12 CHECK (duration_seconds BETWEEN 3 AND 3600),
  fit TEXT NOT NULL DEFAULT 'contain' CHECK (fit IN ('contain','cover'))
);
CREATE INDEX IF NOT EXISTS idx_display_media_position ON public.display_media_queue(position);

CREATE TABLE IF NOT EXISTS public.whiteboard_snapshots (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  document_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_whiteboard_snapshots_created ON public.whiteboard_snapshots(created_at DESC,id DESC);

DO $$
DECLARE v_role text;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%'
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.class_schedule_specials TO %I', v_role);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.display_plans TO %I', v_role);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.display_scenarios TO %I', v_role);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_preferences TO %I', v_role);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.information_layouts TO %I', v_role);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.whiteboard_state TO %I', v_role);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.media_assets TO %I', v_role);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.display_media_queue TO %I', v_role);
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.class_schedule_specials_id_seq, public.display_plans_id_seq, public.display_scenarios_id_seq, public.information_layouts_id_seq, public.display_media_queue_id_seq TO %I', v_role);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.whiteboard_snapshots TO %I', v_role);
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.whiteboard_snapshots_id_seq TO %I', v_role);
  END LOOP;
END;
$$;
