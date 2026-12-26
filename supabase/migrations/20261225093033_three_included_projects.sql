ALTER TABLE public.listings ADD COLUMN extra_project boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.digivated_v2_assign_free_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status = 'queued' THEN
    PERFORM pg_advisory_xact_lock(27181216);
    IF (SELECT count(*) FROM public.listings WHERE user_id=NEW.user_id AND status IN ('queued','active')) >= 3 THEN
      NEW.extra_project := true;
      NEW.status := 'paused';
      NEW.queue_release_date := NULL;
      RETURN NEW;
    END IF;
    SELECT release_date INTO NEW.queue_release_date FROM public.digivated_v2_free_queue();
  END IF;
  RETURN NEW;
END;
$function$
;
DO $migration$
DECLARE
  src text := pg_get_functiondef('public.digivated_v2_base_action(text,uuid,jsonb)'::regprocedure);
  old_clause text := $old$(product.is_paid OR product.status NOT IN ('queued','active'))$old$;
  new_clause text := $new$(product.is_paid OR quantity IS DISTINCT FROM 10 OR
       CASE WHEN product.extra_project THEN product.status <> 'paused' OR amount IS DISTINCT FROM 500
       ELSE product.status NOT IN ('queued','active') OR amount IS DISTINCT FROM 100 END)$new$;
BEGIN
  IF strpos(src,old_clause)=0 THEN RAISE EXCEPTION 'Check checkout function'; END IF;
  EXECUTE replace(src,old_clause,new_clause);
END $migration$;