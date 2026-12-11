import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { Pool } from "pg";

export const SESSION_COOKIE = "secretspace_session";
export const SAVED_SESSIONS_COOKIE = "secretspace_saved_sessions";
export const MAX_SAVED_SESSIONS = 11;
export const SESSION_SECONDS = 60 * 60 * 24 * 14;
const SESSION_TOKEN = /^[a-f0-9]{64}$/;
const ATTEMPT_WINDOW = 15 * 60_000;
let connection: Pool | undefined;

export function database() {
  if (connection) return connection;
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString || !/^postgres(?:ql)?:\/\//.test(connectionString)) {
    throw new Error("Укажите строку подключения Supabase PostgreSQL в DATABASE_URL.");
  }
  connection = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 5000 });
  connection.on("error", (error) => console.error("PostgreSQL pool:", error.message));
  return connection;
}

export const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export async function allowAttempt(scope: string, limit: number) {
  const db = database();
  const now = Date.now();
  const result = await db.query(
    `INSERT INTO public.auth_attempts (scope, attempts, expires_at) VALUES ($1, 1, $2)
     ON CONFLICT (scope) DO UPDATE SET
       attempts = CASE WHEN auth_attempts.expires_at <= $3 THEN 1 ELSE auth_attempts.attempts + 1 END,
       expires_at = CASE WHEN auth_attempts.expires_at <= $3 THEN EXCLUDED.expires_at ELSE auth_attempts.expires_at END
     RETURNING attempts`,
    [scope, now + ATTEMPT_WINDOW, now],
  );
  if (scope === "auth:total" && Number(result.rows[0].attempts) === 1) {
    await db.query("DELETE FROM public.auth_attempts WHERE expires_at <= $1", [now]);
  }
  return Number(result.rows[0]?.attempts) <= limit;
}

function deriveKey(password: string, salt: string) {
  return new Promise<Buffer>((resolveKey, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => error ? reject(error) : resolveKey(key));
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await deriveKey(password, salt)).toString("hex")}`;
}

export async function passwordMatches(password: string, stored?: string) {
  const [salt, expected] = (stored ?? "").split(":");
  const actual = await deriveKey(password, salt || "00000000000000000000000000000000");
  return Boolean(expected) && timingSafeEqual(actual, Buffer.from(expected, "hex"));
}

export async function getAccountId(token: string | undefined) {
  if (!token || !SESSION_TOKEN.test(token)) return undefined;
  const db = database();
  const result = await db.query(
    "SELECT account_id FROM public.sessions WHERE token_hash = $1 AND expires_at > $2",
    [digest(token), Date.now()],
  );
  return result.rows.length ? Number(result.rows[0].account_id) : undefined;
}

export async function startSession(accountId: number, oldToken?: string, verifiedPasswordHash?: string) {
  const db = database();
  const token = randomBytes(32).toString("hex");
  const now = Date.now();
  const inserted = await db.query(
    `WITH verified AS (
       SELECT id FROM public.accounts WHERE id=$4 AND ($6::text IS NULL OR password_hash=$6) FOR UPDATE
     ), expired_sessions AS (
       DELETE FROM public.sessions WHERE expires_at <= $1 OR (token_hash = $2 AND EXISTS (SELECT 1 FROM verified))
     )
     INSERT INTO public.sessions (token_hash, account_id, expires_at) SELECT $3,id,$5 FROM verified`,
    [now, oldToken ? digest(oldToken) : null, digest(token), accountId, now + SESSION_SECONDS * 1000, verifiedPasswordHash ?? null],
  );
  return inserted.rowCount ? token : undefined;
}

export async function endSessions(tokens: string[]) {
  if (!tokens.length) return;
  const db = database();
  await db.query("DELETE FROM public.sessions WHERE token_hash = ANY($1::text[])", [tokens.map(digest)]);
}

export const profileIdOffset = 1_000_000_000;
const profileFields = `accounts.id + ${profileIdOffset} AS id, username, first_name AS "firstName", last_name AS "lastName", bio, role`;

export async function savedSessions(cookie: string | undefined, activeId?: number) {
  const tokens = [...new Set(cookie?.split(".").filter((token) => SESSION_TOKEN.test(token)))].slice(0, MAX_SAVED_SESSIONS);
  if (!tokens.length) return [];
  const db = database();
  const result = await db.query<{ token_hash: string; id: number; username: string; firstName: string; lastName: string; bio: string; role: string }>(
    `SELECT token_hash, ${profileFields} FROM public.sessions JOIN public.accounts ON accounts.id = sessions.account_id
     WHERE expires_at > $1 AND token_hash = ANY($2::text[])`,
    [Date.now(), tokens.map(digest)],
  );
  const rows = new Map(result.rows.map(({ token_hash, ...profile }) => [token_hash, profile]));
  const seen = new Set([activeId]);
  return tokens.flatMap((token) => {
    const profile = rows.get(digest(token));
    if (!profile) return [];
    const id = Number(profile.id) - profileIdOffset;
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ id, token, profile }];
  });
}

export async function accountPayload(id: number, saved: Awaited<ReturnType<typeof savedSessions>>) {
  const db = database();
  const { rows: profiles } = await db.query(`SELECT ${profileFields} FROM public.accounts ORDER BY id`);
  const user = profiles.find((profile) => profile.id === id + profileIdOffset) ?? null;
  return { user, profiles, savedAccounts: saved.map(({ profile }) => profile) };
}
