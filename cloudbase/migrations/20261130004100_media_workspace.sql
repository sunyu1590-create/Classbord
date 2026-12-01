ALTER TABLE public.media_assets ADD COLUMN IF NOT EXISTS deleted_at TEXT;
ALTER TABLE public.media_assets ADD COLUMN IF NOT EXISTS last_used_at TEXT;
ALTER TABLE public.display_media_queue ADD COLUMN IF NOT EXISTS playback_mode TEXT NOT NULL DEFAULT 'loop';
ALTER TABLE public.display_media_queue ADD COLUMN IF NOT EXISTS pdf_auto_page_seconds INTEGER;
ALTER TABLE public.display_media_queue ADD COLUMN IF NOT EXISTS video_end_behavior TEXT NOT NULL DEFAULT 'next';

CREATE TABLE IF NOT EXISTS public.media_collections (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL DEFAULT 'default' REFERENCES public.classes(class_id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_collections_class_updated ON public.media_collections(class_id,updated_at DESC);

CREATE TABLE IF NOT EXISTS public.media_collection_items (
  class_id TEXT NOT NULL DEFAULT 'default' REFERENCES public.classes(class_id) ON DELETE RESTRICT,
  collection_id TEXT NOT NULL REFERENCES public.media_collections(id) ON DELETE CASCADE,
  media_id TEXT NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  PRIMARY KEY(class_id,collection_id,media_id)
);
CREATE INDEX IF NOT EXISTS idx_media_collection_items_order ON public.media_collection_items(class_id,collection_id,position);

CREATE TABLE IF NOT EXISTS public.media_playlists (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL DEFAULT 'default' REFERENCES public.classes(class_id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  playback_mode TEXT NOT NULL DEFAULT 'manual' CHECK (playback_mode IN ('manual','sequence','loop','single-loop','shuffle','stop','restore')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_playlists_class_updated ON public.media_playlists(class_id,updated_at DESC);

CREATE TABLE IF NOT EXISTS public.media_playlist_items (
  class_id TEXT NOT NULL DEFAULT 'default' REFERENCES public.classes(class_id) ON DELETE RESTRICT,
  playlist_id TEXT NOT NULL REFERENCES public.media_playlists(id) ON DELETE CASCADE,
  media_id TEXT NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 12 CHECK (duration_seconds BETWEEN 3 AND 3600),
  fit TEXT NOT NULL DEFAULT 'contain' CHECK (fit IN ('contain','cover')),
  pdf_auto_page_seconds INTEGER CHECK (pdf_auto_page_seconds IS NULL OR pdf_auto_page_seconds BETWEEN 5 AND 3600),
  video_end_behavior TEXT NOT NULL DEFAULT 'next' CHECK (video_end_behavior IN ('next','stop','manual')),
  PRIMARY KEY(class_id,playlist_id,position)
);
CREATE INDEX IF NOT EXISTS idx_media_playlist_items_media ON public.media_playlist_items(class_id,playlist_id,media_id);

CREATE TABLE IF NOT EXISTS public.display_device_media_queue (
  id BIGSERIAL PRIMARY KEY,
  class_id TEXT NOT NULL DEFAULT 'default' REFERENCES public.classes(class_id) ON DELETE RESTRICT,
  terminal_id TEXT NOT NULL,
  media_id TEXT NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 12 CHECK (duration_seconds BETWEEN 3 AND 3600),
  fit TEXT NOT NULL DEFAULT 'contain' CHECK (fit IN ('contain','cover')),
  start_page INTEGER NOT NULL DEFAULT 1 CHECK (start_page >= 1),
  start_at_seconds INTEGER NOT NULL DEFAULT 0 CHECK (start_at_seconds >= 0),
  playback_mode TEXT NOT NULL DEFAULT 'manual' CHECK (playback_mode IN ('manual','sequence','loop','single-loop','shuffle','stop','restore')),
  pdf_auto_page_seconds INTEGER CHECK (pdf_auto_page_seconds IS NULL OR pdf_auto_page_seconds BETWEEN 5 AND 3600),
  video_end_behavior TEXT NOT NULL DEFAULT 'next' CHECK (video_end_behavior IN ('next','stop','manual')),
  return_mode TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_device_media_queue_target ON public.display_device_media_queue(class_id,terminal_id,position);

DO $$
DECLARE
  v_table TEXT;
  v_policy TEXT;
  v_role TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['media_collections','media_collection_items','media_playlists','media_playlist_items','display_device_media_queue'] LOOP
    v_policy := v_table||'_class_scope';
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN class_id SET DEFAULT COALESCE(NULLIF(current_setting(''classnote.class_id'',true),''''),''default'')',v_table);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',v_table);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',v_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',v_policy,v_table);
    EXECUTE format('CREATE POLICY %I ON public.%I USING (class_id=public.classnote_current_class_id()) WITH CHECK (class_id=public.classnote_current_class_id())',v_policy,v_table);
  END LOOP;
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres' LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.media_collections,public.media_collection_items,public.media_playlists,public.media_playlist_items,public.display_device_media_queue TO %I',v_role);
    EXECUTE format('GRANT USAGE,SELECT ON SEQUENCE public.display_device_media_queue_id_seq TO %I',v_role);
  END LOOP;
END;
$$;
