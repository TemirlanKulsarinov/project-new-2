BEGIN;
ALTER TABLE public.notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE public.notifications ADD CHECK (kind IN ('reveal','comment','report','moderation','mention','message'));

CREATE TABLE public.notification_preferences (
  account_id int PRIMARY KEY REFERENCES public.accounts(id) ON DELETE CASCADE,
  disabled text[] NOT NULL DEFAULT '{}',
  muted_posts int[] NOT NULL DEFAULT '{}',
  CHECK (disabled <@ ARRAY['reveal','comment','mention','message'])
);

CREATE TABLE public.account_restrictions (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id int NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  moderator_id int REFERENCES public.accounts(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('warning','posts','messages','ban')),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  CHECK (kind IN ('warning','ban') OR ends_at IS NOT NULL)
);
CREATE INDEX account_restrictions_account ON public.account_restrictions(account_id, kind, ends_at);
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_restrictions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_preferences, public.account_restrictions FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
