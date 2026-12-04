-- Display OS phase 3 completion (CloudBase / PostgreSQL variant).
ALTER TABLE public.display_os_automation_state ADD COLUMN IF NOT EXISTS last_evaluated_at TEXT NOT NULL DEFAULT '';
ALTER TABLE public.display_os_automation_runs ADD COLUMN IF NOT EXISTS actions_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE public.display_os_automation_runs ADD COLUMN IF NOT EXISTS trigger_type TEXT NOT NULL DEFAULT '';
ALTER TABLE public.display_os_automation_runs ADD COLUMN IF NOT EXISTS priority SMALLINT NOT NULL DEFAULT 5;
ALTER TABLE public.display_os_automation_runs DROP CONSTRAINT IF EXISTS display_os_automation_runs_status_check;
ALTER TABLE public.display_os_automation_runs ADD CONSTRAINT display_os_automation_runs_status_check CHECK (status IN ('pending','received','applied','failed','skipped','expired','cancelled'));
