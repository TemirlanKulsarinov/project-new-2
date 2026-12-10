import { NextRequest, NextResponse } from "next/server";
import { database } from "@/lib/server/accounts";
import { originAllowed } from "@/lib/server/requests";
import { SocialError, socialActor, transaction } from "@/lib/server/social";

const reply = (data: unknown, status=200) => NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
const validId = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2147483647;

function failure(error: unknown) {
  if (error instanceof SocialError) return reply({error:error.message}, error.status);
  if (typeof error === "object" && error && "code" in error && error.code === "23505") return reply({error:"Папка с таким названием уже есть."},409);
  console.error("Saved folders:",error);
  return reply({error:"Не удалось обновить папки."},500);
}

export async function GET(request: NextRequest) {
  try {
    const { id } = await socialActor(request);
    const { rows } = await database().query(`SELECT f.id,f.title,ARRAY(SELECT i.post_id FROM public.saved_folder_items i
      WHERE i.account_id=f.account_id AND i.folder_id=f.id) AS "postIds"
      FROM public.saved_folders f WHERE f.account_id=$1 ORDER BY f.id`,[id]);
    return reply(rows);
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return reply({error:"Запрос отклонён."},403);
  try {
    const { id } = await socialActor(request);
    const raw = await request.text();
    if (raw.length > 1024) throw new SocialError("Запрос слишком большой.",413);
    const body = JSON.parse(raw);
    await transaction(async client => {
      await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [id]);
      const title = typeof body?.title === "string" ? body.title.trim() : "";
      if (body?.action === "create") {
        if (!title || title.length>50) throw new SocialError("Введите название до 50 символов.");
        const result = await client.query(`INSERT INTO public.saved_folders(account_id,title)
          SELECT $1,$2 WHERE (SELECT count(*) FROM public.saved_folders WHERE account_id=$1)<50`,[id,title]);
        if (!result.rowCount) throw new SocialError("Можно создать до 50 папок.");
      } else if (body?.action === "move" && validId(body.post) && (body.folder === null || validId(body.folder))) {
        if (body.folder === null) {
          await client.query("DELETE FROM public.saved_folder_items WHERE account_id=$1 AND post_id=$2",[id,body.post]);
        } else {
          const result = await client.query(`INSERT INTO public.saved_folder_items(account_id,post_id,folder_id)
            SELECT $1,$2,$3 FROM public.saved_folders f WHERE f.account_id=$1 AND f.id=$3
              AND EXISTS(SELECT 1 FROM public.post_interactions WHERE account_id=$1 AND post_id=$2 AND kind='bookmark')
            ON CONFLICT(account_id,post_id) DO UPDATE SET folder_id=EXCLUDED.folder_id`,[id,body.post,body.folder]);
          if (!result.rowCount) throw new SocialError("Папка или закладка недоступна.",404);
        }
      } else if (body?.action === "remove" && validId(body.folder)) {
        await client.query("DELETE FROM public.saved_folders WHERE account_id=$1 AND id=$2",[id,body.folder]);
      } else throw new SocialError("Проверьте данные.");
    });
    return reply({ok:true});
  } catch (error) { return failure(error instanceof SyntaxError ? new SocialError("Проверьте данные.") : error); }
}
