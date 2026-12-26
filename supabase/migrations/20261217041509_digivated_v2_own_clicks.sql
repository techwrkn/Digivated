BEGIN;

-- A signed-in maker's device is remembered, so clicking their own product link never earns it
-- visitor points. Hashes only, salted and keyed per account; nothing here is shown publicly.
CREATE TABLE public.digivated_v2_user_visitors (
  user_id uuid NOT NULL,
  visitor_hash text NOT NULL,
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, visitor_hash)
);
ALTER TABLE public.digivated_v2_user_visitors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.digivated_v2_user_visitors FROM anon, authenticated;
GRANT ALL ON public.digivated_v2_user_visitors TO service_role;

CREATE FUNCTION public.digivated_v2_note_visitor(actor uuid, visitor text)
RETURNS void LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.digivated_v2_user_visitors(user_id, visitor_hash)
  SELECT actor, visitor WHERE actor IS NOT NULL AND visitor IS NOT NULL
  ON CONFLICT DO NOTHING;
$$;

-- The product link click. Owners' own devices are redirected without counting anything.
CREATE FUNCTION public.digivated_v2_referral(target uuid, visitor text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF visitor IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.listings l
    JOIN public.digivated_v2_user_visitors v ON v.user_id = l.user_id
    WHERE l.id = target AND v.visitor_hash = visitor
  ) THEN
    RETURN jsonb_build_object('own', true);
  END IF;
  RETURN public.digivated_v2_action('referral', NULL, jsonb_build_object('listing', target, 'visitor', visitor));
END;
$$;

REVOKE ALL ON FUNCTION public.digivated_v2_note_visitor(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.digivated_v2_referral(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_note_visitor(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.digivated_v2_referral(uuid, text) TO service_role;

COMMIT;
