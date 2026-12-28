BEGIN;

-- A verified site badge earns a dofollow link, as paying does. The rule sits on the row, so every
-- path that verifies a badge, drops one or recalculates paid links follows it.
CREATE FUNCTION public.digivated_v2_badge_dofollow()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.badge_active THEN
    NEW.is_dofollow := true;
  ELSIF TG_OP = 'UPDATE' AND OLD.badge_active THEN
    -- The badge is gone. Keep the link only if something paid for it.
    NEW.is_dofollow := NEW.is_paid OR EXISTS (
      SELECT 1 FROM public.daily_subscriptions s WHERE s.listing_id = NEW.id
        AND s.status IN ('active','trialing') AND s.current_period_end > now()
    );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.digivated_v2_badge_dofollow() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER digivated_v2_badge_dofollow BEFORE INSERT OR UPDATE OF badge_active, is_dofollow, is_paid ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.digivated_v2_badge_dofollow();

-- Listings whose badge is already verified.
UPDATE public.listings SET is_dofollow = true WHERE badge_active AND NOT is_dofollow;

COMMIT;
