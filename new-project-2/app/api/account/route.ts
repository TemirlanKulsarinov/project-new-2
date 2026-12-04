import { NextRequest, NextResponse } from "next/server";
import {
  accountPayload, allowAttempt, database, digest, endSession, getAccountId,
  hashPassword, passwordMatches, SESSION_COOKIE, SESSION_SECONDS, startSession,
} from "@/lib/server/accounts";


const demoUsernames = new Set([
  "temirlan", "dinmukhammad", "aituar", "aliya.nur", "ruslan_lens",
  "aruzhan.ds", "daniyar.beats", "madina.ux", "yerlan.startup", "amina.travel",
]);

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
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
  const id = await getAccountId(request.cookies.get(SESSION_COOKIE)?.value);
  return reply(id === undefined ? { user: null, profiles: [] } : await accountPayload(id));
}

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return reply({ error: "Запрос отклонён." }, 403);
  const body = await fields(request);
  if (!body || (body.action !== "register" && body.action !== "login")) return reply({ error: "Проверьте данные формы." }, 400);
  const email = value(body, "email").trim().toLowerCase();
  const password = value(body, "password");
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 128) {
    return reply({ error: "Укажите корректный email и пароль длиной от 8 до 128 символов." }, 400);
  }

  const username = value(body, "username").trim().toLowerCase();
  const profile = profileFields(body);
  if (body.action === "register" && (!profile || !/^[a-z0-9_.]{3,20}$/.test(username))) {
    return reply({ error: "Укажите имя, фамилию и логин из 3–20 символов: латиница, цифры, точка или подчёркивание." }, 400);
  }
  if (body.action === "register" && demoUsernames.has(username)) {
    return reply({ error: "Имя пользователя уже используется." }, 409);
  }
  if (!await allowAttempt(`auth:${digest(email)}`, 10) || !await allowAttempt("auth:total", 300)) {
    return reply({ error: "Слишком много попыток. Повторите через 15 минут." }, 429);
  }

  const db = await database();
  let id: number;
  if (body.action === "register" && profile) {
    const hash = await hashPassword(password);
    const result = await db.execute({ sql: `
      INSERT INTO accounts (email, username, first_name, last_name, bio, password_hash)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id
    `, args: [email, username, profile.firstName, profile.lastName, profile.bio, hash] });
    const inserted = result.rows[0];
    if (!inserted) return reply({ error: "Email или имя пользователя уже используется." }, 409);
    id = Number(inserted.id);
  } else {
    const result = await db.execute({ sql: "SELECT id, password_hash FROM accounts WHERE email = ?", args: [email] });
    const account = result.rows[0];
    const matches = await passwordMatches(password, account?.password_hash as string | undefined);
    if (!account || !matches) return reply({ error: "Неверный email или пароль." }, 401);
    id = Number(account.id);
  }

  const token = await startSession(id, request.cookies.get(SESSION_COOKIE)?.value);
  const response = reply(await accountPayload(id), body.action === "register" ? 201 : 200);
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true, secure: request.nextUrl.protocol === "https:", sameSite: "lax", path: "/", maxAge: SESSION_SECONDS,
  });
  return response;
}

export async function PATCH(request: NextRequest) {
  if (!originAllowed(request)) return reply({ error: "Запрос отклонён." }, 403);
  const id = await getAccountId(request.cookies.get(SESSION_COOKIE)?.value);
  if (id === undefined) return reply({ error: "Войдите, чтобы сохранить профиль." }, 401);
  const body = await fields(request);
  const profile = body && profileFields(body);
  if (!profile) return reply({ error: "Проверьте имя, фамилию и описание." }, 400);
  const db = await database();
  await db.execute({
    sql: "UPDATE accounts SET first_name = ?, last_name = ?, bio = ? WHERE id = ?",
    args: [profile.firstName, profile.lastName, profile.bio, id],
  });
  return reply(await accountPayload(id));
}

export async function DELETE(request: NextRequest) {
  if (!originAllowed(request)) return reply({ error: "Запрос отклонён." }, 403);
  await endSession(request.cookies.get(SESSION_COOKIE)?.value);
  const response = reply({ user: null, profiles: [] });
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
