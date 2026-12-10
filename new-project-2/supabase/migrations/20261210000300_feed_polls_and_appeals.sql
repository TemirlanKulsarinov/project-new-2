BEGIN;
ALTER TABLE public.posts ADD COLUMN poll_question text, ADD COLUMN poll_options text[];
ALTER TABLE public.posts ADD CHECK (
  (poll_question IS NULL AND poll_options IS NULL)
  OR (poll_question IS NOT NULL AND poll_options IS NOT NULL
    AND char_length(poll_question) BETWEEN 1 AND 120 AND cardinality(poll_options) BETWEEN 2 AND 5)
);
CREATE TABLE public.poll_votes (
  post_id integer REFERENCES public.posts(id) ON DELETE CASCADE,
  account_id integer REFERENCES public.accounts(id) ON DELETE CASCADE,
  choice integer NOT NULL CHECK (choice BETWEEN 0 AND 4),
  PRIMARY KEY (post_id,account_id)
);
CREATE INDEX poll_votes_account ON public.poll_votes(account_id);

CREATE TABLE public.hidden_feed_posts (
  account_id integer REFERENCES public.accounts(id) ON DELETE CASCADE,
  post_id integer REFERENCES public.posts(id) ON DELETE CASCADE,
  PRIMARY KEY(account_id,post_id)
);
CREATE INDEX hidden_feed_posts_post ON public.hidden_feed_posts(post_id);
CREATE TABLE public.deprioritized_tags (
  account_id integer REFERENCES public.accounts(id) ON DELETE CASCADE,
  tag text NOT NULL CHECK (char_length(tag) BETWEEN 2 AND 41),
  PRIMARY KEY(account_id,tag)
);

CREATE TABLE public.report_snapshots (
  id integer PRIMARY KEY,
  post_id integer NOT NULL,
  comment_id integer,
  title text NOT NULL,
  body text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.account_restrictions ADD COLUMN lifted_at timestamptz;
CREATE TABLE public.restriction_appeals (
  restriction_id integer PRIMARY KEY REFERENCES public.account_restrictions(id) ON DELETE CASCADE,
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  decision text CHECK (decision IN ('accepted','rejected')),
  response text CHECK (char_length(response) BETWEEN 1 AND 500),
  reviewer_id integer REFERENCES public.accounts(id) ON DELETE SET NULL,
  resolved_at timestamptz
);
CREATE INDEX restriction_appeals_reviewer ON public.restriction_appeals(reviewer_id);

ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hidden_feed_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deprioritized_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restriction_appeals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.poll_votes, public.hidden_feed_posts, public.deprioritized_tags,
  public.report_snapshots, public.restriction_appeals FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
