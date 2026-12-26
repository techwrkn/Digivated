-- Existing rows have no reliable queue-entry time. Preserve NULL until a new entry.
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.listings ADD COLUMN queue_entered_at timestamptz;
CREATE FUNCTION public.digivated_record_queue_entry() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'queued' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    NEW.queue_entered_at := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.digivated_record_queue_entry() FROM PUBLIC, anon, authenticated;
-- Runs after assign_free_date in the alphabetical BEFORE trigger order.
CREATE TRIGGER record_queue_entry BEFORE INSERT OR UPDATE OF status ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.digivated_record_queue_entry();
