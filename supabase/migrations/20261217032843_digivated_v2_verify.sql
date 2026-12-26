BEGIN;

-- One tap from another maker confirms a review is genuine. The first confirmation on a review
-- earns its author's active listing 1 point (idempotent through the ledger's unique source_ref).
CREATE TABLE public.feedback_verifications (
  review_id uuid NOT NULL REFERENCES public.feedback_reviews(id) ON DELETE CASCADE,
  verifier_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, verifier_user_id)
);
CREATE INDEX idx_verifications_verifier ON public.feedback_verifications (verifier_user_id, created_at);
ALTER TABLE public.feedback_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feedback_verifications FROM anon, authenticated;
GRANT ALL ON public.feedback_verifications TO service_role;

CREATE FUNCTION public.digivated_v2_verify(actor uuid, review uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  rev public.feedback_reviews%ROWTYPE;
  owner uuid;
  inserted boolean := false;
  total integer;
BEGIN
  PERFORM pg_advisory_xact_lock(27181216);
  SELECT * INTO rev FROM public.feedback_reviews WHERE id = review AND is_verified;
  IF rev.id IS NULL THEN RAISE EXCEPTION 'That feedback is no longer available.' USING ERRCODE = 'P0001'; END IF;
  SELECT user_id INTO owner FROM public.listings WHERE id = rev.target_listing_id;
  IF actor = rev.reviewer_user_id THEN RAISE EXCEPTION 'You can’t verify your own feedback.' USING ERRCODE = 'P0001'; END IF;
  IF actor = owner THEN RAISE EXCEPTION 'Other makers verify feedback on your product.' USING ERRCODE = 'P0001'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.listings WHERE user_id = actor AND status = 'active') THEN
    RAISE EXCEPTION 'Launch a product to verify feedback.' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM public.feedback_verifications
      WHERE verifier_user_id = actor AND created_at >= date_trunc('day', now(), 'UTC')) >= 20 THEN
    RAISE EXCEPTION 'You’ve verified plenty of feedback today.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.feedback_verifications(review_id, verifier_user_id) VALUES (review, actor)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS total = ROW_COUNT;
  inserted := total > 0;
  IF inserted AND rev.reviewer_listing_id IS NOT NULL THEN
    PERFORM public.digivated_v2_points(rev.reviewer_listing_id, 'feedback', 1, 0, 'verified:' || review, now() + interval '30 days');
  END IF;
  SELECT count(*) INTO total FROM public.feedback_verifications WHERE review_id = review;
  RETURN jsonb_build_object('verified', total, 'added', inserted);
END;
$$;
REVOKE ALL ON FUNCTION public.digivated_v2_verify(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_verify(uuid, uuid) TO service_role;

COMMIT;
