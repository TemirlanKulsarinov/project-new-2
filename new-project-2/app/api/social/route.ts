import { NextRequest, NextResponse } from "next/server";
import { originAllowed } from "@/lib/server/requests";
import { SocialError, socialActor, socialSnapshot, socialStats } from "@/lib/server/social";
import { socialAction } from "@/lib/server/socialActions";

const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

function failure(error: unknown) {
  if (error instanceof SocialError) return reply({error:error.message},error.status);
  console.error("Social API:", error);
  return reply({error:"Не удалось связаться с сервером. Попробуйте ещё раз."},500);
}

export async function GET(request: NextRequest) {
  try {
    const actor = await socialActor(request);
    const days = request.nextUrl.searchParams.get("stats");
    return reply(days ? await socialStats(actor,Number(days)) : await socialSnapshot(actor));
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return reply({error:"Запрос отклонён."},403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply({error:"Нужен JSON."},415);
  try {
    const actor = await socialActor(request);
    const raw = await request.text();
    if (raw.length > 8192) throw new SocialError("Запрос слишком большой.",413);
    let data: unknown;
    try { data = JSON.parse(raw); } catch { throw new SocialError("Проверьте данные запроса."); }
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new SocialError("Проверьте данные запроса.");
    return reply(await socialAction(actor,data as Record<string,unknown>));
  } catch (error) { return failure(error); }
}
