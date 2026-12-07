import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient, type Client } from "@libsql/client";

export const SESSION_COOKIE = "secretspace_session";
export const SAVED_SESSIONS_COOKIE = "secretspace_saved_sessions";
export const MAX_SAVED_SESSIONS = 11;
export const SESSION_SECONDS = 60 * 60 * 24 * 14;
const SESSION_TOKEN = /^[a-f0-9]{64}$/;
const ATTEMPT_WINDOW = 15 * 60_000;
let connection: Promise<Client> | undefined;

async function connect() {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim();
  if (Boolean(url) !== Boolean(authToken)) {
    throw new Error("Set both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.");
  }
  if (url && !/^(libsql|https):\/\//.test(url)) {
    throw new Error("TURSO_DATABASE_URL must use libsql:// or https://.");
  }

  const path = resolve(/* turbopackIgnore: true */ process.env.SECRETSPACE_DB_PATH ?? "data/secretspace.sqlite");
  if (!url) mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = createClient({ url: url || pathToFileURL(path).href, authToken });
  try {
    if (!url) {
      await db.execute("PRAGMA busy_timeout = 5000");
      await db.execute("PRAGMA journal_mode = WAL");
      await db.execute("PRAGMA foreign_keys = ON");
    }
    await db.batch([
      `CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator'))
    ) STRICT`,
      `CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    ) STRICT`,
      "CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at)",
      `CREATE TABLE IF NOT EXISTS auth_attempts (
      scope TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    ) STRICT`,
      "CREATE INDEX IF NOT EXISTS auth_attempts_expiry ON auth_attempts(expires_at)",
    ], "write");
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function database() {
  connection ??= connect().catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

export const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export async function allowAttempt(scope: string, limit: number) {
  const db = await database();
  const now = Date.now();
  const [, result] = await db.batch([
    { sql: "DELETE FROM auth_attempts WHERE expires_at <= ?", args: [now] },
    {
      sql: `INSERT INTO auth_attempts (scope, attempts, expires_at) VALUES (?, 1, ?)
        ON CONFLICT (scope) DO UPDATE SET attempts = attempts + 1
        RETURNING attempts`,
      args: [scope, now + ATTEMPT_WINDOW],
    },
  ], "write");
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
  const db = await database();
  const result = await db.execute({
    sql: "SELECT account_id FROM sessions WHERE token_hash = ? AND expires_at > ?",
    args: [digest(token), Date.now()],
  });
  return result.rows.length ? Number(result.rows[0].account_id) : undefined;
}

export async function startSession(accountId: number, oldToken?: string) {
  const db = await database();
  const token = randomBytes(32).toString("hex");
  const now = Date.now();
  await db.batch([
    { sql: "DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?", args: [now, oldToken ? digest(oldToken) : null] },
    { sql: "INSERT INTO sessions VALUES (?, ?, ?)", args: [digest(token), accountId, now + SESSION_SECONDS * 1000] },
  ], "write");
  return token;
}

export async function endSessions(tokens: string[]) {
  if (!tokens.length) return;
  const db = await database();
  await db.execute({
    sql: `DELETE FROM sessions WHERE token_hash IN (${tokens.map(() => "?").join(", ")})`,
    args: tokens.map(digest),
  });
}

const profileIdOffset = 1_000_000_000;
const profileFields = `accounts.id + ${profileIdOffset} AS id, username, first_name AS firstName, last_name AS lastName, bio, role`;

export async function savedSessions(cookie: string | undefined, activeId?: number) {
  const tokens = [...new Set(cookie?.split(".").filter((token) => SESSION_TOKEN.test(token)))].slice(0, MAX_SAVED_SESSIONS);
  if (!tokens.length) return [];
  const db = await database();
  const result = await db.execute({
    sql: `SELECT token_hash, ${profileFields} FROM sessions JOIN accounts ON accounts.id = sessions.account_id
      WHERE expires_at > ? AND token_hash IN (${tokens.map(() => "?").join(", ")})`,
    args: [Date.now(), ...tokens.map(digest)],
  });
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
  const db = await database();
  const [account, profiles] = await db.batch([
    { sql: `SELECT ${profileFields} FROM accounts WHERE id = ?`, args: [id] },
    `SELECT ${profileFields} FROM accounts ORDER BY id`,
  ], "read");
  return { user: account.rows[0] ?? null, profiles: profiles.rows, savedAccounts: saved.map(({ profile }) => profile) };
}
