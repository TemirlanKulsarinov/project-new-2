import { NextRequest, NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { database, profileIdOffset as offset } from "@/lib/server/accounts";
import { activeRestriction, SocialError, socialActor, transaction } from "@/lib/server/social";
import { chatAccess, checkMessageRate, lockChat, requireChatAccess } from "@/lib/server/chatAccess";
import { originAllowed } from "@/lib/server/requests";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
function failure(error: unknown) {
  if (error instanceof SocialError) return reply({ error: error.message }, error.status);
  console.error("Messenger:", error);
  return reply({ error: "Не удалось выполнить запрос." }, 500);
}
function check(condition: unknown, message = "Проверьте данные запроса.", status = 400): asserts condition {
  if (!condition) throw new SocialError(message, status);
}
function id(value: unknown, base = 0) {
  check(typeof value === "number" && Number.isSafeInteger(value) && value > base && value <= 2147483647);
  return value - base;
}
function text(value: unknown, max: number) {
  check(typeof value === "string" && value.trim().length > 0 && value.length <= max);
  return value.trim();
}
function description(value: unknown) {
  check(typeof value === "string" && value.length <= 40000 && value.startsWith("v=0") && value.includes("\nm="));
  return value;
}
async function peerAllowed(client: PoolClient, actor: number, peer: number) {
  const { rows } = await client.query(`SELECT 1 FROM public.accounts WHERE id=$2 AND $1<>$2 AND NOT EXISTS(
    SELECT 1 FROM public.relationships WHERE kind='block' AND ((source_id=$1 AND target_id=$2) OR (source_id=$2 AND target_id=$1)))`, [actor,peer]);
  check(rows.length, "Переписка недоступна.", 403);
}
async function groupRole(client: PoolClient, account: number, group: number) {
  const { rows } = await client.query<{role: string}>(
    "SELECT role FROM public.chat_group_members WHERE account_id=$1 AND group_id=$2", [account,group]);
  check(rows[0], "Группа недоступна.", 404);
  return rows[0].role;
}

export async function GET(request: NextRequest) {
  try {
    const { id: actor } = await socialActor(request);
    const db = database();
    const params = request.nextUrl.searchParams;
    if (params.has("ice")) {
      const urls = process.env.CHAT_TURN_URL;
      const username = process.env.CHAT_TURN_USERNAME;
      const credential = process.env.CHAT_TURN_CREDENTIAL;
      return reply([
        { urls: "stun:stun.l.google.com:19302" },
        ...(urls && username && credential ? [{ urls, username, credential }] : []),
      ]);
    }
    const scope = params.get("notification");
    if (scope !== null) {
      check(scope === "group" || scope === "peer");
      const target = id(Number(params.get("target")), scope === "peer" ? offset : 0);
      const { rows:[rule] } = await db.query(`SELECT mode,until_at AS "untilAt" FROM public.chat_notification_rules
        WHERE account_id=$1 AND scope=$2 AND target_id=$3 AND (until_at IS NULL OR until_at>now())`,[actor,scope,target]);
      return reply(rule ?? null);
    }
    if (params.has("requests")) {
      const {rows} = await db.query(`SELECT a.username
        FROM public.chat_requests q JOIN public.accounts a ON a.id=q.sender_id
        WHERE q.recipient_id=$1 AND q.status='pending' AND NOT EXISTS(
          SELECT 1 FROM public.relationships b WHERE b.kind='block'
          AND ((b.source_id=$1 AND b.target_id=q.sender_id) OR (b.source_id=q.sender_id AND b.target_id=$1)))
        ORDER BY q.created_at DESC LIMIT 50`,[actor]);
      return reply(rows);
    }
    const group = params.get("group");
    if (group) {
      const groupId = id(Number(group));
      const anchor = params.has("anchor") ? id(Number(params.get("anchor"))) : null;
      return reply(await transaction(async (client) => {
        const role = await groupRole(client,actor,groupId);
        const { rows: [details] } = await client.query("SELECT title FROM public.chat_groups WHERE id=$1", [groupId]);
        const { rows: members } = await client.query(`SELECT a.id + ${offset} AS id,a.username,m.role
          FROM public.chat_group_members m JOIN public.accounts a ON a.id=m.account_id WHERE m.group_id=$1 ORDER BY a.username`, [groupId]);
        const { rows: messages } = await client.query(`
          WITH message_window AS (
            (SELECT * FROM public.chat_group_messages WHERE group_id=$1 AND ($2::int IS NULL OR id<=$2)
              ORDER BY id DESC LIMIT 150)
            UNION ALL
            (SELECT * FROM public.chat_group_messages WHERE group_id=$1 AND id>$2 ORDER BY id LIMIT 50)
          )
          SELECT id,sender_id + ${offset} AS "senderId",text,reply_id AS "replyId",created_at AS "createdAt"
          FROM message_window ORDER BY id
        `, [groupId,anchor]);
        return { title: details.title, role, members, messages };
      }));
    }
    const peer = params.get("peer");
    if (peer) {
      const peerId = id(Number(peer),offset);
      const { rows: [status] } = await db.query(`
        SELECT (SELECT message_id FROM public.chat_pins WHERE account_id=$1 AND peer_id=$2) AS "pinnedId",
          EXISTS(SELECT 1 FROM public.chat_typing WHERE account_id=$2 AND peer_id=$1 AND expires_at>now()
            AND NOT EXISTS(SELECT 1 FROM public.relationships WHERE kind='block' AND ((source_id=$1 AND target_id=$2) OR (source_id=$2 AND target_id=$1)))) AS typing
      `, [actor,peerId]);
      return reply({...status,...await chatAccess(db,actor,peerId)});
    }
    const call = params.get("call");
    if (call !== null) {
      check(call === "" || /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(call));
      const { rows } = await db.query(`SELECT c.id,c.video,c.offer,c.answer,c.ended_at AS "endedAt", c.expires_at AS "expiresAt",
        a.username AS "caller", c.caller_id + ${offset} AS "callerId"
        FROM public.chat_calls c JOIN public.accounts a ON a.id=c.caller_id
        WHERE ($2::uuid IS NOT NULL AND c.id=$2 AND $1 IN (c.caller_id,c.callee_id)
          OR $2 IS NULL AND c.callee_id=$1 AND c.expires_at>now() AND c.answer IS NULL AND c.ended_at IS NULL)
          AND NOT EXISTS(SELECT 1 FROM public.relationships WHERE kind='block' AND
          ((source_id=c.caller_id AND target_id=c.callee_id) OR (source_id=c.callee_id AND target_id=c.caller_id)))
        ORDER BY c.expires_at DESC LIMIT 1`, [actor,call || null]);
      return reply(rows[0] ?? null);
    }
    const { rows } = await db.query(`SELECT g.id,g.title,m.role FROM public.chat_groups g
      JOIN public.chat_group_members m ON m.group_id=g.id WHERE m.account_id=$1 ORDER BY g.id DESC`, [actor]);
    return reply(rows);
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return reply({ error: "Запрос отклонён." }, 403);
  try {
    const { id: actor } = await socialActor(request);
    const raw = await request.text();
    check(raw.length <= 50000, "Запрос слишком большой.", 413);
    const body = JSON.parse(raw);
    check(body && typeof body === "object");
    const result = await transaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [actor]);
      const restriction = await activeRestriction(client, actor, ["ban", "messages"]);
      check(!restriction || body.action === "endCall" || body.action === "notification", "Общение ограничено модерацией.", 403);
      if (body.action === "notification") {
        const scope = body.scope;
        check(scope === "group" || scope === "peer");
        const target = id(body.target, scope === "peer" ? offset : 0);
        if (scope === "group") await groupRole(client,actor,target);
        else await peerAllowed(client,actor,target);
        if (body.mode === "all") {
          await client.query("DELETE FROM public.chat_notification_rules WHERE account_id=$1 AND scope=$2 AND target_id=$3", [actor,scope,target]);
          return {};
        }
        check(body.mode === "mute" || body.mode === "mentions" && scope === "group");
        const until = body.until === null ? null : Number(body.until);
        check(until === null || body.mode === "mute" && Number.isFinite(until) && until > Date.now() && until <= Date.now() + 26 * 3600_000);
        await client.query(`INSERT INTO public.chat_notification_rules(account_id,scope,target_id,mode,until_at) VALUES ($1,$2,$3,$4,$5)
          ON CONFLICT(account_id,scope,target_id) DO UPDATE SET mode=EXCLUDED.mode,until_at=EXCLUDED.until_at`,
          [actor,scope,target,body.mode,until === null ? null : new Date(until)]);
        return {};
      }
      if (body.action === "createGroup") {
        const title = text(body.title,60);
        check(Array.isArray(body.members) && body.members.length >= 1 && body.members.length <= 20);
        const members = [...new Set<number>(body.members.map((value: unknown) => id(value,offset)))];
        for (const peer of members) {
          await peerAllowed(client,actor,peer);
          await requireChatAccess(client,actor,peer);
        }
        const { rows: [group] } = await client.query("INSERT INTO public.chat_groups(title) VALUES ($1) RETURNING id", [title]);
        await client.query("INSERT INTO public.chat_group_members VALUES ($1,$2,'owner')", [group.id,actor]);
        await client.query("INSERT INTO public.chat_group_members SELECT $1,member,'member' FROM unnest($2::int[]) member", [group.id,members]);
        return { id: group.id };
      }
      if (body.action === "groupMessage" || body.action === "groupMember") {
        const group = id(body.group);
        await client.query("SELECT id FROM public.chat_groups WHERE id=$1 FOR UPDATE", [group]);
        const role = await groupRole(client,actor,group);
        if (body.action === "groupMessage") {
          const key = body.clientKey ?? null;
          if (key !== null) {
            check(typeof key === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key));
            const {rows:[existing]} = await client.query("SELECT id FROM public.chat_group_messages WHERE group_id=$1 AND sender_id=$2 AND client_key=$3",[group,actor,key]);
            if (existing) return {id:existing.id};
          }
          await checkMessageRate(client,actor);
          const content = text(body.text,1000);
          const parent = body.replyTo == null ? null : id(body.replyTo);
          let repliedTo: number | null = null;
          if (parent !== null) {
            const {rows:[original]} = await client.query("SELECT sender_id FROM public.chat_group_messages WHERE group_id=$1 AND id=$2",[group,parent]);
            check(original,"Сообщение для ответа недоступно.",404);
            repliedTo = original.sender_id;
          }
          const {rows:[message]} = await client.query("INSERT INTO public.chat_group_messages(group_id,sender_id,text,reply_id,client_key) VALUES ($1,$2,$3,$4,$5) RETURNING id", [group,actor,content,parent,key]);
          const mentions = [...new Set(Array.from(content.matchAll(/(?:^|[^\w@])@([a-z0-9_]+)/gi), match => match[1].toLowerCase()))];
          await client.query(`INSERT INTO public.notifications(account_id,from_account_id,kind,detail)
            SELECT a.id,$2,CASE WHEN a.username=ANY($3::text[]) OR a.id=$5 THEN 'mention' ELSE 'message' END,$4
            FROM public.chat_group_members m JOIN public.accounts a ON a.id=m.account_id
            LEFT JOIN public.chat_notification_rules rule ON rule.account_id=a.id AND rule.scope='group'
              AND rule.target_id=$1 AND (rule.until_at IS NULL OR rule.until_at>now())
            WHERE m.group_id=$1 AND a.id<>$2 AND (rule.mode IS NULL OR rule.mode='mentions' AND (a.username=ANY($3::text[]) OR a.id=$5))`,
            [group,actor,mentions,`group:${group}`,repliedTo]);
          return {id:message.id};
        } else {
          const peer = id(body.peer,offset);
          check(peer !== actor && role !== "member", "Недостаточно прав.", 403);
          if (body.role === "remove") {
            await client.query(`DELETE FROM public.chat_group_members WHERE group_id=$1 AND account_id=$2 AND
              (role='member' OR role='admin' AND $3='owner')`, [group,peer,role]);
          } else {
            check(body.role === "member" || body.role === "admin" && role === "owner");
            await peerAllowed(client,actor,peer);
            const existing = await client.query("SELECT 1 FROM public.chat_group_members WHERE group_id=$1 AND account_id=$2",[group,peer]);
            if (!existing.rowCount) await requireChatAccess(client,actor,peer);
            await client.query(`INSERT INTO public.chat_group_members VALUES ($1,$2,$3)
              ON CONFLICT(group_id,account_id) DO UPDATE SET role=EXCLUDED.role
              WHERE chat_group_members.role<>'owner' AND (chat_group_members.role='member' OR $4='owner')`, [group,peer,body.role,role]);
          }
        }
        return {};
      }
      if (body.action === "answerCall" || body.action === "endCall") {
        check(typeof body.call === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.call));
        const { rows: [call] } = await client.query(`SELECT caller_id,callee_id FROM public.chat_calls
          WHERE id=$1 AND $2 IN(caller_id,callee_id) FOR UPDATE`, [body.call,actor]);
        check(call, "Звонок недоступен.", 404);
        if (body.action === "answerCall") {
          await peerAllowed(client,actor,call.caller_id);
          const updated = await client.query(`UPDATE public.chat_calls SET answer=$2 WHERE id=$1 AND callee_id=$3
            AND answer IS NULL AND ended_at IS NULL AND expires_at>now()`, [body.call,description(body.sdp),actor]);
          check(updated.rowCount, "Звонок уже завершён.", 409);
        } else await client.query("UPDATE public.chat_calls SET ended_at=now(),offer='ended',answer=NULL WHERE id=$1 AND ended_at IS NULL", [body.call]);
        return {};
      }
      const peer = id(body.peer,offset);
      await lockChat(client,actor,peer);
      await peerAllowed(client,actor,peer);
      if (!["requestChat","decideChat","pin"].includes(body.action)) await requireChatAccess(client,actor,peer);
      switch (body.action) {
        case "requestChat": {
          const access = await chatAccess(client,actor,peer);
          if (access.allowed || access.outgoing === "pending") return {};
          check(access.incoming !== "pending", "Примите входящий запрос в чате.", 409);
          const {rows:[{total}]} = await client.query<{total:number}>(`
            SELECT count(*)::int AS total FROM public.chat_requests
            WHERE sender_id=$1 AND created_at>now()-interval '24 hours'
          `,[actor]);
          check(total<10, "За сутки можно отправить до десяти запросов.", 429);
          const result = await client.query(`INSERT INTO public.chat_requests(sender_id,recipient_id)
            VALUES ($1,$2) ON CONFLICT(sender_id,recipient_id) DO NOTHING`,[actor,peer]);
          check(result.rowCount, "Запрос уже рассмотрен.", 409);
          return {};
        }
        case "decideChat": {
          check(body.accept === true || body.accept === false);
          const result = await client.query(`UPDATE public.chat_requests SET status=$3,decided_at=now()
            WHERE sender_id=$1 AND recipient_id=$2 AND status='pending'`,[peer,actor,body.accept ? "accepted" : "declined"]);
          check(result.rowCount,"Запрос уже рассмотрен или недоступен.",409);
          return {};
        }
        case "typing":
          if (body.active === false) await client.query("DELETE FROM public.chat_typing WHERE account_id=$1 AND peer_id=$2", [actor,peer]);
          else await client.query(`INSERT INTO public.chat_typing VALUES ($1,$2,now() + interval '5 seconds')
            ON CONFLICT(account_id) DO UPDATE SET peer_id=EXCLUDED.peer_id,expires_at=EXCLUDED.expires_at`, [actor,peer]);
          return {};
        case "pin": {
          if (body.message == null) {
            await client.query("DELETE FROM public.chat_pins WHERE account_id=$1 AND peer_id=$2", [actor,peer]);
            return {};
          }
          const res = await client.query(`INSERT INTO public.chat_pins(account_id,peer_id,message_id)
            SELECT $1,$2,id FROM public.messages WHERE id=$3 AND
              ((sender_id=$1 AND recipient_id=$2) OR (sender_id=$2 AND recipient_id=$1))
            ON CONFLICT(account_id,peer_id) DO UPDATE SET message_id=EXCLUDED.message_id`, [actor,peer,id(body.message)]);
          check(res.rowCount, "Сообщение недоступно.",404);
          return {};
        }
        case "forward": {
          await checkMessageRate(client,actor);
          const source = id(body.message);
          const { rows: [copy] } = await client.query(`INSERT INTO public.messages(sender_id,recipient_id,text,forwarded)
            SELECT $1,$2,text,true FROM public.messages WHERE id=$3 AND $1 IN(sender_id,recipient_id) RETURNING id`, [actor,peer,source]);
          check(copy, "Сообщение недоступно.",404);
          await client.query(`INSERT INTO public.forwarded_media(message_id,media_id) SELECT $1::int,id FROM public.social_media WHERE message_id=$2 AND ready
            UNION SELECT $1::int,media_id FROM public.forwarded_media WHERE message_id=$2`, [copy.id,source]);
          await client.query(`INSERT INTO public.notifications(account_id,kind,from_account_id)
            SELECT $1,'message',$2 WHERE NOT EXISTS(SELECT 1 FROM public.chat_notification_rules WHERE account_id=$1
              AND scope='peer' AND target_id=$2 AND (until_at IS NULL OR until_at>now()))`, [peer,actor]);
          return { id: copy.id };
        }
        case "startCall": {
          await client.query(`DELETE FROM public.chat_calls WHERE $1 IN (caller_id,callee_id) AND
            (ended_at < now() - interval '1 hour' OR answer IS NULL AND expires_at < now() - interval '1 hour')`, [actor]);
          const { rows: [call] } = await client.query(`INSERT INTO public.chat_calls(caller_id,callee_id,video,offer)
            VALUES ($1,$2,$3,$4) RETURNING id`, [actor,peer,body.video === true,description(body.sdp)]);
          return call;
        }
        default:
          throw new SocialError("Действие недоступно.");
      }
    });
    return reply(result);
  } catch (error) { return failure(error instanceof SyntaxError ? new SocialError("Некорректный запрос.") : error); }
}
