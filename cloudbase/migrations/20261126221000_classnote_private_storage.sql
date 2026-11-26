INSERT INTO storage.buckets (id, name, public, created_at, updated_at)
VALUES ('classnote-private', 'classnote-private', false, now(), now())
ON CONFLICT (id) DO NOTHING;
