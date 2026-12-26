-- Public bucket for Wall listing logos. Only the server (service role) writes;
-- anyone can read, which is how logos are shown on the site.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('wall-logos', 'wall-logos', true, 300000, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO NOTHING;
