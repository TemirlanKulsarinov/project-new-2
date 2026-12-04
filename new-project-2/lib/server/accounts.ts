import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const SESSION_COOKIE = "secretspace_session";
export const SESSION_SECONDS = 60 * 60 * 24 * 14;
const ATTEMPT_WINDOW = 15 * 60_000;
let connection: DatabaseSync | undefined;

export function database() {
  if (connection) return connection;
  const path = resolve(/* turbopackIgnore: true */ process.env.SECRETSPACE_DB_PATH ?? "data/secretspace.sqlite");
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS auth_attempts (
      scope TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS auth_attempts_expiry ON auth_attempts(expires_at);
  `);
  connection = db;
  return db;
}

export const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export function allowAttempt(scope: string, limit: number) {
  const db = database();
  const now = Date.now();
  db.prepare("DELETE FROM auth_attempts WHERE expires_at <= ?").run(now);
  const row = db.prepare(`
    INSERT INTO auth_attempts (scope, attempts, expires_at) VALUES (?, 1, ?)
    ON CONFLICT (scope) DO UPDATE SET attempts = attempts + 1
    RETURNING attempts
  `).get(scope, now + ATTEMPT_WINDOW);
  return Number(row?.attempts) <= limit;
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

export function getAccountId(token: string | undefined) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return undefined;
  const row = database().prepare(
    "SELECT account_id FROM sessions WHERE token_hash = ? AND expires_at > ?"
  ).get(digest(token), Date.now());
  return row ? Number(row.account_id) : undefined;
}

export function startSession(accountId: number, oldToken?: string) {
  const db = database();
  const token = randomBytes(32).toString("hex");
  const now = Date.now();
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
  endSession(oldToken);
  db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(digest(token), accountId, now + SESSION_SECONDS * 1000);
  return token;
}

export function endSession(token?: string) {
  if (token) database().prepare("DELETE FROM sessions WHERE token_hash = ?").run(digest(token));
}

const profileFields = "id + 1000000000 AS id, username, first_name AS firstName, last_name AS lastName, bio, role";

export function accountPayload(id: number) {
  const db = database();
  return {
    user: db.prepare(`SELECT ${profileFields} FROM accounts WHERE id = ?`).get(id),
    profiles: db.prepare(`SELECT ${profileFields} FROM accounts ORDER BY id`).all(),
  };
}
