BEGIN;

CREATE FUNCTION public.digivated_v2_sponsor_click(sponsor uuid, visitor text)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  target uuid;
BEGIN
  IF visitor IS NULL THEN RETURN; END IF;

  -- Use the same lock as checkout and dispute updates so an ended slot can't award a point.
  PERFORM pg_advisory_xact_lock(27181216);
  SELECT listing.id INTO target
  FROM public.sponsor_slots slot
  JOIN public.digivated_v2_checkout checkout ON checkout.provider_sub_id = slot.provider_sub_id
  JOIN public.listings listing ON listing.id = checkout.listing_id
  WHERE slot.id = sponsor AND slot.is_active AND slot.starts_at <= now() AND slot.ends_at > now()
    AND checkout.kind = 'sponsor_slot' AND listing.status = 'active'
  FOR UPDATE OF listing;

  IF target IS NOT NULL THEN
    PERFORM public.digivated_v2_referral(target, visitor);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.digivated_v2_sponsor_click(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_sponsor_click(uuid, text) TO service_role;

COMMIT;
