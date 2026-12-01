ALTER TABLE public.display_terminals ADD COLUMN IF NOT EXISTS terminal_name TEXT NOT NULL DEFAULT '教室大屏';
ALTER TABLE public.display_terminals ADD COLUMN IF NOT EXISTS first_seen TEXT NOT NULL DEFAULT '';
ALTER TABLE public.display_terminals ADD COLUMN IF NOT EXISTS resolution TEXT NOT NULL DEFAULT '';
ALTER TABLE public.display_terminals ADD COLUMN IF NOT EXISTS user_agent TEXT NOT NULL DEFAULT '';
ALTER TABLE public.display_terminals ADD COLUMN IF NOT EXISTS applied_config_revision BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.display_terminals ADD COLUMN IF NOT EXISTS applied_control_revision BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.display_terminals ADD COLUMN IF NOT EXISTS uptime_seconds BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.display_terminals ADD COLUMN IF NOT EXISTS latency_ms INTEGER;

CREATE TABLE IF NOT EXISTS public.display_commands (
  command_id TEXT PRIMARY KEY,
  command_type TEXT NOT NULL CHECK (command_type IN ('settings', 'control', 'countdown')),
  revision BIGINT NOT NULL,
  target_terminal_id TEXT,
  payload TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'received', 'applied', 'failed', 'expired')),
  created_at TEXT NOT NULL,
  received_at TEXT,
  applied_at TEXT,
  error TEXT
);
CREATE INDEX IF NOT EXISTS idx_display_commands_status_created ON public.display_commands(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_display_commands_target_created ON public.display_commands(target_terminal_id, created_at DESC);

DO $$
DECLARE
  v_role text;
BEGIN
  FOR v_role IN
    SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%'
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.display_commands TO %I', v_role);
  END LOOP;
END;
$$;
