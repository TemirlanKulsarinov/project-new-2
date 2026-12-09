BEGIN;

CREATE TABLE public.accounts (
  id integer GENERATED ALWAYS AS IDENTITY (START WITH 100000000 MAXVALUE 1147483647) PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  username text NOT NULL UNIQUE CHECK (username = lower(username)),
  first_name text NOT NULL,
  last_name text NOT NULL,
  bio text NOT NULL DEFAULT '',
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator'))
);

CREATE TABLE public.sessions (
  token_hash text PRIMARY KEY,
  account_id integer NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  expires_at bigint NOT NULL
);
CREATE INDEX sessions_expiry ON public.sessions (expires_at);

CREATE TABLE public.auth_attempts (
  scope text PRIMARY KEY,
  attempts integer NOT NULL,
  expires_at bigint NOT NULL
);
CREATE INDEX auth_attempts_expiry ON public.auth_attempts (expires_at);

ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.accounts, public.sessions, public.auth_attempts FROM anon, authenticated, service_role;

COMMIT;
