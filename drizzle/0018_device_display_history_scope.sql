ALTER TABLE display_config_history ADD COLUMN target_terminal_id TEXT;
CREATE INDEX idx_display_config_history_device ON display_config_history(actor_sid,target_terminal_id,id DESC);
