BEGIN;

ALTER TABLE public.messages ADD COLUMN forwarded boolean NOT NULL DEFAULT false;
CREATE TABLE public.forwarded_media (
  message_id integer REFERENCES public.messages(id) ON DELETE CASCADE,
  media_id uuid REFERENCES public.social_media(id) ON DELETE CASCADE,
  PRIMARY KEY (message_id, media_id)
);
CREATE INDEX forwarded_media_media ON public.forwarded_media(media_id);

CREATE TABLE public.chat_pins (
  account_id integer REFERENCES public.accounts(id) ON DELETE CASCADE,
  peer_id integer REFERENCES public.accounts(id) ON DELETE CASCADE,
  message_id integer NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  PRIMARY KEY (account_id, peer_id)
);
CREATE INDEX chat_pins_message ON public.chat_pins(message_id);
CREATE INDEX chat_pins_peer ON public.chat_pins(peer_id);

CREATE TABLE public.chat_typing (
  account_id integer PRIMARY KEY REFERENCES public.accounts(id) ON DELETE CASCADE,
  peer_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX chat_typing_peer ON public.chat_typing(peer_id);

CREATE TABLE public.chat_groups (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 60)
);
CREATE TABLE public.chat_group_members (
  group_id integer REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  account_id integer REFERENCES public.accounts(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
  PRIMARY KEY (group_id, account_id)
);
CREATE INDEX chat_group_members_account ON public.chat_group_members(account_id);
CREATE TABLE public.chat_group_messages (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id integer NOT NULL REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  sender_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_group_messages_group ON public.chat_group_messages(group_id, id);
CREATE INDEX chat_group_messages_sender ON public.chat_group_messages(sender_id);

CREATE TABLE public.chat_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  caller_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  callee_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  video boolean NOT NULL,
  offer text NOT NULL CHECK (length(offer) BETWEEN 1 AND 40000),
  answer text CHECK (length(answer) BETWEEN 1 AND 40000),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '90 seconds'),
  ended_at timestamptz,
  CHECK (caller_id <> callee_id)
);
CREATE INDEX chat_calls_callee ON public.chat_calls(callee_id, expires_at);
CREATE INDEX chat_calls_caller ON public.chat_calls(caller_id, expires_at);

ALTER TABLE public.forwarded_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_typing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_group_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_calls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.forwarded_media, public.chat_pins, public.chat_typing, public.chat_groups, public.chat_group_members,
  public.chat_group_messages, public.chat_calls FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
