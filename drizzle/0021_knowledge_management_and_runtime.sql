-- Knowledge library metadata and per-user organization state.
-- Kept additive so existing ClassNote installations and historical entries remain valid.
ALTER TABLE knowledge_entries ADD COLUMN subject_id TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_entries ADD COLUMN search_text TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_drafts ADD COLUMN subject_id TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_drafts ADD COLUMN tag_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE scheduled_entries ADD COLUMN subject_id TEXT NOT NULL DEFAULT '';
ALTER TABLE scheduled_entries ADD COLUMN tag_ids_json TEXT NOT NULL DEFAULT '[]';

UPDATE knowledge_entries
SET search_text = trim(coalesce(title, '') || ' ' || coalesce(content, ''))
WHERE search_text = '';

CREATE TABLE IF NOT EXISTS knowledge_subjects (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL DEFAULT 'default',
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_knowledge_subjects_class_name
  ON knowledge_subjects(class_id, lower(name));
CREATE INDEX IF NOT EXISTS idx_knowledge_subjects_class_order
  ON knowledge_subjects(class_id, sort_order, name);

CREATE TABLE IF NOT EXISTS knowledge_tags (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL DEFAULT 'default',
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_knowledge_tags_class_name
  ON knowledge_tags(class_id, lower(name));
CREATE INDEX IF NOT EXISTS idx_knowledge_tags_class_name_order
  ON knowledge_tags(class_id, name);

CREATE TABLE IF NOT EXISTS knowledge_entry_tags (
  class_id TEXT NOT NULL DEFAULT 'default',
  entry_id INTEGER NOT NULL,
  tag_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (class_id, entry_id, tag_id),
  FOREIGN KEY (entry_id) REFERENCES knowledge_entries(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES knowledge_tags(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_knowledge_entry_tags_tag_entry
  ON knowledge_entry_tags(class_id, tag_id, entry_id);

CREATE TABLE IF NOT EXISTS knowledge_entry_user_state (
  class_id TEXT NOT NULL DEFAULT 'default',
  user_key TEXT NOT NULL,
  entry_id INTEGER NOT NULL,
  favorite INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  last_accessed_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (class_id, user_key, entry_id),
  FOREIGN KEY (entry_id) REFERENCES knowledge_entries(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_knowledge_entry_user_state_recent
  ON knowledge_entry_user_state(class_id, user_key, last_accessed_at DESC);
CREATE INDEX IF NOT EXISTS idx_knowledge_entry_user_state_flags
  ON knowledge_entry_user_state(class_id, user_key, pinned DESC, favorite DESC, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_knowledge_entries_subject_updated
  ON knowledge_entries(class_id, status, subject_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_knowledge_entries_status_created
  ON knowledge_entries(class_id, status, created_at DESC);
