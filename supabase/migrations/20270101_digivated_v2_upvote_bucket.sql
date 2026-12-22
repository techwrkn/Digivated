-- A new enum value must be committed before functions can use it, so it has its own migration.
ALTER TYPE public.point_bucket ADD VALUE IF NOT EXISTS 'upvote';
