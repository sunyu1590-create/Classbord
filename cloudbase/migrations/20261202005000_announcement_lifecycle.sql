ALTER TABLE public.classroom_announcements ADD COLUMN IF NOT EXISTS paused_at TEXT NOT NULL DEFAULT '';
ALTER TABLE public.classroom_announcements ADD COLUMN IF NOT EXISTS paused_remaining_seconds INTEGER NOT NULL DEFAULT -1 CHECK (paused_remaining_seconds BETWEEN -1 AND 86400);
ALTER TABLE public.classroom_announcements ADD COLUMN IF NOT EXISTS deleted_at TEXT NOT NULL DEFAULT '';
ALTER TABLE public.classroom_announcements ADD COLUMN IF NOT EXISTS publication_id TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_announcements_lifecycle
  ON public.classroom_announcements(deleted_at, paused_at, status, scheduled_at, expires_at);

DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.classroom_announcements TO %I', v_role);
  END LOOP;
END;
$$;
