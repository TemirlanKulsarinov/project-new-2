BEGIN;
CREATE TABLE public.account_media_cleanup (
  media_id uuid PRIMARY KEY,
  retry_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX account_media_cleanup_retry ON public.account_media_cleanup(retry_at);
ALTER TABLE public.account_media_cleanup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_media_cleanup FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
