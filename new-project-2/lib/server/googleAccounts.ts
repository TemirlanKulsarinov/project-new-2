import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import { NextResponse } from "next/server";
import { database, digest } from "@/lib/server/accounts";

const FLOW_SECONDS = 600;
const tokenPattern = /^[a-f0-9]{64}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const callbackPath = "/api/account/google/callback";

export function googleConfig() {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const site = process.env.GOOGLE_OAUTH_ORIGIN?.trim();
  if (!clientId || !secret || !site) return null;
  try {
    const url = new URL(site);
    const local = url.protocol === "http:" && url.hostname === "localhost";
    if (!local && url.protocol !== "https:") return null;
    if (url.href !== url.origin + "/") return null;
    return {
      clientId, secret, origin: url.origin, secure: !local,
      client: new OAuth2Client(clientId, secret, url.origin + callbackPath),
    };
  } catch {
    return null;
  }
}

type Config = NonNullable<ReturnType<typeof googleConfig>>;
type Mode = "login" | "register" | "link" | "recover";
type Flow = {
  mode: Mode; next: string; state: string; verifier: string; nonce: string;
  expires: number; sessionHash?: string;
};

export function safeNext(next: string | null | undefined) {
  if (!next || next.length > 1000 || !next.startsWith("/") || next.startsWith("//")) return "/";
  const base = "https://secretspace.invalid";
  try {
    const url = new URL(next, base);
    return url.origin === base && !url.pathname.startsWith("//")
      ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}

export function googleRedirect(config: Config, path: string, status?: string, next?: string) {
  const url = new URL(path, config.origin);
  if (status) url.searchParams.set("google", status);
  if (next && next !== "/") url.searchParams.set("next", next);
  return NextResponse.redirect(url, { status: 303, headers: {
    "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
  } });
}

export function googleCookie(config: Config, kind: "flow" | "registration" | "recovery") {
  return `${config.secure ? "__Host-" : ""}secretspace_google_${kind}`;
}

export function setGoogleCookie(response: NextResponse, config: Config, kind: "flow" | "registration" | "recovery", value: string) {
  response.cookies.set(googleCookie(config, kind), value, {
    path: "/", secure: config.secure, httpOnly: true, sameSite: "lax", maxAge: value ? FLOW_SECONDS : 0,
  });
}

function signature(config: Config, payload: string) {
  return createHmac("sha256", config.secret).update("secretspace:google:flow:").update(payload).digest();
}

function randomToken() {
  return randomBytes(32).toString("hex");
}

export function startGoogle(config: Config, mode: Mode, next: string, sessionHash?: string) {
  const flow: Flow = {
    mode, next, sessionHash, state: randomToken(), verifier: randomToken(), nonce: randomToken(),
    expires: Date.now() + FLOW_SECONDS * 1000,
  };
  const authorization = new URL(config.client.generateAuthUrl({
    scope: ["openid", "email"],
    state: flow.state,
    code_challenge: createHash("sha256").update(flow.verifier).digest("base64url"),
    code_challenge_method: CodeChallengeMethod.S256,
    prompt: "select_account",
  }));
  authorization.searchParams.set("nonce", flow.nonce);
  const response = NextResponse.redirect(authorization, { status: 303, headers: {
    "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
  } });
  const payload = Buffer.from(JSON.stringify(flow)).toString("base64url");
  setGoogleCookie(response, config, "flow", payload + "." + signature(config, payload).toString("base64url"));
  if (mode === "recover") setGoogleCookie(response,config,"recovery","");
  else setGoogleCookie(response, config, "registration", "");
  return response;
}

export function readGoogleFlow(config: Config, cookie: string | undefined): Flow | null {
  if (!cookie || cookie.length > 3500) return null;
  const [payload, mac, extra] = cookie.split(".");
  if (!payload || !mac || extra !== undefined) return null;
  const actual = Buffer.from(mac, "base64url");
  const expected = signature(config, payload);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const flow = JSON.parse(Buffer.from(payload, "base64url").toString()) as Flow;
    return flow.expires > Date.now() ? flow : null;
  } catch {
    return null;
  }
}

export async function verifiedGoogleIdentity(config: Config, code: string, flow: Flow) {
  const { tokens } = await config.client.getToken({ code, codeVerifier: flow.verifier });
  if (!tokens.id_token) return null;
  const ticket = await config.client.verifyIdToken({ idToken: tokens.id_token, audience: config.clientId });
  const claims = ticket.getPayload();
  const email = claims?.email?.trim().toLowerCase();
  if (!claims || claims.nonce !== flow.nonce || claims.email_verified !== true ||
      !claims.sub || !email || email.length > 254 || !emailPattern.test(email)) return null;
  // For third-party addresses without Workspace, Google cannot vouch for current mailbox control.
  if (!email.endsWith("@gmail.com") && !claims.hd) return null;
  return { sub: claims.sub, email };
}

export async function issueGoogleRegistration(identity: { sub: string; email: string }) {
  const token = randomToken();
  await database().query(
    `WITH expired AS (DELETE FROM public.google_registrations WHERE expires_at <= now())
     INSERT INTO public.google_registrations (token_hash, google_sub, email, expires_at)
     VALUES ($1, $2, $3, now() + $4 * interval '1 second')`,
    [digest(token), identity.sub, identity.email, FLOW_SECONDS],
  );
  return token;
}

export async function googleRegistration(cookie: string | undefined) {
  if (!cookie || !tokenPattern.test(cookie)) return null;
  const tokenHash = digest(cookie);
  const { rows: [entry] } = await database().query<{email: string}>(
    "SELECT email FROM public.google_registrations WHERE token_hash = $1 AND expires_at > now()", [tokenHash],
  );
  return entry ? { tokenHash, email: entry.email } : null;
}
