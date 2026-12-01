ALTER TABLE public.display_terminals ADD COLUMN IF NOT EXISTS interaction_state_json TEXT NOT NULL DEFAULT '{}';
