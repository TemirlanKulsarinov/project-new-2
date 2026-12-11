import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { browserSession, keepPrevious, sessionReply } from "@/lib/server/accountSession";
import { database, digest, MAX_SAVED_SESSIONS, startSession } from "@/lib/server/accounts";
import {
  googleConfig, googleCookie, googleRedirect, issueGoogleRegistration, readGoogleFlow,
  setGoogleCookie, verifiedGoogleIdentity,
} from "@/lib/server/googleAccounts";

export async function GET(request: NextRequest) {
  const config = googleConfig();
  if (!config) return new NextResponse("Вход через Google пока не настроен.", { status: 503 });
  const flow = readGoogleFlow(config, request.cookies.get(googleCookie(config, "flow"))?.value);
  const params = request.nextUrl.searchParams;
  // Invalid state must not cancel an OAuth flow that is already in progress in this browser.
  if (!flow || params.get("state") !== flow.state) return googleRedirect(config, "/login", "expired");

  const fallback = flow.mode === "recover" ? "/recover" : flow.mode === "link" ? "/settings" : flow.mode === "register" ? "/register" : "/login";
  const finish = (path: string, status?: string, next?: string) => {
    const response = googleRedirect(config, path, status, next);
    setGoogleCookie(response, config, "flow", "");
    return response;
  };
  const code = params.get("code");
  if (params.has("error") || !code) return finish(fallback, "cancelled", flow.next);

  try {
    const identity = await verifiedGoogleIdentity(config, code, flow);
    if (!identity) return finish(fallback, "email", flow.next);

    const db = database();
    if (flow.mode === "recover") {
      const token = randomBytes(32).toString("hex");
      const result = await db.query(`
        WITH expired AS (DELETE FROM public.account_recovery WHERE expires_at<=now())
        INSERT INTO public.account_recovery(token_hash,account_id,expires_at)
        SELECT $1,id,now()+interval '10 minutes' FROM public.accounts WHERE google_sub=$2
      `,[digest(token),identity.sub]);
      if (!result.rowCount) return finish("/recover","recovery-unavailable");
      const response = finish("/recover","verified");
      setGoogleCookie(response,config,"recovery",token);
      return response;
    }
    const session = await browserSession(request);
    if (flow.mode === "link") {
      const { id, token } = session;
      if (id === undefined || !token || digest(token) !== flow.sessionHash) return finish("/login", "expired");
      const result = await db.query(
        `UPDATE public.accounts SET google_sub = $1
         WHERE id = $2 AND email = $3 AND (google_sub IS NULL OR google_sub = $1)
           AND NOT EXISTS (SELECT 1 FROM public.accounts WHERE google_sub = $1 AND id <> $2)`,
        [identity.sub, id, identity.email],
      );
      return finish("/settings", result.rowCount ? "linked" : "link-mismatch");
    }

    const { rows: [account] } = await db.query<{id: number; google_sub: string | null}>(
      `SELECT id, google_sub FROM public.accounts WHERE google_sub = $1 OR email = $2
       ORDER BY (google_sub = $1) DESC NULLS LAST LIMIT 1`, [identity.sub, identity.email],
    );
    const prior = session.saved.find((entry) => entry.id === account?.id);
    if (account && account.google_sub !== identity.sub) return finish("/login", "existing", flow.next);
    if (session.id !== account?.id && !prior && session.saved.length >= MAX_SAVED_SESSIONS) {
      return finish(fallback, "limit", flow.next);
    }
    if (!account) {
      const response = finish("/register", undefined, flow.next);
      setGoogleCookie(response, config, "registration", await issueGoogleRegistration(identity));
      return response;
    }
    const saved = await keepPrevious(session, account.id);
    const token = await startSession(account.id, session.id === account.id ? session.token : prior?.token);
    return token ? sessionReply(request, finish(flow.next), token, saved, config.secure) : finish(fallback,"failed");
  } catch (error) {
    // OAuth HTTP errors can include request credentials and tokens in their metadata.
    const conflict = flow.mode === "link" && (error as { code?: string } | null)?.code === "23505";
    if (!conflict) console.error("Google sign-in failed:", error instanceof Error ? error.name : "Error");
    return finish(fallback, conflict ? "link-mismatch" : "failed", flow.next);
  }
}
