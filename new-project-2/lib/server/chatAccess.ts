import type { PoolClient } from "pg";
import { SocialError } from "@/lib/server/social";

export async function lockChat(client: PoolClient, a: number, b: number) {
  await client.query("SELECT pg_advisory_xact_lock($1, $2)", [Math.min(a,b),Math.max(a,b)]);
}

export async function chatAccess(client: Pick<PoolClient,"query">, actor: number, peer: number) {
  const {rows:[access]} = await client.query<{blocked:boolean;allowed:boolean;incoming:string|null;outgoing:string|null}>(`
    SELECT EXISTS(SELECT 1 FROM public.relationships WHERE kind='block'
        AND ((source_id=$1 AND target_id=$2) OR (source_id=$2 AND target_id=$1))) AS blocked,
      EXISTS(SELECT 1 FROM public.relationships WHERE kind='follow' AND source_id=$2 AND target_id=$1)
      OR EXISTS(SELECT 1 FROM public.messages
        WHERE (recipient_id=$1 AND sender_id=$2) OR (recipient_id=$2 AND sender_id=$1))
      OR EXISTS(SELECT 1 FROM public.chat_requests WHERE status='accepted'
        AND ((sender_id=$1 AND recipient_id=$2) OR (sender_id=$2 AND recipient_id=$1))) AS allowed,
      (SELECT status FROM public.chat_requests WHERE sender_id=$2 AND recipient_id=$1) AS incoming,
      (SELECT status FROM public.chat_requests WHERE sender_id=$1 AND recipient_id=$2) AS outgoing
  `,[actor,peer]);
  return access;
}

export async function requireChatAccess(client: PoolClient, actor: number, peer: number) {
  const access = await chatAccess(client,actor,peer);
  if (access.blocked) throw new SocialError("Переписка заблокирована.",403);
  if (!access.allowed) throw new SocialError("Сначала нужно принять запрос на переписку.",403);
}

export async function checkMessageRate(client: PoolClient, actor: number) {
  const {rows:[{total}]} = await client.query<{total:number}>(`
    SELECT ((SELECT count(*) FROM public.messages WHERE sender_id=$1 AND created_at>now()-interval '1 minute')
      +(SELECT count(*) FROM public.chat_group_messages WHERE sender_id=$1 AND created_at>now()-interval '1 minute'))::int AS total
  `,[actor]);
  if (total >= 30) throw new SocialError("Слишком много сообщений. Подождите минуту.",429);
}
