CREATE OR REPLACE FUNCTION public.digivated_v2_points(
  target uuid, entry_bucket public.point_bucket, quantity integer, amount integer,
  reference text, expiry timestamptz DEFAULT NULL, credited_at timestamptz DEFAULT now()
) RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.listings WHERE id = target FOR UPDATE;
  IF entry_bucket = 'referral_visit' AND (
    SELECT coalesce(sum(points), 0) FROM public.point_ledger
    WHERE listing_id = target AND bucket = 'referral_visit'
      AND created_at >= date_trunc('day', credited_at, 'UTC')
      AND created_at < date_trunc('day', credited_at, 'UTC') + interval '24 hours'
  ) + quantity > 100 THEN
    RETURN;
  END IF;
  INSERT INTO public.point_ledger (listing_id, bucket, points, amount_cents, source_ref, expires_at, created_at)
  VALUES (target, entry_bucket, quantity, amount, reference, expiry, credited_at)
  ON CONFLICT (source_ref) DO NOTHING;
  PERFORM public.recalculate_listing_scores(target);
END;
$$;
