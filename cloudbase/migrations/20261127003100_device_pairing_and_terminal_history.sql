-- Stable terminal pairing and tenant-scoped terminal history. A device can be
-- unbound from one class and paired into another without deleting its prior
-- class's last known diagnostic record.
ALTER TABLE public.device_pairing_codes ADD COLUMN IF NOT EXISTS class_id TEXT;
ALTER TABLE public.device_pairing_codes ADD COLUMN IF NOT EXISTS credential_hash TEXT;
ALTER TABLE public.device_pairing_codes ADD COLUMN IF NOT EXISTS pairing_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_device_pairing_id ON public.device_pairing_codes(pairing_id) WHERE pairing_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_device_pairing_terminal_expiry
  ON public.device_pairing_codes(terminal_id,expires_at DESC);

DO $$
DECLARE v_pk TEXT;
BEGIN
  SELECT c.conname INTO v_pk
  FROM pg_constraint c
  WHERE c.conrelid='public.display_terminals'::regclass AND c.contype='p';
  IF v_pk IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.display_terminals DROP CONSTRAINT %I',v_pk);
  END IF;
END;
$$;
ALTER TABLE public.display_terminals ADD CONSTRAINT display_terminals_pkey PRIMARY KEY(class_id,terminal_id);
CREATE INDEX IF NOT EXISTS idx_display_terminals_class_seen ON public.display_terminals(class_id,last_seen DESC);

DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.device_pairing_codes TO %I',v_role);
  END LOOP;
END;
$$;
