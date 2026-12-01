-- CloudBase PostgreSQL equivalent of the additive knowledge-management migration.
ALTER TABLE public.knowledge_entries ADD COLUMN IF NOT EXISTS subject_id TEXT NOT NULL DEFAULT '';
ALTER TABLE public.knowledge_entries ADD COLUMN IF NOT EXISTS search_text TEXT NOT NULL DEFAULT '';
ALTER TABLE public.knowledge_drafts ADD COLUMN IF NOT EXISTS subject_id TEXT NOT NULL DEFAULT '';
ALTER TABLE public.knowledge_drafts ADD COLUMN IF NOT EXISTS tag_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE public.scheduled_entries ADD COLUMN IF NOT EXISTS subject_id TEXT NOT NULL DEFAULT '';
ALTER TABLE public.scheduled_entries ADD COLUMN IF NOT EXISTS tag_ids_json TEXT NOT NULL DEFAULT '[]';

UPDATE public.knowledge_entries
SET search_text = trim(coalesce(title, '') || ' ' || coalesce(content, ''))
WHERE search_text = '';

CREATE TABLE IF NOT EXISTS public.knowledge_subjects (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL DEFAULT 'default',
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_knowledge_subjects_class_name ON public.knowledge_subjects(class_id, lower(name));
CREATE INDEX IF NOT EXISTS idx_knowledge_subjects_class_order ON public.knowledge_subjects(class_id, sort_order, name);

CREATE TABLE IF NOT EXISTS public.knowledge_tags (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL DEFAULT 'default',
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_knowledge_tags_class_name ON public.knowledge_tags(class_id, lower(name));
CREATE INDEX IF NOT EXISTS idx_knowledge_tags_class_name_order ON public.knowledge_tags(class_id, name);

CREATE TABLE IF NOT EXISTS public.knowledge_entry_tags (
  class_id TEXT NOT NULL DEFAULT 'default',
  entry_id BIGINT NOT NULL REFERENCES public.knowledge_entries(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES public.knowledge_tags(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (class_id, entry_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_knowledge_entry_tags_tag_entry ON public.knowledge_entry_tags(class_id, tag_id, entry_id);

CREATE TABLE IF NOT EXISTS public.knowledge_entry_user_state (
  class_id TEXT NOT NULL DEFAULT 'default',
  user_key TEXT NOT NULL,
  entry_id BIGINT NOT NULL REFERENCES public.knowledge_entries(id) ON DELETE CASCADE,
  favorite INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  last_accessed_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (class_id, user_key, entry_id)
);
CREATE INDEX IF NOT EXISTS idx_knowledge_entry_user_state_recent ON public.knowledge_entry_user_state(class_id, user_key, last_accessed_at DESC);
CREATE INDEX IF NOT EXISTS idx_knowledge_entry_user_state_flags ON public.knowledge_entry_user_state(class_id, user_key, pinned DESC, favorite DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_knowledge_entries_subject_updated ON public.knowledge_entries(class_id, status, subject_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_knowledge_entries_status_created ON public.knowledge_entries(class_id, status, created_at DESC);
