import { connection, NextRequest, NextResponse } from "next/server";
import { database, profileIdOffset } from "@/lib/server/accounts";
import { SocialError, socialActor } from "@/lib/server/social";
import { messageKinds, type MessageSearchHit } from "@/lib/messageSearch";

const pageSize = 25;
const reply = (body: unknown, status=200) => NextResponse.json(body, {status,headers:{"Cache-Control":"private, no-store"}});
const readDate = (value: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new SocialError("Проверьте даты поиска.");
  return date;
};

export async function GET(request: NextRequest) {
  await connection();
  try {
    const {id: account} = await socialActor(request);
    const params = request.nextUrl.searchParams;
    const word = (params.get("q") ?? "").trim();
    const kind = params.get("kind") ?? "all";
    const chat = params.get("chat") ?? "";
    const parsed = /^(peer|group):([1-9]\d{0,9})$/.exec(chat);
    const target = parsed ? Number(parsed[2]) - (parsed[1] === "peer" ? profileIdOffset : 0) : null;
    const page = Number(params.get("page") ?? 0);
    const from = readDate(params.get("from"));
    const before = readDate(params.get("before"));
    if (word.length > 100 || !messageKinds.some(([value]) => value === kind) || !Number.isInteger(page) || page < 0 || page > 10000 ||
        (chat && (!parsed || !target || target < 1 || target > 2147483647)) || (from && before && from >= before))
      throw new SocialError("Проверьте параметры поиска.");
    if (!word && !chat && !from && !before && kind === "all") return reply({hits:[],hasMore:false});

    const pattern = word ? `%${word.replace(/[\\%_]/g, "\\$&")}%` : null;
    const {rows} = await database().query<MessageSearchHit>(`
      WITH personal AS (
        SELECT m.*, CASE WHEN m.sender_id=$1 THEN m.recipient_id ELSE m.sender_id END AS peer
        FROM public.messages m WHERE $1 IN (m.sender_id,m.recipient_id)
          AND ($5::timestamptz IS NULL OR m.created_at >= $5)
          AND ($6::timestamptz IS NULL OR m.created_at < $6)
          AND ($3::text IS NULL OR $3='peer' AND
            ((m.sender_id=$1 AND m.recipient_id=$4) OR (m.recipient_id=$1 AND m.sender_id=$4)))
      ), hits AS (
        SELECT m.id,'peer'::text AS scope,p.id + ${profileIdOffset} AS "chatId",
          concat_ws(' ',p.first_name,p.last_name) AS chat,'/messages/' || p.username AS route,
          a.username AS sender,m.text,m.created_at AS "createdAt",attachments.files
        FROM personal m JOIN public.accounts p ON p.id=m.peer JOIN public.accounts a ON a.id=m.sender_id
        CROSS JOIN LATERAL (
          SELECT coalesce(jsonb_agg(jsonb_build_object('name',f.name,'mimeType',f.mime_type) ORDER BY f.id)
            FILTER (WHERE $7='all' OR $7=f.kind), '[]'::jsonb) AS files,
            count(*) AS total,
            coalesce(bool_or($7='all' OR $7=f.kind),false) AS type_match,
            coalesce(bool_or(($7='all' OR $7=f.kind) AND f.name ILIKE $2),false) AS name_match
          FROM (
            SELECT f.id,f.name,f.mime_type, CASE WHEN split_part(f.mime_type,'/',1) IN ('image','video','audio')
              THEN split_part(f.mime_type,'/',1) ELSE 'file' END AS kind
            FROM (
              SELECT id,name,mime_type FROM public.social_media WHERE message_id=m.id AND ready
              UNION
              SELECT media.id,media.name,media.mime_type FROM public.forwarded_media x
              JOIN public.social_media media ON media.id=x.media_id WHERE x.message_id=m.id AND media.ready
            ) f
          ) f
        ) attachments
        WHERE ($7='all' OR $7='text' AND attachments.total=0 OR attachments.type_match)
          AND ($2::text IS NULL OR m.text ILIKE $2 OR attachments.name_match)
        UNION ALL
        SELECT m.id,'group',g.id,g.title,'/messages/group/' || g.id,a.username,m.text,m.created_at,'[]'::jsonb
        FROM public.chat_group_members member JOIN public.chat_groups g ON g.id=member.group_id
        JOIN public.chat_group_messages m ON m.group_id=g.id JOIN public.accounts a ON a.id=m.sender_id
        WHERE member.account_id=$1 AND $7 IN ('all','text')
          AND ($3 IS NULL OR $3='group' AND g.id=$4)
          AND ($5 IS NULL OR m.created_at >= $5) AND ($6 IS NULL OR m.created_at < $6)
          AND ($2 IS NULL OR m.text ILIKE $2)
      )
      SELECT * FROM hits ORDER BY "createdAt" DESC,scope,id DESC LIMIT $8 OFFSET $9
    `,[account,pattern,parsed?.[1] ?? null,target,from,before,kind,pageSize+1,page*pageSize]);
    return reply({hits:rows.slice(0,pageSize),hasMore:rows.length > pageSize && page < 10000});
  } catch (error) {
    if (error instanceof SocialError) return reply({error:error.message},error.status);
    console.error("Message search:",error);
    return reply({error:"Поиск сообщений временно недоступен."},500);
  }
}
