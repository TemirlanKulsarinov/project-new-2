BEGIN;

ALTER TABLE public.accounts ADD COLUMN google_sub text UNIQUE;

CREATE TABLE public.google_registrations (
  token_hash text PRIMARY KEY,
  google_sub text NOT NULL,
  email text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX google_registrations_expiry ON public.google_registrations (expires_at);

ALTER TABLE public.google_registrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.google_registrations FROM anon, authenticated, service_role;

COMMIT;
