-- Multi-class data boundary. Existing records become the default class before
-- row-level security is enabled. Runtime statements set classnote.class_id in
-- a transaction-local PostgreSQL setting through classnote_scoped_execute.
CREATE TABLE IF NOT EXISTS public.classes (
  class_id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  class_code TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_classes_code ON public.classes(upper(class_code)) WHERE class_code <> '';
INSERT INTO public.classes(class_id,name,class_code,notes,status,created_at,updated_at)
VALUES ('default','默认班级','DEFAULT','由单班级版本自动迁入。','active',now()::text,now()::text)
ON CONFLICT(class_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.class_members (
  class_id TEXT NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  member_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'class_admin' CHECK (role IN ('system_admin','class_admin','teacher','viewer')),
  created_at TEXT NOT NULL,
  PRIMARY KEY(class_id,member_id)
);

CREATE TABLE IF NOT EXISTS public.class_devices (
  terminal_id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES public.classes(class_id) ON DELETE RESTRICT,
  terminal_name TEXT NOT NULL DEFAULT '教室大屏',
  credential_hash TEXT,
  status TEXT NOT NULL DEFAULT 'bound' CHECK (status IN ('bound','unbound')),
  first_seen TEXT NOT NULL DEFAULT '',
  last_seen TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_class_devices_class ON public.class_devices(class_id,status,terminal_id);

CREATE TABLE IF NOT EXISTS public.device_pairing_codes (
  code_hash TEXT PRIMARY KEY,
  terminal_id TEXT NOT NULL,
  terminal_name TEXT NOT NULL DEFAULT '教室大屏',
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 10),
  consumed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_device_pairing_expiry ON public.device_pairing_codes(expires_at);

CREATE TABLE IF NOT EXISTS public.class_wallpapers (
  class_id TEXT PRIMARY KEY REFERENCES public.classes(class_id) ON DELETE CASCADE,
  wallpaper_id TEXT NOT NULL DEFAULT 'built-in:default',
  settings_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS public.device_wallpaper_overrides (
  terminal_id TEXT PRIMARY KEY REFERENCES public.class_devices(terminal_id) ON DELETE CASCADE,
  class_id TEXT NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  wallpaper_id TEXT NOT NULL,
  settings_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_device_wallpaper_class ON public.device_wallpaper_overrides(class_id);

CREATE TABLE IF NOT EXISTS public.class_backup_records (
  backup_id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('manual','pre-restore','scheduled')),
  bytes BIGINT NOT NULL DEFAULT 0 CHECK (bytes >= 0),
  status TEXT NOT NULL CHECK (status IN ('complete','failed')),
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_class_backups_created ON public.class_backup_records(class_id,created_at DESC);

ALTER TABLE public.admin_sessions ADD COLUMN IF NOT EXISTS active_class_id TEXT NOT NULL DEFAULT 'default';

-- Add a tenant key to every existing business table. The default preserves
-- background jobs and older clients as belonging to the original class.
DO $$
DECLARE v_table TEXT;
DECLARE v_fk TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'knowledge_entries','knowledge_versions','knowledge_drafts','scheduled_entries','system_logs',
    'display_queue','display_state','display_terminals','display_commands','class_schedule',
    'learning_tasks','classroom_announcements','class_schedule_specials','display_plans',
    'display_scenarios','workspace_preferences','information_layouts','whiteboard_state',
    'media_assets','display_media_queue','whiteboard_snapshots','display_config_presets','display_config_history'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS class_id TEXT NOT NULL DEFAULT ''default''',v_table);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN class_id SET DEFAULT COALESCE(NULLIF(current_setting(''classnote.class_id'',true),''''),''default'')',v_table);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(class_id)', 'idx_'||v_table||'_class', v_table);
    v_fk := v_table||'_class_id_fkey';
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname=v_fk AND conrelid=format('public.%I',v_table)::regclass) THEN
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY(class_id) REFERENCES public.classes(class_id) ON DELETE RESTRICT',v_table,v_fk);
    END IF;
  END LOOP;
END;
$$;

-- Preserve singleton semantics per class instead of globally.
ALTER TABLE public.display_state DROP CONSTRAINT IF EXISTS display_state_pkey;
ALTER TABLE public.display_state ADD CONSTRAINT display_state_pkey PRIMARY KEY(class_id,id);
ALTER TABLE public.workspace_preferences DROP CONSTRAINT IF EXISTS workspace_preferences_pkey;
ALTER TABLE public.workspace_preferences ADD CONSTRAINT workspace_preferences_pkey PRIMARY KEY(class_id,id);
ALTER TABLE public.whiteboard_state DROP CONSTRAINT IF EXISTS whiteboard_state_pkey;
ALTER TABLE public.whiteboard_state ADD CONSTRAINT whiteboard_state_pkey PRIMARY KEY(class_id,id);

-- Natural keys that were previously global become class-local.
DROP INDEX IF EXISTS public.idx_entries_published_date;
CREATE UNIQUE INDEX idx_entries_published_date ON public.knowledge_entries(class_id,date) WHERE status='published';
ALTER TABLE public.knowledge_drafts DROP CONSTRAINT IF EXISTS knowledge_drafts_date_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_knowledge_drafts_class_date ON public.knowledge_drafts(class_id,date);
DROP INDEX IF EXISTS public.idx_scheduled_pending_date;
CREATE UNIQUE INDEX idx_scheduled_pending_date ON public.scheduled_entries(class_id,date) WHERE status IN ('pending','publishing');
ALTER TABLE public.display_config_presets DROP CONSTRAINT IF EXISTS display_config_presets_name_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_display_presets_class_name ON public.display_config_presets(class_id,name);
DROP INDEX IF EXISTS public.idx_entries_client_request_id;
CREATE UNIQUE INDEX IF NOT EXISTS idx_entries_client_request_id ON public.knowledge_entries(class_id,client_request_id) WHERE client_request_id IS NOT NULL;

INSERT INTO public.class_devices(terminal_id,class_id,terminal_name,first_seen,last_seen,created_at,updated_at)
SELECT terminal_id,'default',terminal_name,first_seen,last_seen,COALESCE(NULLIF(first_seen,''),now()::text),now()::text
FROM public.display_terminals
ON CONFLICT(terminal_id) DO NOTHING;
INSERT INTO public.class_wallpapers(class_id,wallpaper_id,settings_json,updated_at)
VALUES('default','built-in:default','{}',now()::text) ON CONFLICT(class_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.classnote_current_class_id()
RETURNS TEXT LANGUAGE sql STABLE
SET search_path = pg_catalog, public
AS $$ SELECT COALESCE(NULLIF(current_setting('classnote.class_id',true),''),'default') $$;

DO $$
DECLARE v_table TEXT;
DECLARE v_policy TEXT;
DECLARE v_role TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'knowledge_entries','knowledge_versions','knowledge_drafts','scheduled_entries','system_logs',
    'display_queue','display_state','display_terminals','display_commands','class_schedule',
    'learning_tasks','classroom_announcements','class_schedule_specials','display_plans',
    'display_scenarios','workspace_preferences','information_layouts','whiteboard_state',
    'media_assets','display_media_queue','whiteboard_snapshots','display_config_presets','display_config_history'
  ] LOOP
    v_policy := v_table||'_class_scope';
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',v_table);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',v_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',v_policy,v_table);
    EXECUTE format('CREATE POLICY %I ON public.%I USING (class_id=public.classnote_current_class_id()) WITH CHECK (class_id=public.classnote_current_class_id())',v_policy,v_table);
  END LOOP;

  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.classes,public.class_members,public.class_devices,public.device_pairing_codes,public.class_wallpapers,public.device_wallpaper_overrides,public.class_backup_records TO %I',v_role);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.classnote_current_class_id() TO %I',v_role);
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.classnote_scoped_execute(p_class_id TEXT,p_sql TEXT,p_mode TEXT DEFAULT 'query')
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE v_rows JSONB := '[]'::jsonb;
DECLARE v_row RECORD;
DECLARE v_count BIGINT := 0;
BEGIN
  IF p_class_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.classes WHERE class_id=p_class_id) THEN
    RAISE EXCEPTION 'Class context is invalid';
  END IF;
  IF p_mode NOT IN ('query','run') THEN RAISE EXCEPTION 'Query mode is invalid'; END IF;
  PERFORM set_config('classnote.class_id',p_class_id,true);
  IF p_mode='query' THEN
    EXECUTE format('SELECT COALESCE(jsonb_agg(to_jsonb(r)),''[]''::jsonb) FROM (%s) AS r',p_sql) INTO v_rows;
    RETURN jsonb_build_object('rows',v_rows,'affectedRows',jsonb_array_length(v_rows));
  END IF;
  IF p_sql ~* '\mRETURNING\M' THEN
    FOR v_row IN EXECUTE p_sql LOOP
      v_rows := v_rows || jsonb_build_array(to_jsonb(v_row));
    END LOOP;
    v_count := jsonb_array_length(v_rows);
  ELSE
    EXECUTE p_sql;
    GET DIAGNOSTICS v_count = ROW_COUNT;
  END IF;
  RETURN jsonb_build_object('rows',v_rows,'affectedRows',v_count);
END;
$$;

CREATE OR REPLACE FUNCTION public.classnote_batch_scoped(p_class_id TEXT,p_queries JSONB)
RETURNS INTEGER LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE v_sql TEXT;
DECLARE v_count INTEGER := 0;
BEGIN
  IF p_class_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.classes WHERE class_id=p_class_id) THEN
    RAISE EXCEPTION 'Class context is invalid';
  END IF;
  IF jsonb_typeof(p_queries)<>'array' THEN RAISE EXCEPTION 'p_queries must be a JSON array'; END IF;
  PERFORM set_config('classnote.class_id',p_class_id,true);
  FOR v_sql IN SELECT jsonb_array_elements_text(p_queries) LOOP
    EXECUTE v_sql;
    v_count := v_count+1;
  END LOOP;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.classnote_scoped_execute(TEXT,TEXT,TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.classnote_batch_scoped(TEXT,JSONB) FROM PUBLIC;
DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.classnote_scoped_execute(TEXT,TEXT,TEXT),public.classnote_batch_scoped(TEXT,JSONB) TO %I',v_role);
  END LOOP;
END;
$$;
