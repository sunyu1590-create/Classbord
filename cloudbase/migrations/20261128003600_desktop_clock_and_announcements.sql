ALTER TABLE public.classroom_announcements ADD COLUMN IF NOT EXISTS pinned SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE public.classroom_announcements ADD COLUMN IF NOT EXISTS display_duration_seconds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.classroom_announcements ADD COLUMN IF NOT EXISTS reminder_enabled SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE public.classroom_announcements ADD COLUMN IF NOT EXISTS reminder_duration_seconds SMALLINT NOT NULL DEFAULT 3;
UPDATE public.class_wallpapers SET wallpaper_id='' WHERE wallpaper_id LIKE 'built-in:%';
UPDATE public.device_wallpaper_overrides SET wallpaper_id='' WHERE wallpaper_id LIKE 'built-in:%';
ALTER TABLE public.class_wallpapers ALTER COLUMN wallpaper_id SET DEFAULT '';

-- Normalize pre-clock-editor values in place; all unrelated settings survive.
UPDATE public.display_state
SET settings=(settings::jsonb || jsonb_strip_nulls(jsonb_build_object(
  'mode', CASE WHEN settings::jsonb->>'mode'='standby' THEN 'desktop_clock' END,
  'empty_strategy', CASE WHEN settings::jsonb->>'empty_strategy'='standby' THEN 'latest' END,
  'countdown_end_behavior', CASE WHEN settings::jsonb->>'countdown_end_behavior'='standby' THEN 'desktop_clock' END,
  'timer_previous_mode', CASE WHEN settings::jsonb->>'timer_previous_mode'='standby' THEN 'desktop_clock' END,
  'desktop_clock_style', CASE WHEN settings::jsonb->>'standby_clock_style' IN ('digital','dot','seven_segment','flip','outline','pixel','particles','analog') AND (settings::jsonb->>'desktop_clock_style' IS NULL OR (settings::jsonb->>'desktop_clock_style'='digital' AND settings::jsonb->>'standby_clock_style'<>'digital')) THEN settings::jsonb->>'standby_clock_style' END,
  'desktop_clock_hour12', CASE WHEN settings::jsonb->>'standby_clock_hour12' IS NOT NULL AND settings::jsonb->>'desktop_clock_hour12' IS NULL THEN to_jsonb(settings::jsonb->>'standby_clock_hour12' IN ('true','1','yes')) END,
  'desktop_clock_weekday', CASE WHEN settings::jsonb->>'standby_clock_weekday' IS NOT NULL AND settings::jsonb->>'desktop_clock_weekday' IS NULL THEN to_jsonb(settings::jsonb->>'standby_clock_weekday' IN ('true','1','yes')) END
)) - ARRAY['auto_standby','standby_clock_style','standby_clock_weekday','standby_clock_hour12'])::text
WHERE settings::jsonb ?| ARRAY['mode','auto_standby','standby_clock_style','standby_clock_weekday','standby_clock_hour12']
   OR settings::jsonb ? 'screen_saver_type';
UPDATE public.display_state
SET settings=(SELECT COALESCE(jsonb_object_agg(key,value),'{}'::jsonb)::text
  FROM jsonb_each(settings::jsonb) WHERE key NOT LIKE 'screen_saver_%')
WHERE EXISTS (SELECT 1 FROM jsonb_object_keys(settings::jsonb) AS keys(key) WHERE key LIKE 'screen_saver_%');

CREATE TABLE IF NOT EXISTS public.desktop_clock_fonts (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL DEFAULT 'default' REFERENCES public.classes(class_id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL CHECK (content_type IN ('font/woff2','font/woff','font/ttf','font/otf')),
  bytes BIGINT NOT NULL CHECK (bytes BETWEEN 1 AND 3145728),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_desktop_clock_fonts_class ON public.desktop_clock_fonts(class_id,created_at DESC);
ALTER TABLE public.desktop_clock_fonts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.desktop_clock_fonts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS desktop_clock_fonts_class_scope ON public.desktop_clock_fonts;
CREATE POLICY desktop_clock_fonts_class_scope ON public.desktop_clock_fonts
  USING (class_id=public.classnote_current_class_id()) WITH CHECK (class_id=public.classnote_current_class_id());
DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.desktop_clock_fonts TO %I',v_role); END LOOP;
END;
$$;
