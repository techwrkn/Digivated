-- Imported directory listings took the first 130 characters of the description
-- as their tagline, often ending mid-word. End those at a whole word with an
-- ellipsis instead. Only untouched imported taglines (still a prefix of the
-- description) change; a tagline a maker edited is left alone.
UPDATE public.listings
SET tagline = regexp_replace(regexp_replace(left(btrim(regexp_replace(description, '\s+', ' ', 'g')), 129),
  '\s+\S*$', ''), '[\s,;:.–—-]+$', '') || '…'
WHERE legacy_ref IS NOT NULL
  AND description IS NOT NULL
  AND length(tagline) >= 120
  AND right(tagline, 1) <> '…'
  AND length(btrim(regexp_replace(description, '\s+', ' ', 'g'))) > length(tagline)
  AND left(btrim(regexp_replace(description, '\s+', ' ', 'g')), length(tagline)) = tagline;
