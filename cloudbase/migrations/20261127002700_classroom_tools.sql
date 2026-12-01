CREATE TABLE IF NOT EXISTS public.class_schedule (
  id BIGSERIAL PRIMARY KEY,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  CHECK (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  CHECK (start_time < end_time)
);
CREATE INDEX IF NOT EXISTS idx_class_schedule_day_time ON public.class_schedule(weekday,start_time);

CREATE TABLE IF NOT EXISTS public.learning_tasks (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 300),
  content TEXT NOT NULL DEFAULT '',
  due_date TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  show_on_display SMALLINT NOT NULL DEFAULT 0 CHECK (show_on_display IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_learning_tasks_status_due ON public.learning_tasks(status,due_date);

CREATE TABLE IF NOT EXISTS public.classroom_announcements (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 300),
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 100000),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','published','expired')),
  scheduled_at TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL DEFAULT '',
  published_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_announcements_active ON public.classroom_announcements(status,scheduled_at,expires_at);

DO $$
DECLARE v_role text;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%'
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.class_schedule TO %I', v_role);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_tasks TO %I', v_role);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.classroom_announcements TO %I', v_role);
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.class_schedule_id_seq, public.learning_tasks_id_seq, public.classroom_announcements_id_seq TO %I', v_role);
  END LOOP;
END;
$$;
