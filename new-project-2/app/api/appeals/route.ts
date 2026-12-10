import { NextRequest, NextResponse } from "next/server";
import { database } from "@/lib/server/accounts";
import { originAllowed } from "@/lib/server/requests";
import { SocialError, socialActor, transaction } from "@/lib/server/social";

const reply = (body: unknown,status=200) => NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});

function failure(error: unknown) {
  if (error instanceof SocialError) return reply({error:error.message},error.status);
  console.error("Appeals:",error);
  return reply({error:"Не удалось выполнить запрос."},500);
}

export async function GET(request: NextRequest) {
  try {
    const actor = await socialActor(request,true);
    const reviewing = actor.moderator && request.nextUrl.searchParams.has("review");
    const {rows} = await database().query(`
      SELECT r.id,u.username,r.kind,r.reason,r.created_at AS "createdAt",r.ends_at AS "endsAt",r.lifted_at AS "liftedAt",
        a.message,a.decision,a.response
      FROM public.account_restrictions r JOIN public.accounts u ON u.id=r.account_id
      LEFT JOIN public.restriction_appeals a ON a.restriction_id=r.id
      WHERE (NOT $2 AND r.account_id=$1) OR ($2 AND a.restriction_id IS NOT NULL)
      ORDER BY (a.message IS NOT NULL AND a.decision IS NULL) DESC,r.id DESC
    `,[actor.id,reviewing]);
    return reply(rows);
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return reply({error:"Запрос отклонён."},403);
  try {
    const actor = await socialActor(request,true);
    const body = await request.json().catch(()=>null);
    if (!body || !Number.isInteger(body.id) || body.id < 1 || body.id > 2_147_483_647) throw new SocialError("Укажите ограничение.");
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const reviewing = body.decision === "accepted" || body.decision === "rejected";
    if (!message || message.length > (reviewing ? 500 : 1000)) throw new SocialError("Проверьте длину текста.");
    if (!reviewing) {
      const result = await database().query(`
        INSERT INTO public.restriction_appeals (restriction_id,message)
        SELECT id,$3 FROM public.account_restrictions WHERE id=$1 AND account_id=$2
        ON CONFLICT (restriction_id) DO NOTHING RETURNING restriction_id
      `,[body.id,actor.id,message]);
      if (!result.rowCount) throw new SocialError("Апелляция уже подана или ограничение недоступно.",409);
      return reply({ok:true},201);
    }
    if (!actor.moderator) throw new SocialError("Только для модераторов.",403);
    await transaction(async (client)=>{
      const {rows:[target]} = await client.query<{account_id:number}>(`
        SELECT account_id FROM public.account_restrictions WHERE id=$1 AND account_id<>$2 FOR UPDATE
      `,[body.id,actor.id]);
      if (!target) throw new SocialError("Апелляция недоступна.",404);
      const updated = await client.query(`
        UPDATE public.restriction_appeals SET decision=$2,response=$3,reviewer_id=$4,resolved_at=now()
        WHERE restriction_id=$1 AND decision IS NULL
      `,[body.id,body.decision,message,actor.id]);
      if (!updated.rowCount) throw new SocialError("Апелляция уже рассмотрена.",409);
      if (body.decision === "accepted") await client.query("UPDATE public.account_restrictions SET lifted_at=now() WHERE id=$1",[body.id]);
      const label = body.decision === "accepted" ? "Апелляция принята" : "Апелляция отклонена";
      await client.query("INSERT INTO public.notifications(account_id,kind,detail) VALUES ($1,'moderation',$2)",[target.account_id,`${label}. ${message}`]);
    });
    return reply({ok:true});
  } catch (error) { return failure(error); }
}
