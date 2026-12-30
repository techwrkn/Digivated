BEGIN;

-- What a product costs its own customers, as its maker states it. Empty means the maker has not said.
ALTER TABLE public.listings
  ADD COLUMN price_model text CHECK (price_model IN ('free','freemium','paid')),
  ADD COLUMN price_cents integer CHECK (price_cents BETWEEN 1 AND 10000000),
  ADD COLUMN price_period text CHECK (price_period IN ('once','month','year')),
  ADD CONSTRAINT listings_price_whole CHECK (
    (price_cents IS NULL) = (price_period IS NULL)
    AND (price_cents IS NOT NULL OR price_model IS DISTINCT FROM 'paid')
    AND (price_cents IS NULL OR COALESCE(price_model, '') IN ('freemium','paid'))
  );

COMMIT;
