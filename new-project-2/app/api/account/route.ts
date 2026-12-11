import { after, NextRequest, NextResponse } from "next/server";
import { cleanupDeletedAccountMedia, permanentlyDeleteAccount } from "@/lib/server/accountDeletion";
import { SocialError } from "@/lib/server/social";
import { originAllowed } from "@/lib/server/requests";
import { browserSession, keepPrevious, sessionReply } from "@/lib/server/accountSession";
import { googleConfig, googleCookie, googleRegistration, setGoogleCookie } from "@/lib/server/googleAccounts";
import {
  accountPayload, allowAttempt, database, digest, endSessions,
  hashPassword, MAX_SAVED_SESSIONS, profileIdOffset, passwordMatches, startSession,
} from "@/lib/server/accounts";


function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

const guest = { user: null, profiles: [], savedAccounts: [] };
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
  if (id !== undefined) after(cleanupDeletedAccountMedia);
  return reply(id === undefined ? guest : await accountPayload(id, saved));
}

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return reply({ error: "Запрос отклонён." }, 403);
  const body = await fields(request);
  if (body?.action === "deleteSelf" || body?.action === "deleteOther") {
    const self = body.action === "deleteSelf";
    const session = await browserSession(request);
    if (session.id === undefined) return reply({error:"Войдите снова."},401);
    const username = value(body,"username").trim().toLowerCase().replace(/^@/,"");
    const reason = self ? undefined : value(body,"reason").trim();
    const target = self ? session.id : typeof body.userId === "number" ? body.userId-profileIdOffset : 0;
    if (!username || !Number.isInteger(target) || target<1 || target>2147483647 ||
        (!self && (target===session.id || !reason || reason.length>300)))
      return reply({error:"Проверьте логин и причину удаления."},400);
    try {
      if (self) {
        const password = value(body,"password");
        if (password.length<8 || password.length>128) return reply({error:"Введите пароль аккаунта."},400);
        if (!await allowAttempt(`delete-account:${session.id}`,5)) return reply({error:"Слишком много попыток. Повторите через 15 минут."},429);
        const {rows:[account]} = await database().query<{password_hash:string}>("SELECT password_hash FROM public.accounts WHERE id=$1",[session.id]);
        if (!await passwordMatches(password,account?.password_hash)) return reply({error:"Неверный пароль."},401);
      }
      await permanentlyDeleteAccount(session.id,target,username,reason);
      after(cleanupDeletedAccountMedia);
      if (!self) return reply({ok:true});
      const [next,...remaining] = session.saved;
      return sessionReply(request,reply({ok:true,switched:Boolean(next)}),next?.token ?? "",remaining);
    } catch (error) {
      if (error instanceof SocialError) return reply({error:error.message},error.status);
      console.error("Delete account:",error);
      return reply({error:"Не удалось удалить аккаунт. Попробуйте ещё раз."},500);
    }
  }
  if (body?.action === "switch") {
    const session = await browserSession(request);
    if (session.id === undefined) return reply({ error: "Войдите снова, чтобы сменить аккаунт." }, 401);
    const target = session.saved.find(({ profile }) => profile.username === body.username);
    if (!target) return reply({ error: "Сессия этого аккаунта истекла. Войдите в него снова." }, 404);
    const saved = await keepPrevious(session, target.id);
    return sessionReply(request, reply(await accountPayload(target.id, saved)), target.token, saved);
  }
  if (!body || (body.action !== "register" && body.action !== "login")) return reply({ error: "Проверьте данные формы." }, 400);
  const registering = body.action === "register";
  const google = registering ? googleConfig() : null;
  const registration = google
    ? await googleRegistration(request.cookies.get(googleCookie(google, "registration"))?.value)
    : null;
  if (registering && !registration) {
    return reply({ error: "Подтвердите почту через Google, чтобы создать аккаунт." }, 403);
  }
  const email = value(body, "email").trim().toLowerCase();
  const identifier = value(body, "identifier").trim().toLowerCase() || email;
  const usernameLogin = identifier.replace(/^@/, "");
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const usernamePattern = /^[a-z0-9_.]{3,20}$/;
  const byUsername = !registering && usernamePattern.test(usernameLogin);
  const validIdentifier = registering || byUsername || (identifier.length <= 254 && emailPattern.test(identifier));
  const password = value(body, "password");
  if (!validIdentifier || password.length < 8 || password.length > 128) {
    return reply({ error: "Проверьте данные входа и длину пароля (от 8 до 128 символов)." }, 400);
  }

  const username = value(body, "username").trim().toLowerCase();
  const profile = profileFields(body);
  if (registering && (!profile || !usernamePattern.test(username))) {
    return reply({ error: "Укажите имя, фамилию и логин из 3–20 символов: латиница, цифры, точка или подчёркивание." }, 400);
  }
  if (!await allowAttempt("auth:total", 300)) {
    return reply({ error: "Слишком много попыток. Повторите через 15 минут." }, 429);
  }

  const session = await browserSession(request);
  const maxAccountsError = "В этом браузере уже сохранено 12 аккаунтов. Выйдите из одного аккаунта, чтобы освободить место.";
  if (registering && session.saved.length >= MAX_SAVED_SESSIONS) return reply({ error: maxAccountsError }, 409);

  const db = database();
  let id: number;
  let verifiedPasswordHash: string | undefined;
  if (registration && profile) {
    if (!await allowAttempt(`auth:${digest(registration.email)}`, 10)) return reply({ error: "Слишком много попыток. Повторите через 15 минут." }, 429);
    const hash = await hashPassword(password);
    const result = await db.query(`
      WITH proof AS (
        SELECT email, google_sub FROM public.google_registrations
        WHERE token_hash = $1 AND expires_at > now()
        FOR UPDATE
      ), created AS (
        INSERT INTO public.accounts (email, google_sub, username, first_name, last_name, bio, password_hash)
        SELECT email, google_sub, $2, $3, $4, $5, $6 FROM proof
        ON CONFLICT DO NOTHING RETURNING id
      ), consumed AS (
        DELETE FROM public.google_registrations WHERE token_hash = $1 AND EXISTS (SELECT 1 FROM created)
      )
      SELECT id FROM created
    `, [registration.tokenHash, username, profile.firstName, profile.lastName, profile.bio, hash]);
    const inserted = result.rows[0];
    if (!inserted) return reply({ error: "Email или имя пользователя уже используется." }, 409);
    id = Number(inserted.id);
  } else {
    const result = await db.query(
      byUsername ? "SELECT id, email, password_hash FROM public.accounts WHERE username = $1"
        : "SELECT id, email, password_hash FROM public.accounts WHERE email = $1",
      [byUsername ? usernameLogin : identifier],
    );
    const account = result.rows[0];
    const attemptKey = account ? String(account.email) : byUsername ? usernameLogin : identifier;
    if (!await allowAttempt(`auth:${digest(attemptKey)}`, 10)) return reply({ error: "Слишком много попыток. Повторите через 15 минут." }, 429);
    const matches = await passwordMatches(password, account?.password_hash as string | undefined);
    if (!account || !matches) return reply({ error: "Неверный логин или пароль." }, 401);
    id = Number(account.id);
    verifiedPasswordHash = String(account.password_hash);
  }

  const priorSaved = session.saved.find((entry) => entry.id === id);
  if (session.id !== id && !priorSaved && session.saved.length >= MAX_SAVED_SESSIONS) return reply({ error: maxAccountsError }, 409);
  const saved = await keepPrevious(session, id);
  const token = await startSession(id, session.id === id ? session.token : priorSaved?.token,verifiedPasswordHash);
  if (!token) return reply({ error:"Сессия изменилась. Войдите снова." },401);
  const response = reply(await accountPayload(id, saved), registering ? 201 : 200);
  if (google) setGoogleCookie(response, google, "registration", "");
  return sessionReply(request, response, token, saved, google?.secure);
}

export async function PATCH(request: NextRequest) {
  if (!originAllowed(request)) return reply({ error: "Запрос отклонён." }, 403);
  const { id, saved } = await browserSession(request);
  if (id === undefined) return reply({ error: "Войдите, чтобы сохранить профиль." }, 401);
  const body = await fields(request);
  const profile = body && profileFields(body);
  if (!profile) return reply({ error: "Проверьте имя, фамилию и описание." }, 400);
  const db = database();
  await db.query(
    "UPDATE public.accounts SET first_name = $1, last_name = $2, bio = $3 WHERE id = $4",
    [profile.firstName, profile.lastName, profile.bio, id],
  );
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
