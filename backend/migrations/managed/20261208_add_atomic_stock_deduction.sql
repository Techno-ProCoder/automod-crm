-- Stock consumption calls this atomic helper when a job is completed.
CREATE OR REPLACE FUNCTION public.deduct_stock(
  p_company_id UUID,
  p_location_id UUID,
  p_sku_id UUID,
  p_qty NUMERIC
) RETURNS NUMERIC
LANGUAGE plpgsql
AS $$
DECLARE
  v_on_hand NUMERIC;
BEGIN
  IF p_qty IS NULL OR p_qty <= 0 THEN
    RAISE EXCEPTION 'p_qty must be greater than zero';
  END IF;

  UPDATE public.stock
  SET on_hand = GREATEST(0, on_hand - p_qty),
      last_counted_at = NOW()
  WHERE company_id = p_company_id
    AND location_id = p_location_id
    AND sku_id = p_sku_id
  RETURNING on_hand INTO v_on_hand;

  RETURN v_on_hand;
END;
$$;
