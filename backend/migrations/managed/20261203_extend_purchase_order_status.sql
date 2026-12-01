-- Purchase order approval and warehouse routes already use these enum values.
DO $$
DECLARE
  status_value TEXT;
BEGIN
  IF to_regtype('public.po_status') IS NULL THEN
    RAISE EXCEPTION 'Expected public.po_status enum is missing';
  END IF;
  FOREACH status_value IN ARRAY ARRAY[
    'pending', 'pending_tier2', 'pending_tier1', 'pending_tier1a',
    'approved_tier2', 'approved_tier1', 'approved', 'finalized',
    'ordered', 'shipped', 'partially_received', 'received', 'completed',
    'rejected', 'cancelled'
  ] LOOP
    EXECUTE format('ALTER TYPE public.po_status ADD VALUE IF NOT EXISTS %L', status_value);
  END LOOP;
END $$;
