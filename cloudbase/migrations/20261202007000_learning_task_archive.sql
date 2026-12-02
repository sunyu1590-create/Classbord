ALTER TABLE public.learning_tasks ADD COLUMN IF NOT EXISTS archived_at TEXT NOT NULL DEFAULT '';
ALTER TABLE public.learning_tasks ADD COLUMN IF NOT EXISTS deleted_at TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_learning_tasks_lifecycle
  ON public.learning_tasks(class_id,deleted_at,archived_at,status,due_date);

DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.learning_tasks TO %I', v_role);
  END LOOP;
END;
$$;
