ALTER TABLE public.workspace_preferences
  ADD COLUMN IF NOT EXISTS course_templates_json TEXT NOT NULL DEFAULT '[]';
