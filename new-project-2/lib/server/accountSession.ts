import type { NextRequest, NextResponse } from "next/server";
import {
  getAccountId, SAVED_SESSIONS_COOKIE, savedSessions, SESSION_COOKIE, SESSION_SECONDS,
} from "@/lib/server/accounts";

type SavedSessions = Awaited<ReturnType<typeof savedSessions>>;

export async function browserSession(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const id = await getAccountId(token);
  const backups = request.cookies.get(SAVED_SESSIONS_COOKIE)?.value;
  const saved = id === undefined ? [] : await savedSessions(backups, id);
  return { id, token, saved };
}

export function sessionReply(request: NextRequest, response: NextResponse, token: string, saved: SavedSessions, secure = request.nextUrl.protocol === "https:") {
  const options = { httpOnly: true, secure, sameSite: "lax" as const, path: "/" };
  response.cookies.set(SESSION_COOKIE, token, { ...options, maxAge: token ? SESSION_SECONDS : 0 });
  const backups = saved.map((entry) => entry.token).join(".");
  response.cookies.set(SAVED_SESSIONS_COOKIE, backups, { ...options, maxAge: backups ? SESSION_SECONDS : 0 });
  return response;
}

export async function keepPrevious(session: Awaited<ReturnType<typeof browserSession>>, nextId: number) {
  const { id, token, saved } = session;
  const remaining = saved.filter((entry) => entry.id !== nextId);
  if (id === undefined || id === nextId || !token) return remaining;
  // Сохраняем прежнюю сессию с её исходным сроком действия.
  return savedSessions([token, ...remaining.map((entry) => entry.token)].join("."), nextId);
}
