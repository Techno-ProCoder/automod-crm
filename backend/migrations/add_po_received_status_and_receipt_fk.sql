-- Migration: Add 'received' status to po_status enum and optional goods_receipts FK
-- Required for the purchase order receive goods flow and partial receipt display
-- Run this if your po_status enum does not yet include 'received'

-- 1. Add 'received' to po_status enum (for POs after goods are received)
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_enum 
        WHERE enumlabel = 'received' 
        AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'po_status')
    ) THEN
        ALTER TYPE po_status ADD VALUE 'received';
    END IF;
END $$;

-- 2. Optional: Ensure goods_receipts.po_id allows SET NULL on PO delete (preserves receipt history)
-- Uncomment below if you want receipts to remain when a PO is deleted:
/*
ALTER TABLE goods_receipts
  DROP CONSTRAINT IF EXISTS goods_receipts_po_id_fkey;

ALTER TABLE goods_receipts
  ADD CONSTRAINT goods_receipts_po_id_fkey
    FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE SET NULL;
*/
