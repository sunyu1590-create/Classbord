ALTER TABLE public.classroom_announcements ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'daily' CHECK (category IN ('daily','important','exam','schedule','event','urgent'));
ALTER TABLE public.classroom_announcements ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','important','urgent'));
ALTER TABLE public.classroom_announcements ADD COLUMN IF NOT EXISTS display_style TEXT NOT NULL DEFAULT 'legacy' CHECK (display_style IN ('legacy','banner','fullscreen','ticker','widget','admin_only'));
CREATE INDEX IF NOT EXISTS idx_announcements_presentation
  ON public.classroom_announcements(class_id,status,priority,pinned,scheduled_at,expires_at);

DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.classroom_announcements TO %I', v_role);
  END LOOP;
END;
$$;
