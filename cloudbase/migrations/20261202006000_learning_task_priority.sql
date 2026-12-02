ALTER TABLE public.learning_tasks ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','high','urgent'));
ALTER TABLE public.learning_tasks ADD COLUMN IF NOT EXISTS pinned SMALLINT NOT NULL DEFAULT 0 CHECK (pinned IN (0,1));
CREATE INDEX IF NOT EXISTS idx_learning_tasks_class_priority_due
  ON public.learning_tasks(class_id,status,pinned,priority,due_date);

DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.learning_tasks TO %I', v_role);
  END LOOP;
END;
$$;
