-- Dedicated registration of clock wallpapers. Files continue to use the private
-- media bucket and media_assets metadata; generic media are never auto-added.
CREATE TABLE IF NOT EXISTS public.desktop_clock_wallpapers (
  id TEXT NOT NULL,
  class_id TEXT NOT NULL DEFAULT 'default' REFERENCES public.classes(class_id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 180),
  created_at TEXT NOT NULL,
  PRIMARY KEY (class_id,id),
  FOREIGN KEY (id) REFERENCES public.media_assets(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_desktop_clock_wallpapers_class ON public.desktop_clock_wallpapers(class_id,created_at DESC,id);
ALTER TABLE public.desktop_clock_wallpapers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.desktop_clock_wallpapers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS desktop_clock_wallpapers_class_scope ON public.desktop_clock_wallpapers;
CREATE POLICY desktop_clock_wallpapers_class_scope ON public.desktop_clock_wallpapers
  USING (class_id=public.classnote_current_class_id()) WITH CHECK (class_id=public.classnote_current_class_id());
DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.desktop_clock_wallpapers TO %I',v_role); END LOOP;
END;
$$;

-- Recent dashboard-tool history was intentionally retired. Preserve the
-- preference row and all other settings while clearing only this obsolete field.
UPDATE public.workspace_preferences SET recent_items_json='[]' WHERE recent_items_json IS DISTINCT FROM '[]';
