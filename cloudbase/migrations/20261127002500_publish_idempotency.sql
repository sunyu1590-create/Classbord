ALTER TABLE knowledge_entries ADD COLUMN IF NOT EXISTS client_request_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_entries_client_request_id
  ON knowledge_entries(client_request_id) WHERE client_request_id IS NOT NULL;
