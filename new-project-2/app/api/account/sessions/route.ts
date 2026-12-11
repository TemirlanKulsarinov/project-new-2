import { NextRequest, NextResponse } from "next/server";
import { getAccountId, database, digest, SESSION_COOKIE, SESSION_SECONDS } from "@/lib/server/accounts";
import { originAllowed } from "@/lib/server/requests";

const reply = (body:unknown,status=200) => NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});

async function viewer(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const id = await getAccountId(token);
  return id !== undefined && token ? {id,hash:digest(token)} : null;
}

export async function GET(request: NextRequest) {
  const user = await viewer(request);
  if (!user) return reply({error:"Войдите в аккаунт."},401);
  const {rows} = await database().query(`
    SELECT token_hash AS id, expires_at AS "expiresAt", token_hash=$2 AS current
    FROM public.sessions WHERE account_id=$1 AND expires_at>$3
    ORDER BY (token_hash=$2) DESC,expires_at DESC
  `,[user.id,user.hash,Date.now()]);
  return reply(rows.map(row=>({...row,createdAt:Number(row.expiresAt)-SESSION_SECONDS*1000})));
}

export async function DELETE(request: NextRequest) {
  if (!originAllowed(request)) return reply({error:"Запрос отклонён."},403);
  const user = await viewer(request);
  if (!user) return reply({error:"Войдите в аккаунт."},401);
  const target = request.nextUrl.searchParams.get("id");
  if (target !== "others" && (!target || !/^[a-f0-9]{64}$/.test(target) || target===user.hash)) {
    return reply({error:"Выберите другой сеанс."},400);
  }
  await database().query(`
    DELETE FROM public.sessions WHERE account_id=$1 AND token_hash<>$2 AND ($3='others' OR token_hash=$3)
  `,[user.id,user.hash,target]);
  return reply({ok:true});
}
