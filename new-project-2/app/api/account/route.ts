import { NextRequest, NextResponse } from "next/server";
import {
  accountPayload, allowAttempt, database, digest, endSessions, getAccountId,
  hashPassword, MAX_SAVED_SESSIONS, passwordMatches, SAVED_SESSIONS_COOKIE,
  savedSessions, SESSION_COOKIE, SESSION_SECONDS, startSession,
} from "@/lib/server/accounts";


const demoUsernames = new Set([
  "temirlan", "dinmukhammad", "aituar", "aliya.nur", "ruslan_lens",
  "aruzhan.ds", "daniyar.beats", "madina.ux", "yerlan.startup", "amina.travel",
]);

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

const guest = { user: null, profiles: [], savedAccounts: [] };
type SavedSessions = Awaited<ReturnType<typeof savedSessions>>;

async function browserSession(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const id = await getAccountId(token);
  const backups = request.cookies.get(SAVED_SESSIONS_COOKIE)?.value;
  const saved = id === undefined ? [] : await savedSessions(backups, id);
  return { id, token, saved };
}

function sessionReply(request: NextRequest, response: NextResponse, token: string, saved: SavedSessions) {
  const options = {
    httpOnly: true, secure: request.nextUrl.protocol === "https:", sameSite: "lax" as const,
    path: "/", maxAge: SESSION_SECONDS,
  };
  response.cookies.set(SESSION_COOKIE, token, { ...options, maxAge: token ? SESSION_SECONDS : 0 });
  const backups = saved.map((entry) => entry.token).join(".");
  response.cookies.set(SAVED_SESSIONS_COOKIE, backups, { ...options, maxAge: backups ? SESSION_SECONDS : 0 });
  return response;
}

async function keepPrevious(session: Awaited<ReturnType<typeof browserSession>>, nextId: number) {
  const { id, token, saved } = session;
  const remaining = saved.filter((entry) => entry.id !== nextId);
  if (id === undefined || id === nextId || !token) return remaining;
  // Сохраняем прежнюю сессию с её исходным сроком действия.
  return savedSessions([token, ...remaining.map((entry) => entry.token)].join("."), nextId);
}

function originAllowed(request: NextRequest) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site" || site === "same-site") return false;
  return !origin || site === "same-origin" || origin === request.nextUrl.origin;
}

async function fields(request: NextRequest) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return null;
  const text = await request.text();
  if (text.length > 4096) return null;
  try {
    const data: unknown = JSON.parse(text);
    return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function value(body: Record<string, unknown>, key: string) {
  return typeof body[key] === "string" ? body[key] as string : "";
}

function profileFields(body: Record<string, unknown>) {
  const firstName = value(body, "firstName").trim();
  const lastName = value(body, "lastName").trim();
  const bio = value(body, "bio").trim();
  return firstName && lastName && firstName.length <= 30 && lastName.length <= 30 && bio.length <= 200
    ? { firstName, lastName, bio } : null;
}

export async function GET(request: NextRequest) {
  const { id, saved } = await browserSession(request);
  return reply(id === undefined ? guest : await accountPayload(id, saved));
}

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return reply({ error: "Запрос отклонён." }, 403);
  const body = await fields(request);
  if (body?.action === "switch") {
    const session = await browserSession(request);
    if (session.id === undefined) return reply({ error: "Войдите снова, чтобы сменить аккаунт." }, 401);
    const target = session.saved.find(({ profile }) => profile.username === body.username);
    if (!target) return reply({ error: "Сессия этого аккаунта истекла. Войдите в него снова." }, 404);
    const saved = await keepPrevious(session, target.id);
    return sessionReply(request, reply(await accountPayload(target.id, saved)), target.token, saved);
  }
  if (!body || (body.action !== "register" && body.action !== "login")) return reply({ error: "Проверьте данные формы." }, 400);
  const email = value(body, "email").trim().toLowerCase();
  const identifier = value(body, "identifier").trim().toLowerCase() || email;
  const usernameLogin = identifier.replace(/^@/, "");
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const usernamePattern = /^[a-z0-9_.]{3,20}$/;
  const byUsername = body.action === "login" && usernamePattern.test(usernameLogin);
  const validIdentifier = body.action === "register"
    ? email.length <= 254 && emailPattern.test(email)
    : byUsername || (identifier.length <= 254 && emailPattern.test(identifier));
  const password = value(body, "password");
  if (!validIdentifier || password.length < 8 || password.length > 128) {
    return reply({ error: "Проверьте данные входа и длину пароля (от 8 до 128 символов)." }, 400);
  }

  const username = value(body, "username").trim().toLowerCase();
  const profile = profileFields(body);
  if (body.action === "register" && (!profile || !usernamePattern.test(username))) {
    return reply({ error: "Укажите имя, фамилию и логин из 3–20 символов: латиница, цифры, точка или подчёркивание." }, 400);
  }
  if (body.action === "register" && demoUsernames.has(username)) {
    return reply({ error: "Имя пользователя уже используется." }, 409);
  }
  if (!await allowAttempt("auth:total", 300)) {
    return reply({ error: "Слишком много попыток. Повторите через 15 минут." }, 429);
  }

  const session = await browserSession(request);
  const maxAccountsError = "В этом браузере уже сохранено 12 аккаунтов. Выйдите из одного аккаунта, чтобы освободить место.";
  if (body.action === "register" && session.saved.length >= MAX_SAVED_SESSIONS) return reply({ error: maxAccountsError }, 409);

  const db = await database();
  let id: number;
  if (body.action === "register" && profile) {
    if (!await allowAttempt(`auth:${digest(email)}`, 10)) return reply({ error: "Слишком много попыток. Повторите через 15 минут." }, 429);
    const hash = await hashPassword(password);
    const result = await db.execute({ sql: `
      INSERT INTO accounts (email, username, first_name, last_name, bio, password_hash)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id
    `, args: [email, username, profile.firstName, profile.lastName, profile.bio, hash] });
    const inserted = result.rows[0];
    if (!inserted) return reply({ error: "Email или имя пользователя уже используется." }, 409);
    id = Number(inserted.id);
  } else {
    const result = await db.execute({
      sql: byUsername ? "SELECT id, email, password_hash FROM accounts WHERE username = ?"
        : "SELECT id, email, password_hash FROM accounts WHERE email = ?",
      args: [byUsername ? usernameLogin : identifier],
    });
    const account = result.rows[0];
    const attemptKey = account ? String(account.email) : byUsername ? usernameLogin : identifier;
    if (!await allowAttempt(`auth:${digest(attemptKey)}`, 10)) return reply({ error: "Слишком много попыток. Повторите через 15 минут." }, 429);
    const matches = await passwordMatches(password, account?.password_hash as string | undefined);
    if (!account || !matches) return reply({ error: "Неверный логин или пароль." }, 401);
    id = Number(account.id);
  }

  const priorSaved = session.saved.find((entry) => entry.id === id);
  if (session.id !== id && !priorSaved && session.saved.length >= MAX_SAVED_SESSIONS) return reply({ error: maxAccountsError }, 409);
  const saved = await keepPrevious(session, id);
  const token = await startSession(id, session.id === id ? session.token : priorSaved?.token);
  const response = reply(await accountPayload(id, saved), body.action === "register" ? 201 : 200);
  return sessionReply(request, response, token, saved);
}

export async function PATCH(request: NextRequest) {
  if (!originAllowed(request)) return reply({ error: "Запрос отклонён." }, 403);
  const { id, saved } = await browserSession(request);
  if (id === undefined) return reply({ error: "Войдите, чтобы сохранить профиль." }, 401);
  const body = await fields(request);
  const profile = body && profileFields(body);
  if (!profile) return reply({ error: "Проверьте имя, фамилию и описание." }, 400);
  const db = await database();
  await db.execute({
    sql: "UPDATE accounts SET first_name = ?, last_name = ?, bio = ? WHERE id = ?",
    args: [profile.firstName, profile.lastName, profile.bio, id],
  });
  return reply(await accountPayload(id, saved));
}

export async function DELETE(request: NextRequest) {
  if (!originAllowed(request)) return reply({ error: "Запрос отклонён." }, 403);
  const { token, saved } = await browserSession(request);
  const [next, ...remaining] = saved;
  const response = reply(next ? await accountPayload(next.id, remaining) : guest);
  await endSessions(token ? [token] : []);
  return sessionReply(request, response, next?.token ?? "", remaining);
}
