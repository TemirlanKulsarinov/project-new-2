BEGIN;

ALTER TABLE public.accounts ADD COLUMN registered_at timestamptz;
ALTER TABLE public.accounts ALTER COLUMN registered_at SET DEFAULT now();

CREATE TABLE public.posts (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 600),
  created_at timestamptz NOT NULL DEFAULT now(),
  reveal_mode text NOT NULL CHECK (reveal_mode IN ('public', 'likes', 'time')),
  reveal_likes integer CHECK (reveal_likes BETWEEN 1 AND 100),
  reveal_at timestamptz,
  revealed_at timestamptz,
  deletion_requested_at timestamptz,
  CHECK ((reveal_mode = 'likes') = (reveal_likes IS NOT NULL)),
  CHECK ((reveal_mode = 'time') = (reveal_at IS NOT NULL)),
  CHECK (reveal_mode <> 'public' OR revealed_at IS NOT NULL)
);
CREATE INDEX posts_author ON public.posts(author_id);
CREATE INDEX posts_due ON public.posts(reveal_at) WHERE revealed_at IS NULL AND reveal_mode = 'time';

CREATE TABLE public.comments (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id integer NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  parent_id integer REFERENCES public.comments(id) ON DELETE SET NULL,
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comments_post ON public.comments(post_id, id);
CREATE INDEX comments_author ON public.comments(author_id);
CREATE INDEX comments_parent ON public.comments(parent_id);

CREATE TABLE public.post_interactions (
  post_id integer NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  account_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('like', 'repost', 'bookmark', 'watch')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, kind, account_id)
);
CREATE INDEX post_interactions_account ON public.post_interactions(account_id, kind, created_at DESC);

CREATE TABLE public.relationships (
  source_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  target_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('follow', 'block')),
  CHECK (source_id <> target_id),
  PRIMARY KEY (source_id, target_id, kind)
);
CREATE INDEX relationships_target ON public.relationships(target_id, kind);

CREATE TABLE public.tag_subscriptions (
  account_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  tag text NOT NULL CHECK (char_length(tag) BETWEEN 2 AND 41),
  PRIMARY KEY (account_id, tag)
);

CREATE TABLE public.messages (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sender_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  recipient_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  text text NOT NULL CHECK (char_length(text) <= 1000),
  reply_id integer REFERENCES public.messages(id) ON DELETE SET NULL,
  reactions jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  read_at timestamptz,
  CHECK (sender_id <> recipient_id)
);
CREATE INDEX messages_sender ON public.messages(sender_id, id);
CREATE INDEX messages_recipient ON public.messages(recipient_id, id);
CREATE INDEX messages_reply ON public.messages(reply_id);

CREATE TABLE public.social_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  post_id integer REFERENCES public.posts(id) ON DELETE SET NULL,
  message_id integer REFERENCES public.messages(id) ON DELETE SET NULL,
  name text NOT NULL,
  mime_type text NOT NULL,
  bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 26214400),
  ready boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(post_id, message_id) <= 1)
);
CREATE INDEX social_media_owner ON public.social_media(owner_id);
CREATE INDEX social_media_post ON public.social_media(post_id);
CREATE INDEX social_media_message ON public.social_media(message_id);

CREATE TABLE public.reports (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  post_id integer REFERENCES public.posts(id) ON DELETE CASCADE,
  comment_id integer REFERENCES public.comments(id) ON DELETE CASCADE,
  target_account_id integer REFERENCES public.accounts(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(post_id, comment_id, target_account_id) = 1)
);
CREATE UNIQUE INDEX reports_post_once ON public.reports (post_id, reporter_id) WHERE post_id IS NOT NULL;
CREATE UNIQUE INDEX reports_comment_once ON public.reports (comment_id, reporter_id) WHERE comment_id IS NOT NULL;
CREATE UNIQUE INDEX reports_account_once ON public.reports (target_account_id, reporter_id) WHERE target_account_id IS NOT NULL;
CREATE INDEX reports_reporter ON public.reports(reporter_id);

CREATE TABLE public.notifications (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  post_id integer REFERENCES public.posts(id) ON DELETE SET NULL,
  comment_id integer REFERENCES public.comments(id) ON DELETE SET NULL,
  from_account_id integer REFERENCES public.accounts(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('reveal', 'comment', 'report', 'moderation', 'mention')),
  detail text,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX notifications_account ON public.notifications(account_id, id DESC);
CREATE INDEX notifications_post ON public.notifications(post_id);
CREATE INDEX notifications_comment ON public.notifications(comment_id);
CREATE INDEX notifications_origin ON public.notifications(from_account_id);

CREATE TABLE public.moderation_log (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  moderator_id integer REFERENCES public.accounts(id) ON DELETE SET NULL,
  target_kind text NOT NULL CHECK (target_kind IN ('post', 'comment', 'account')),
  target_id integer NOT NULL,
  decision text NOT NULL CHECK (decision IN ('delete', 'approve', 'reject', 'dismiss')),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz
);
CREATE INDEX moderation_log_created ON public.moderation_log(created_at DESC);
CREATE INDEX moderation_log_moderator ON public.moderation_log(moderator_id);

CREATE TABLE public.profile_details (
  account_id integer PRIMARY KEY REFERENCES public.accounts(id) ON DELETE CASCADE,
  cover_url text,
  link_url text,
  pinned_post_id integer REFERENCES public.posts(id) ON DELETE SET NULL
);
CREATE INDEX profile_details_pin ON public.profile_details(pinned_post_id);

DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY[
    'posts','comments','post_interactions','relationships','tag_subscriptions','messages',
    'social_media','reports','notifications','moderation_log','profile_details'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role', name);
  END LOOP;
END $$;

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('secretspace-media', 'secretspace-media', false, 26214400);

COMMIT;
