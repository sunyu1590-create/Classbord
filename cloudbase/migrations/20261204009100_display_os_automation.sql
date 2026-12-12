CREATE TABLE IF NOT EXISTS public.display_os_automation_state (
  class_id TEXT NOT NULL DEFAULT COALESCE(NULLIF(current_setting('classnote.class_id',true),''),'default'),
  terminal_id TEXT NOT NULL,
  revision BIGINT NOT NULL DEFAULT 0,
  paused SMALLINT NOT NULL DEFAULT 0 CHECK (paused IN (0,1)),
  hold_until TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (class_id,terminal_id)
);
CREATE TABLE IF NOT EXISTS public.display_os_automation_rules (
  class_id TEXT NOT NULL DEFAULT COALESCE(NULLIF(current_setting('classnote.class_id',true),''),'default'),
  terminal_id TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  revision BIGINT NOT NULL DEFAULT 1,
  enabled SMALLINT NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  rule_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (class_id,terminal_id,rule_id)
);
CREATE INDEX IF NOT EXISTS idx_display_os_automation_rules_terminal ON public.display_os_automation_rules(class_id,terminal_id,enabled);
CREATE TABLE IF NOT EXISTS public.display_os_automation_runs (
  class_id TEXT NOT NULL DEFAULT COALESCE(NULLIF(current_setting('classnote.class_id',true),''),'default'),
  execution_id TEXT NOT NULL,
  terminal_id TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  rule_revision BIGINT NOT NULL,
  idempotency_key TEXT NOT NULL,
  scene_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','received','applied','failed','skipped','expired')),
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT '',
  finished_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (class_id,execution_id),
  UNIQUE (class_id,terminal_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_display_os_automation_runs_delivery ON public.display_os_automation_runs(class_id,terminal_id,status,created_at);

ALTER TABLE public.display_os_automation_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.display_os_automation_state FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS display_os_automation_state_class_scope ON public.display_os_automation_state;
CREATE POLICY display_os_automation_state_class_scope ON public.display_os_automation_state
  USING (class_id=public.classnote_current_class_id())
  WITH CHECK (class_id=public.classnote_current_class_id());
ALTER TABLE public.display_os_automation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.display_os_automation_rules FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS display_os_automation_rules_class_scope ON public.display_os_automation_rules;
CREATE POLICY display_os_automation_rules_class_scope ON public.display_os_automation_rules
  USING (class_id=public.classnote_current_class_id())
  WITH CHECK (class_id=public.classnote_current_class_id());
ALTER TABLE public.display_os_automation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.display_os_automation_runs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS display_os_automation_runs_class_scope ON public.display_os_automation_runs;
CREATE POLICY display_os_automation_runs_class_scope ON public.display_os_automation_runs
  USING (class_id=public.classnote_current_class_id())
  WITH CHECK (class_id=public.classnote_current_class_id());
DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.display_os_automation_state TO %I',v_role);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.display_os_automation_rules TO %I',v_role);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.display_os_automation_runs TO %I',v_role);
  END LOOP;
END;
$$;
