ALTER TABLE public.learning_tasks
  ADD COLUMN IF NOT EXISTS repeat_rule TEXT NOT NULL DEFAULT 'none'
  CHECK (repeat_rule IN ('none','daily','weekdays','weekly'));
ALTER TABLE public.learning_tasks ADD COLUMN IF NOT EXISTS recurrence_series_id TEXT;
ALTER TABLE public.learning_tasks ADD COLUMN IF NOT EXISTS subject_id TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_learning_tasks_recurrence_occurrence
  ON public.learning_tasks(class_id,recurrence_series_id,due_date);
CREATE INDEX IF NOT EXISTS idx_learning_tasks_class_subject
  ON public.learning_tasks(class_id,subject_id,status);

DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.learning_tasks TO %I', v_role);
  END LOOP;
END;
$$;
