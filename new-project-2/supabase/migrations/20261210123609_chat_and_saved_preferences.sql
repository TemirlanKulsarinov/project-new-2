BEGIN;
ALTER TABLE public.posts ADD COLUMN afterword text CHECK (char_length(afterword) BETWEEN 1 AND 600);
ALTER TABLE public.messages ADD COLUMN client_key uuid;
ALTER TABLE public.chat_group_messages ADD COLUMN reply_id integer REFERENCES public.chat_group_messages(id) ON DELETE SET NULL;
CREATE INDEX chat_group_messages_reply ON public.chat_group_messages(reply_id);
CREATE UNIQUE INDEX messages_client_key ON public.messages(sender_id,client_key) WHERE client_key IS NOT NULL;

CREATE TABLE public.saved_folders (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 50),
  UNIQUE (account_id,id)
);
CREATE UNIQUE INDEX saved_folders_title ON public.saved_folders(account_id,lower(title));
CREATE TABLE public.saved_folder_items (
  account_id integer NOT NULL,
  post_id integer NOT NULL,
  folder_id integer NOT NULL,
  kind text GENERATED ALWAYS AS ('bookmark'::text) STORED,
  PRIMARY KEY (account_id,post_id),
  FOREIGN KEY (account_id,folder_id) REFERENCES public.saved_folders(account_id,id) ON DELETE CASCADE,
  FOREIGN KEY (post_id,kind,account_id) REFERENCES public.post_interactions(post_id,kind,account_id) ON DELETE CASCADE
);
CREATE INDEX saved_folder_items_folder ON public.saved_folder_items(account_id,folder_id);
CREATE INDEX saved_folder_items_bookmark ON public.saved_folder_items(post_id,kind,account_id);

CREATE TABLE public.chat_notification_rules (
  account_id integer REFERENCES public.accounts(id) ON DELETE CASCADE,
  scope text CHECK (scope IN ('peer','group')),
  target_id integer CHECK (target_id > 0),
  mode text NOT NULL CHECK (mode IN ('mute','mentions')),
  until_at timestamptz,
  PRIMARY KEY (account_id,scope,target_id),
  CHECK (mode <> 'mentions' OR (scope='group' AND until_at IS NULL))
);

ALTER TABLE public.saved_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_folder_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_notification_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.saved_folders,public.saved_folder_items,public.chat_notification_rules FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
