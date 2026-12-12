CREATE TABLE IF NOT EXISTS public.display_os_screen_frames (
  class_id TEXT NOT NULL DEFAULT COALESCE(NULLIF(current_setting('classnote.class_id',true),''),'default'),
  terminal_id TEXT NOT NULL,
  object_key TEXT NOT NULL,
  width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 1920),
  height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 1080),
  byte_count INTEGER NOT NULL CHECK (byte_count BETWEEN 1 AND 400000),
  captured_at TEXT NOT NULL,
  PRIMARY KEY (class_id,terminal_id)
);
CREATE INDEX IF NOT EXISTS idx_display_os_screen_frames_captured ON public.display_os_screen_frames(class_id,captured_at);
ALTER TABLE public.display_os_screen_frames ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.display_os_screen_frames FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS display_os_screen_frames_class_scope ON public.display_os_screen_frames;
CREATE POLICY display_os_screen_frames_class_scope ON public.display_os_screen_frames
  USING (class_id=public.classnote_current_class_id())
  WITH CHECK (class_id=public.classnote_current_class_id());
DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.display_os_screen_frames TO %I',v_role);
  END LOOP;
END;
$$;
