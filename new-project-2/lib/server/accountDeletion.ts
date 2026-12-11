import { enforceCaseOwner } from "@/lib/server/moderationCases";
import { database } from "@/lib/server/accounts";
import { activeRestriction, SocialError, transaction } from "@/lib/server/social";
import { removeStorageObjects } from "@/lib/server/socialStorage";

export async function permanentlyDeleteAccount(actor: number, target: number, username: string, reason?: string) {
  return transaction(async client => {
    const ids = [...new Set([actor,target])].sort((a,b) => a-b);
    for (const id of ids) await client.query("SELECT pg_advisory_xact_lock($1::bigint)",[id]);
    const {rows} = await client.query<{id:number;role:string;username:string}>(
      "SELECT id,role,username FROM public.accounts WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE",[ids]);
    const requester = rows.find(row => row.id === actor);
    const account = rows.find(row => row.id === target);
    if (!requester) throw new SocialError("Войдите снова.",401);
    if (actor !== target && (requester.role !== "moderator" || await activeRestriction(client,actor,["ban"])))
      throw new SocialError("Действие доступно только модератору.",403);
    if (!account) throw new SocialError("Аккаунт уже удалён или недоступен.",404);
    if (account.username !== username) throw new SocialError("Введите точный логин удаляемого аккаунта.");

    const {rows: ownedGroups} = await client.query<{id:number}>(`
      SELECT g.id FROM public.chat_groups g JOIN public.chat_group_members m ON m.group_id=g.id
      WHERE m.account_id=$1 AND m.role='owner' ORDER BY g.id FOR UPDATE OF g
    `,[target]);
    for (const {id: group} of ownedGroups) {
      const {rowCount} = await client.query(`
        UPDATE public.chat_group_members SET role='owner' WHERE group_id=$1 AND account_id=(
          SELECT account_id FROM public.chat_group_members WHERE group_id=$1 AND account_id<>$2
          ORDER BY (role='admin') DESC,account_id LIMIT 1
        )
      `,[group,target]);
      if (!rowCount) await client.query("DELETE FROM public.chat_groups WHERE id=$1",[group]);
    }
    await client.query(`
      DELETE FROM public.chat_notification_rules WHERE (scope='peer' AND target_id=$1)
        OR (scope='group' AND NOT EXISTS(SELECT 1 FROM public.chat_groups g WHERE g.id=target_id))
    `,[target]);
    await client.query(`
      INSERT INTO public.account_media_cleanup(media_id,retry_at)
      SELECT id,CASE WHEN ready THEN now() ELSE now()+interval '15 minutes' END
      FROM public.social_media WHERE owner_id=$1 ON CONFLICT DO NOTHING
    `,[target]);
    if (reason) await enforceCaseOwner(client,actor,"account",target);
    if (reason) await client.query(`
      INSERT INTO public.moderation_log(moderator_id,target_kind,target_id,decision,reason)
      VALUES ($1,'account',$2,'delete',$3)
    `,[actor,target,reason]);
    await client.query("DELETE FROM public.accounts WHERE id=$1",[target]);
  });
}

export async function cleanupDeletedAccountMedia() {
  try {
    const db = database();
    const {rows} = await db.query<{media_id:string}>(`
      WITH batch AS (
        SELECT media_id FROM public.account_media_cleanup WHERE retry_at<=now()
        ORDER BY retry_at LIMIT 100 FOR UPDATE SKIP LOCKED
      )
      UPDATE public.account_media_cleanup q SET retry_at=now()+interval '15 minutes'
      FROM batch WHERE q.media_id=batch.media_id RETURNING q.media_id
    `);
    const ids = rows.map(row => row.media_id);
    if (!ids.length) return;
    const res = await removeStorageObjects(ids);
    if (!res.ok) throw new Error(`Storage delete returned ${res.status}`);
    await db.query("DELETE FROM public.account_media_cleanup WHERE media_id=ANY($1::uuid[])",[ids]);
  } catch (error) {
    console.error("Deleted account media cleanup:",error);
  }
}
