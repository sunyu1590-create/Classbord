CREATE TABLE IF NOT EXISTS public.class_students (
  id BIGSERIAL PRIMARY KEY,
  class_id TEXT NOT NULL DEFAULT COALESCE(NULLIF(current_setting('classnote.class_id',true),''),'default') REFERENCES public.classes(class_id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  group_name TEXT NOT NULL DEFAULT '' CHECK (length(group_name) <= 80),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (class_id,id)
);
CREATE INDEX IF NOT EXISTS idx_class_students_group_status ON public.class_students(class_id,group_name,status,name);

CREATE TABLE IF NOT EXISTS public.classroom_roll_call_draws (
  id BIGSERIAL PRIMARY KEY,
  class_id TEXT NOT NULL DEFAULT COALESCE(NULLIF(current_setting('classnote.class_id',true),''),'default') REFERENCES public.classes(class_id) ON DELETE CASCADE,
  session_id TEXT NOT NULL CHECK (length(session_id) BETWEEN 8 AND 80),
  draw_id TEXT NOT NULL CHECK (length(draw_id) BETWEEN 8 AND 80),
  student_id BIGINT NOT NULL,
  drawn_at TEXT NOT NULL,
  FOREIGN KEY (class_id,student_id) REFERENCES public.class_students(class_id,id) ON DELETE CASCADE,
  UNIQUE (class_id,session_id,student_id)
);
CREATE INDEX IF NOT EXISTS idx_roll_call_session ON public.classroom_roll_call_draws(class_id,session_id,drawn_at);

ALTER TABLE public.class_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_students FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS class_students_class_scope ON public.class_students;
CREATE POLICY class_students_class_scope ON public.class_students
  USING (class_id=public.classnote_current_class_id())
  WITH CHECK (class_id=public.classnote_current_class_id());

ALTER TABLE public.classroom_roll_call_draws ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classroom_roll_call_draws FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS classroom_roll_call_draws_class_scope ON public.classroom_roll_call_draws;
CREATE POLICY classroom_roll_call_draws_class_scope ON public.classroom_roll_call_draws
  USING (class_id=public.classnote_current_class_id())
  WITH CHECK (class_id=public.classnote_current_class_id());

DO $$
DECLARE v_role text;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.class_students,public.classroom_roll_call_draws TO %I',v_role);
    EXECUTE format('GRANT USAGE,SELECT ON SEQUENCE public.class_students_id_seq,public.classroom_roll_call_draws_id_seq TO %I',v_role);
  END LOOP;
END;
$$;
