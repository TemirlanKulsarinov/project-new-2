import { NextRequest, NextResponse } from "next/server";
import { database, digest, hashPassword } from "@/lib/server/accounts";
import { googleConfig, googleCookie, setGoogleCookie } from "@/lib/server/googleAccounts";
import { originAllowed } from "@/lib/server/requests";
import { transaction } from "@/lib/server/social";

const reply = (body:unknown,status=200) => NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return reply({error:"Запрос отклонён."},403);
  const config = googleConfig();
  const token = config && request.cookies.get(googleCookie(config,"recovery"))?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token) || !config) return reply({error:"Снова подтвердите почту."},403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply({error:"Нужен JSON."},415);
  const raw = await request.text();
  if (raw.length > 1024) return reply({error:"Некорректный запрос."},400);
  let password: unknown;
  try { password = JSON.parse(raw)?.password; } catch {}
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    return reply({error:"Введите пароль длиной от 8 до 128 символов."},400);
  }
  const proof = digest(token);
  try {
    const {rowCount} = await database().query("SELECT 1 FROM public.account_recovery WHERE token_hash=$1 AND expires_at>now()",[proof]);
    if (!rowCount) return reply({error:"Снова подтвердите почту."},403);
    const hash = await hashPassword(password);
    const reset = await transaction(async(client)=>{
      const {rows:[account]} = await client.query<{id:number}>(`
        SELECT a.id FROM public.accounts a JOIN public.account_recovery p ON p.account_id=a.id
        WHERE p.token_hash=$1 AND p.expires_at>now() FOR UPDATE OF a
      `,[proof]);
      if (!account) return false;
      const used = await client.query("DELETE FROM public.account_recovery WHERE token_hash=$1 AND expires_at>now()",[proof]);
      if (!used.rowCount) return false;
      await client.query("DELETE FROM public.account_recovery WHERE account_id=$1",[account.id]);
      await client.query("UPDATE public.accounts SET password_hash=$1 WHERE id=$2",[hash,account.id]);
      await client.query("DELETE FROM public.sessions WHERE account_id=$1",[account.id]);
      return true;
    });
    const response = reset ? reply({ok:true}) : reply({error:"Снова подтвердите почту."},403);
    setGoogleCookie(response,config,"recovery","");
    return response;
  } catch {
    return reply({error:"Не удалось сохранить пароль. Попробуйте ещё раз."},500);
  }
}
