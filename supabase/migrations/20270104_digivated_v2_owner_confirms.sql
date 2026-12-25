BEGIN;

-- The maker of a product can now confirm a review of it too. The page says it was the maker who did.
-- Every other limit stays: never your own review, a 3-day-old account, and 2 per pair of makers a month.
CREATE OR REPLACE FUNCTION public.digivated_v2_verify(actor uuid, review uuid, account_created timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  rev public.feedback_reviews%ROWTYPE;
  inserted boolean := false;
  total integer;
BEGIN
  PERFORM pg_advisory_xact_lock(27181216);
  SELECT * INTO rev FROM public.feedback_reviews WHERE id = review AND is_verified;
  IF rev.id IS NULL THEN RAISE EXCEPTION 'That feedback is no longer available.' USING ERRCODE = 'P0001'; END IF;
  IF actor = rev.reviewer_user_id THEN RAISE EXCEPTION 'You can’t verify your own feedback.' USING ERRCODE = 'P0001'; END IF;
  IF account_created IS NULL OR account_created > now() - interval '3 days' THEN
    RAISE EXCEPTION 'You can verify feedback once your account is 3 days old.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.listings WHERE user_id = actor AND status = 'active') THEN
    RAISE EXCEPTION 'Launch a product to verify feedback.' USING ERRCODE = 'P0001';
  END IF;
  -- Repeating a tap on feedback you already verified changes nothing.
  IF EXISTS (SELECT 1 FROM public.feedback_verifications WHERE review_id = review AND verifier_user_id = actor) THEN
    SELECT count(*) INTO total FROM public.feedback_verifications WHERE review_id = review;
    RETURN jsonb_build_object('verified', total, 'added', false);
  END IF;
  IF (SELECT count(*) FROM public.feedback_verifications
      WHERE verifier_user_id = actor AND created_at >= date_trunc('day', now(), 'UTC')) >= 20 THEN
    RAISE EXCEPTION 'You’ve verified plenty of feedback today.' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM public.feedback_verifications v
      JOIN public.feedback_reviews r ON r.id = v.review_id
      WHERE v.created_at >= now() - interval '30 days'
        AND ((v.verifier_user_id = actor AND r.reviewer_user_id = rev.reviewer_user_id)
          OR (v.verifier_user_id = rev.reviewer_user_id AND r.reviewer_user_id = actor))) >= 2 THEN
    RAISE EXCEPTION 'You two have already verified each other’s feedback this month.' USING ERRCODE = 'P0001';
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
REVOKE ALL ON FUNCTION public.digivated_v2_verify(uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_verify(uuid, uuid, timestamptz) TO service_role;

COMMIT;
