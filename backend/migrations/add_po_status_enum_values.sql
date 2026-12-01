-- Add approval workflow values to po_status enum if missing
-- Run this in Supabase SQL Editor if Tier 6 "Submit for Approval" fails with enum error
-- Each block safely adds a value only if it doesn't already exist

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'po_status') THEN
    ALTER TYPE po_status ADD VALUE IF NOT EXISTS 'pending_tier1';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'po_status') THEN
    ALTER TYPE po_status ADD VALUE IF NOT EXISTS 'pending_tier1a';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'po_status') THEN
    ALTER TYPE po_status ADD VALUE IF NOT EXISTS 'pending_tier2';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'po_status') THEN
    ALTER TYPE po_status ADD VALUE IF NOT EXISTS 'approved_tier1';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'po_status') THEN
    ALTER TYPE po_status ADD VALUE IF NOT EXISTS 'approved_tier2';
  END IF;
END $$;
