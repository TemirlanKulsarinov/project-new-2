BEGIN;

ALTER TABLE public.social_media ADD COLUMN privacy_safe boolean NOT NULL DEFAULT false;
CREATE INDEX sessions_account ON public.sessions(account_id);
CREATE INDEX IF NOT EXISTS interactions_actor_time ON public.post_interactions(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS posts_author_time ON public.posts(author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS messages_sender_time ON public.messages(sender_id, created_at DESC);
ALTER TABLE public.chat_group_messages ADD COLUMN client_key uuid;
CREATE UNIQUE INDEX group_messages_client_key ON public.chat_group_messages(group_id,sender_id,client_key) WHERE client_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS group_messages_sender_time ON public.chat_group_messages(sender_id, created_at DESC);

CREATE TABLE public.account_recovery (
  token_hash text PRIMARY KEY,
  account_id integer NOT NULL REFERENCES public.accounts ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX account_recovery_expiry ON public.account_recovery(expires_at);

CREATE TABLE public.chat_requests (
  sender_id integer NOT NULL REFERENCES public.accounts ON DELETE CASCADE,
  recipient_id integer NOT NULL REFERENCES public.accounts ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  PRIMARY KEY (sender_id, recipient_id),
  CHECK (sender_id <> recipient_id)
);
INSERT INTO public.chat_requests(sender_id,recipient_id,status,created_at,decided_at)
SELECT least(sender_id,recipient_id),greatest(sender_id,recipient_id),'accepted',min(created_at),min(created_at)
FROM public.messages GROUP BY least(sender_id,recipient_id),greatest(sender_id,recipient_id);

CREATE INDEX chat_requests_incoming ON public.chat_requests(recipient_id, status, created_at DESC);

CREATE TABLE public.moderation_cases (
  kind text NOT NULL CHECK (kind IN ('post','comment','account')),
  target_id integer NOT NULL,
  assignee_id integer REFERENCES public.accounts ON DELETE SET NULL,
  urgent boolean NOT NULL DEFAULT false,
  PRIMARY KEY (kind, target_id)
);
CREATE TABLE public.report_receipts (
  id integer PRIMARY KEY,
  reporter_id integer NOT NULL REFERENCES public.accounts ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('post','comment','account')),
  reason text NOT NULL,
  created_at timestamptz NOT NULL,
  outcome text,
  closed_at timestamptz
);
CREATE INDEX report_receipts_reporter ON public.report_receipts(reporter_id, created_at DESC);

INSERT INTO public.report_receipts (id, reporter_id, kind, reason, created_at)
SELECT id, reporter_id, CASE WHEN post_id IS NOT NULL THEN 'post'
  WHEN comment_id IS NOT NULL THEN 'comment' ELSE 'account' END, reason, created_at FROM public.reports;

CREATE FUNCTION public.track_report_receipt() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  item_kind text;
  target integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.report_receipts (id,reporter_id,kind,reason,created_at)
    VALUES (NEW.id,NEW.reporter_id,CASE WHEN NEW.post_id IS NOT NULL THEN 'post'
      WHEN NEW.comment_id IS NOT NULL THEN 'comment' ELSE 'account' END,NEW.reason,NEW.created_at);
  ELSE
    item_kind := CASE WHEN OLD.post_id IS NOT NULL THEN 'post'
      WHEN OLD.comment_id IS NOT NULL THEN 'comment' ELSE 'account' END;
    target := coalesce(OLD.post_id,OLD.comment_id,OLD.target_account_id);
    UPDATE public.report_receipts SET closed_at=now(),outcome=(
      SELECT l.decision FROM public.moderation_log l
      WHERE l.target_kind=item_kind AND l.target_id=target
        AND l.created_at>=OLD.created_at AND l.decision IN ('approve','delete','dismiss')
      ORDER BY l.id DESC LIMIT 1
    ) WHERE id=OLD.id;
    IF NOT EXISTS (SELECT 1 FROM public.reports r WHERE
        item_kind='post' AND r.post_id=target OR
        item_kind='comment' AND r.comment_id=target OR
        item_kind='account' AND r.target_account_id=target) THEN
      DELETE FROM public.moderation_cases WHERE kind=item_kind AND target_id=target;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER track_report_receipt AFTER INSERT OR DELETE ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.track_report_receipt();

CREATE FUNCTION public.signal_secretspace_chat() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  first_id integer;
  second_id integer;
  group_key integer;
BEGIN
  IF TG_TABLE_NAME = 'chat_group_messages' OR TG_TABLE_NAME = 'chat_group_members' THEN
    group_key := CASE WHEN TG_OP = 'DELETE' THEN OLD.group_id ELSE NEW.group_id END;
    PERFORM pg_catalog.pg_notify('secretspace_chat', jsonb_build_object('account',account_id,'group',group_key)::text)
    FROM public.chat_group_members WHERE group_id=group_key;
    IF TG_TABLE_NAME = 'chat_group_members' THEN
      first_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.account_id ELSE NEW.account_id END;
      PERFORM pg_catalog.pg_notify('secretspace_chat', jsonb_build_object('account',first_id,'group',group_key)::text);
    END IF;
  ELSE
    first_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.sender_id ELSE NEW.sender_id END;
    second_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.recipient_id ELSE NEW.recipient_id END;
    PERFORM pg_catalog.pg_notify('secretspace_chat', jsonb_build_object('account',first_id,'peer',second_id)::text);
    PERFORM pg_catalog.pg_notify('secretspace_chat', jsonb_build_object('account',second_id,'peer',first_id)::text);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER signal_messages AFTER INSERT OR UPDATE OR DELETE ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.signal_secretspace_chat();
CREATE TRIGGER signal_chat_requests AFTER INSERT OR UPDATE OR DELETE ON public.chat_requests
FOR EACH ROW EXECUTE FUNCTION public.signal_secretspace_chat();
CREATE TRIGGER signal_group_messages AFTER INSERT OR UPDATE OR DELETE ON public.chat_group_messages
FOR EACH ROW EXECUTE FUNCTION public.signal_secretspace_chat();
CREATE TRIGGER signal_group_members AFTER INSERT OR UPDATE OR DELETE ON public.chat_group_members
FOR EACH ROW EXECUTE FUNCTION public.signal_secretspace_chat();

ALTER TABLE public.account_recovery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_recovery, public.chat_requests, public.moderation_cases, public.report_receipts FROM anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.track_report_receipt(), public.signal_secretspace_chat() FROM PUBLIC;
COMMIT;
