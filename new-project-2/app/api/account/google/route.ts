import { NextRequest, NextResponse } from "next/server";
import { getAccountId, digest, SESSION_COOKIE } from "@/lib/server/accounts";
import { googleConfig, googleRedirect, safeNext, startGoogle } from "@/lib/server/googleAccounts";
import { originAllowed } from "@/lib/server/requests";

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return new NextResponse(null, { status: 403 });
  const config = googleConfig();
  if (!config) return new NextResponse("Вход через Google пока не настроен.", { status: 503 });
  if (request.headers.get("origin") !== config.origin) return new NextResponse(null, { status: 403 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") {
    return new NextResponse(null, { status: 415 });
  }
  const body = await request.text();
  if (body.length > 4096) return new NextResponse(null, { status: 413 });
  const form = new URLSearchParams(body);
  const mode = form.get("mode");
  const next = form.get("next");
  if (mode !== "login" && mode !== "register" && mode !== "link" && mode !== "recover") {
    return new NextResponse(null, { status: 400 });
  }
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (mode === "link" && (!token || await getAccountId(token) === undefined)) {
    return googleRedirect(config, "/login", undefined, "/settings");
  }
  return startGoogle(config, mode, safeNext(next), mode === "link" && token ? digest(token) : undefined);
}
