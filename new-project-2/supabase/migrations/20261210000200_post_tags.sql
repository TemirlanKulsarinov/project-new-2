ALTER TABLE public.posts
  ADD COLUMN tags text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT posts_tags_limit CHECK (cardinality(tags) <= 8 AND array_position(tags, NULL) IS NULL);
