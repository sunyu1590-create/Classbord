ALTER TABLE public.display_config_history ADD COLUMN IF NOT EXISTS target_terminal_id TEXT REFERENCES public.class_devices(terminal_id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_display_config_history_device ON public.display_config_history(actor_sid,target_terminal_id,id DESC);
