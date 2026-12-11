import { lockChat, requireChatAccess, checkMessageRate } from "@/lib/server/chatAccess";
import type { PoolClient } from "pg";
import { enforceCaseOwner, lockModerationCase, type CaseKind } from "@/lib/server/moderationCases";
import { profileIdOffset } from "@/lib/server/accounts";
import { SocialError, activeRestriction, transaction, type SocialActor } from "@/lib/server/social";
import { CHAT_REACTIONS, MESSAGE_EDIT_WINDOW_MS, POST_EDIT_WINDOW_MS, hashtags, preferenceKinds, restrictionLabels, MAX_POST_TAGS, normalizePostTag } from "@/lib/social";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
type Input = Record<string, unknown>;
type PostRow = { id: number; author_id: number; title: string; body: string; poll_options: string[] | null; created_at: Date; reveal_mode: string; reveal_likes: number | null; revealed_at: Date | null; deletion_requested_at: Date | null };

function required(condition: unknown, message = "Проверьте данные запроса.", status = 400): asserts condition {
  if (!condition) throw new SocialError(message, status);
}

function integer(value: unknown, min = 1, max = 2_147_483_647) {
  required(typeof value === "number" && Number.isInteger(value) && value >= min && value <= max);
  return value;
}

function clean(value: unknown, limit: number, empty = false) {
  required(typeof value === "string");
  const result = value.trim();
  required(result.length <= limit && (result.length > 0 || empty));
  return result;
}

const rawAccount = (value: unknown) => integer(value, profileIdOffset + 1) - profileIdOffset;

async function blockBetween(client: PoolClient, a: number, b: number) {
  const result = await client.query(`
    SELECT 1 FROM public.relationships WHERE kind='block'
      AND ((source_id=$1 AND target_id=$2) OR (source_id=$2 AND target_id=$1))
  `, [a, b]);
  return !!result.rowCount;
}

function assureModerator(actor: SocialActor) {
  required(actor.moderator, "Только для модераторов.", 403);
}

async function getPost(client: PoolClient, id: number, actor: SocialActor) {
  const { rows: [post] } = await client.query<PostRow>("SELECT * FROM public.posts WHERE id=$1 FOR UPDATE", [id]);
  required(post && (actor.moderator || !await blockBetween(client, actor.id, post.author_id)), "Пост недоступен.", 404);
  return post;
}

async function attachmentIds(client: PoolClient, submitted: unknown, actor: SocialActor, forPost: boolean) {
  if (submitted === undefined) return [];
  required(Array.isArray(submitted) && submitted.length <= 5 && submitted.every((id) => typeof id === "string" && uuid.test(id)));
  const ids = [...new Set<string>(submitted)];
  if (!ids.length) return ids;
  const { rows } = await client.query<{ bytes: number; mime_type: string; privacy_safe: boolean }>(`
    SELECT bytes,mime_type,privacy_safe FROM public.social_media
    WHERE id=ANY($1::uuid[]) AND owner_id=$2 AND ready AND post_id IS NULL AND message_id IS NULL FOR UPDATE
  `, [ids, actor.id]);
  required(rows.length === ids.length && rows.reduce((sum, item) => sum + item.bytes, 0) <= 50 * 1024 * 1024
    && (!forPost || rows.every(({mime_type,privacy_safe}) => mime_type.startsWith("image/") ? privacy_safe : /^(video|audio)\//.test(mime_type))), "Часть вложений недоступна.");
  return ids;
}

async function logDecision(client: PoolClient, actor: SocialActor, kind: CaseKind, target: number,
  decision: string, reason: string, submitted: Date | null, recipient: number, postId: number | null) {
  await enforceCaseOwner(client,actor.id,kind,target);
  await client.query(`
    INSERT INTO public.moderation_log (moderator_id, target_kind, target_id, decision, reason, submitted_at)
    VALUES ($1,$2,$3,$4,$5,$6)
  `, [actor.id, kind, target, decision, reason, submitted]);
  const labels: Record<string, string> = {
    approve: "Запрос на удаление одобрен", reject: "Запрос на удаление отклонён",
    delete: kind === "comment" ? "Модератор удалил ваш комментарий" : "Модератор удалил ваш пост",
    dismiss: "Модератор рассмотрел и отклонил жалобу",
  };
  await client.query("INSERT INTO public.notifications (account_id, post_id, kind, detail) VALUES ($1,$2,'moderation',$3)",
    [recipient, postId, `${labels[decision]}. Причина: ${reason}`]);
}

async function oldestReport(client: PoolClient, kind: "post_id" | "comment_id" | "target_account_id", id: number) {
  const { rows } = await client.query<{ submitted: Date | null }>(`SELECT min(created_at) AS submitted FROM public.reports WHERE ${kind}=$1`, [id]);
  return rows[0].submitted;
}

async function postAction(client: PoolClient, actor: SocialActor, body: Input) {
  const action = body.action;
  if (action === "createPost") {
    const title = clean(body.title,80);
    const text = clean(body.text,600);
    const {rows:[recent]} = await client.query<{total:number;duplicate:boolean}>(`
      SELECT count(*) FILTER (WHERE created_at > now()-interval '10 minutes')::int AS total,
        coalesce(bool_or(lower(regexp_replace(body,'\\s+',' ','g')) =
          lower(regexp_replace($2,'\\s+',' ','g'))),false) AS duplicate
      FROM public.posts WHERE author_id=$1 AND created_at>now()-interval '24 hours'
    `,[actor.id,text]);
    required(recent.total<5,"За 10 минут можно опубликовать до пяти постов.",429);
    required(!recent.duplicate,"Вы уже опубликовали этот текст за последние сутки.",409);
    const settings = body.reveal as Input | undefined;
    const mode = settings?.mode;
    required(mode === "public" || mode === "time" || mode === "likes");
    const submittedTags = body.tags ?? [];
    required(Array.isArray(submittedTags) && submittedTags.length <= MAX_POST_TAGS, "Добавьте не больше 8 хэштегов.");
    const tags = submittedTags.map((value: unknown) => typeof value === "string" && normalizePostTag(value));
    required(tags.every(Boolean), "Проверьте написание хэштегов.");
    let question: string | null = null;
    let options: string[] | null = null;
    if (body.poll !== undefined) {
      const poll = body.poll as Input | null;
      question = clean(poll?.question,120);
      required(Array.isArray(poll?.options) && poll.options.length >= 2 && poll.options.length <= 5,"Добавьте от 2 до 5 вариантов опроса.");
      options = poll.options.map((value) => clean(value,80));
      required(new Set(options.map((option)=>option.toLowerCase())).size === options.length,"Варианты опроса должны отличаться.");
    }
    const ids = await attachmentIds(client, body.media, actor, true);
    const { rows: [{ id }] } = await client.query<{ id: number }>(`
      INSERT INTO public.posts (author_id,title,body,reveal_mode,reveal_likes,reveal_at,revealed_at,tags,poll_question,poll_options)
      VALUES ($1,$2,$3,$4,$5,now() + ($6::int * interval '1 minute'), CASE WHEN $4='public' THEN now() END,$7,$8,$9)
      RETURNING id
    `, [actor.id, title, text, mode, mode === "likes" ? integer(settings?.likes, 1, 100) : null,
      mode === "time" ? integer(settings?.minutes, 1, 30 * 24 * 60) : null, [...new Set(tags)], question, options]);
    if (ids.length) await client.query("UPDATE public.social_media SET post_id=$1 WHERE id=ANY($2::uuid[])", [id, ids]);
    return { id };
  }

  const post = await getPost(client, integer(body.postId), actor);
  const owned = post.author_id === actor.id;
  const age = Date.now() - post.created_at.getTime();
  switch (action) {
    case "votePoll": {
      required(post.poll_options?.length,"У поста нет опроса.",404);
      const choice = integer(body.choice,0,post.poll_options.length-1);
      await client.query(`INSERT INTO public.poll_votes VALUES ($1,$2,$3)
        ON CONFLICT(post_id,account_id) DO UPDATE SET choice=EXCLUDED.choice`,[post.id,actor.id,choice]);
      return {};
    }
    case "hidePost":
      if (body.enabled === true) await client.query("INSERT INTO public.hidden_feed_posts VALUES ($1,$2) ON CONFLICT DO NOTHING",[actor.id,post.id]);
      else await client.query("DELETE FROM public.hidden_feed_posts WHERE account_id=$1 AND post_id=$2",[actor.id,post.id]);
      return {};
    case "afterword": {
      required(owned && post.revealed_at && post.reveal_mode !== "public", "Послесловие доступно автору после раскрытия.", 403);
      const result = await client.query("UPDATE public.posts SET afterword=$1 WHERE id=$2 AND afterword IS NULL", [clean(body.text,600),post.id]);
      required(result.rowCount,"Послесловие уже опубликовано.",409);
      return {};
    }
    case "editPost":
      required(owned && age < POST_EDIT_WINDOW_MS, "Срок редактирования истёк.", 403);
      await client.query("UPDATE public.posts SET title=$1,body=$2 WHERE id=$3", [clean(body.title, 80), clean(body.text, 600), post.id]);
      return {};
    case "deletePost": {
      required(owned || actor.moderator, "Пост можно удалить только с разрешения автора или модератора.", 403);
      if (owned && age >= POST_EDIT_WINDOW_MS) {
        await client.query("UPDATE public.posts SET deletion_requested_at=COALESCE(deletion_requested_at,now()) WHERE id=$1", [post.id]);
        return { status: "requested" };
      }
      if (!owned) {
        const reason = clean(body.reason, 300);
        await logDecision(client, actor, "post", post.id, post.deletion_requested_at ? "approve" : "delete",
          reason, post.deletion_requested_at ?? await oldestReport(client, "post_id", post.id), post.author_id, post.id);
      }
      await client.query("DELETE FROM public.posts WHERE id=$1", [post.id]);
      return { status: "deleted" };
    }
    case "rejectPostDeletion":
    case "dismissReports": {
      assureModerator(actor);
      const rejecting = action === "rejectPostDeletion";
      const submitted = rejecting ? post.deletion_requested_at : await oldestReport(client, "post_id", post.id);
      required(submitted && (!rejecting || !owned), "Запрос уже рассмотрен или требует другого модератора.", 409);
      await logDecision(client, actor, "post", post.id, rejecting ? "reject" : "dismiss", clean(body.reason,300), submitted, post.author_id, post.id);
      if (rejecting) await client.query("UPDATE public.posts SET deletion_requested_at=NULL WHERE id=$1", [post.id]);
      else await client.query("DELETE FROM public.reports WHERE post_id=$1", [post.id]);
      return {};
    }
    case "markPost": {
      const kind = body.kind;
      required(kind === "like" || kind === "repost" || kind === "bookmark" || kind === "watch");
      required(!owned || kind !== "like", "Нельзя лайкать свой пост.", 403);
      const key = [post.id, actor.id, kind];
      if (body.enabled !== true) {
        await client.query("DELETE FROM public.post_interactions WHERE post_id=$1 AND account_id=$2 AND kind=$3", key);
        return {};
      }
      required(kind !== "watch" || !post.revealed_at, "Автор уже раскрыт.", 409);
      if (kind === "like") {
        const {rows:[recent]} = await client.query<{total:number;already:boolean}>(`
          SELECT count(*) FILTER (WHERE created_at>now()-interval '1 minute')::int AS total,
            coalesce(bool_or(post_id=$2),false) AS already FROM public.post_interactions
          WHERE account_id=$1 AND kind='like' AND (created_at>now()-interval '1 minute' OR post_id=$2)
        `,[actor.id,post.id]);
        required(recent.already || recent.total<30,"Слишком много лайков. Подождите минуту.",429);
      }
      await client.query("INSERT INTO public.post_interactions (post_id,account_id,kind) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", key);
      if (kind === "like" && post.reveal_mode === "likes" && !post.revealed_at) {
        const result = await client.query(`
          UPDATE public.posts SET revealed_at=now() WHERE id=$1 AND
            (SELECT count(*) FROM public.post_interactions WHERE post_id=$1 AND kind='like') >= reveal_likes
        `, [post.id]);
        if (result.rowCount) {
          await client.query(`
            INSERT INTO public.notifications (account_id,post_id,kind,detail)
            SELECT $2::int,$1::int,'reveal',$3::text UNION SELECT account_id,$1::int,'reveal',$3::text
            FROM public.post_interactions WHERE post_id=$1 AND kind='watch'
          `, [post.id, post.author_id, post.title]);
          return { revealed: true };
        }
      }
      return {};
    }
    case "reportPost":
    case "reportComment": {
      const commentId = action === "reportComment" ? integer(body.commentId) : null;
      const { rows: [comment] } = commentId ? await client.query<{author_id: number; text: string}>(
        "SELECT author_id,text FROM public.comments WHERE id=$1 AND post_id=$2", [commentId,post.id]) : { rows: [] };
      required(!commentId || comment, "Комментарий не найден.", 404);
      const author = comment?.author_id ?? post.author_id;
      required(author !== actor.id && !await blockBetween(client,actor.id,author), "Жалоба на этот материал недоступна.", 403);
      if (actor.moderator) {
        const { rowCount } = await client.query(`
          SELECT 1 FROM public.reports r LEFT JOIN public.comments c ON c.id=r.comment_id
          WHERE r.post_id=$1 OR c.post_id=$1 LIMIT 1
        `,[post.id]);
        required(!rowCount && !post.deletion_requested_at, "Материал уже на модерации.", 403);
      }
      const inserted = await client.query<{id:number}>("INSERT INTO public.reports (reporter_id,post_id,comment_id,reason) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id",
        [actor.id,commentId ? null : post.id,commentId,clean(body.reason,200)]);
      if (inserted.rows[0]) await client.query(
        "INSERT INTO public.report_snapshots (id,post_id,comment_id,title,body,reason) VALUES ($1,$2,$3,$4,$5,$6)",
        [inserted.rows[0].id,post.id,commentId,post.title,comment?.text ?? post.body,clean(body.reason,200)]);
      if (inserted.rowCount) await client.query(`
        INSERT INTO public.notifications (account_id,post_id,comment_id,from_account_id,kind)
        SELECT id,$1,$2,$3,'report' FROM public.accounts WHERE role='moderator' AND id<>$3
      `, [post.id,commentId,actor.id]);
      return {};
    }
    case "addComment": {
      const text = clean(body.text, 300);
      const parent = body.parentId === undefined ? null : integer(body.parentId);
      let parentAuthor: number | null = null;
      if (parent !== null) {
        const { rows } = await client.query<{ author_id: number }>(
          "SELECT author_id FROM public.comments WHERE id=$1 AND post_id=$2", [parent,post.id]);
        required(rows[0] && !await blockBetween(client,actor.id,rows[0].author_id), "Комментарий недоступен.",404);
        parentAuthor = rows[0].author_id;
      }
      const { rows: [{id}] } = await client.query<{id: number}>(`
        INSERT INTO public.comments (post_id,author_id,parent_id,text) VALUES ($1,$2,$3,$4) RETURNING id
      `, [post.id,actor.id,parent,text]);
      const names = [...new Set([...text.matchAll(/(?:^|\s)@([a-z0-9_.]{3,20})(?![a-z0-9_.])/gi)].map(match=>match[1].toLowerCase()))];
      await client.query(`
        INSERT INTO public.notifications (account_id,post_id,comment_id,from_account_id,kind)
        SELECT a.id,$1,$2,$3,CASE WHEN a.id IN ($4,$6::int) THEN 'comment' ELSE 'mention' END
        FROM public.accounts a WHERE a.id<>$3 AND (a.id IN ($4,$6::int) OR a.username=ANY($5::text[]))
        AND NOT EXISTS (SELECT 1 FROM public.relationships b WHERE kind='block' AND
          ((source_id=$3 AND target_id=a.id) OR (source_id=a.id AND target_id=$3)
           OR (source_id=$4 AND target_id=a.id) OR (source_id=a.id AND target_id=$4)))
      `,[post.id,id,actor.id,post.author_id,names,parentAuthor]);
      return {id};
    }
    case "deleteComment":
    case "dismissCommentReports": {
      const id = integer(body.commentId);
      const { rows: [comment] } = await client.query<{ author_id: number }>(
        "SELECT author_id FROM public.comments WHERE id=$1 AND post_id=$2", [id,post.id]);
      required(comment, "Комментарий не найден.",404);
      const dismiss = action === "dismissCommentReports";
      if (dismiss) assureModerator(actor);
      required(owned || actor.id === comment.author_id || actor.moderator, "Недостаточно прав.",403);
      if (dismiss || (!owned && actor.id !== comment.author_id)) {
        await logDecision(client,actor,"comment",id,dismiss?"dismiss":"delete",clean(body.reason,300),
          await oldestReport(client,"comment_id",id),comment.author_id,post.id);
      }
      await client.query(dismiss ? "DELETE FROM public.reports WHERE comment_id=$1" : "DELETE FROM public.comments WHERE id=$1", [id]);
      return {};
    }
    default: throw new SocialError("Неизвестное действие.");
  }
}

async function otherAccount(client: PoolClient, actor: SocialActor, input: unknown) {
  const id = rawAccount(input);
  const result = await client.query("SELECT 1 FROM public.accounts WHERE id=$1", [id]);
  required(id!==actor.id && result.rowCount, "Пользователь недоступен.",404);
  return id;
}

async function chatAction(client: PoolClient, actor: SocialActor, body: Input) {
  if (body.action === "sendMessage" || body.action === "readConversation") {
    const peer = await otherAccount(client,actor,body.userId);
    if (body.action === "readConversation") {
      await client.query("UPDATE public.messages SET read_at=now() WHERE sender_id=$1 AND recipient_id=$2 AND read_at IS NULL",[peer,actor.id]);
      return {};
    }
    await lockChat(client,actor.id,peer);
    required(!await blockBetween(client,actor.id,peer), "Переписка заблокирована.",403);
    const key = body.clientKey;
    if (key !== undefined) {
      required(typeof key === "string" && uuid.test(key));
      const { rows: [existing] } = await client.query("SELECT id,recipient_id FROM public.messages WHERE sender_id=$1 AND client_key=$2", [actor.id,key]);
      if (existing) {
        required(existing.recipient_id === peer,"Ключ отправки уже использован.",409);
        return { id: existing.id };
      }
    }
    await requireChatAccess(client,actor.id,peer);
    await checkMessageRate(client,actor.id);
    const ids = await attachmentIds(client,body.media,actor,false);
    const text = clean(body.text,1000,true);
    required(text || ids.length, "Напишите сообщение или добавьте файл.");
    const parent = body.replyId === undefined ? null : integer(body.replyId);
    if (parent) {
      const {rowCount} = await client.query(`
        SELECT 1 FROM public.messages WHERE id=$1 AND ((sender_id=$2 AND recipient_id=$3) OR (sender_id=$3 AND recipient_id=$2))
      `,[parent,actor.id,peer]);
      required(rowCount,"Сообщение для ответа недоступно.",404);
    }
    const {rows:[{id}]} = await client.query<{id:number}>(`
      INSERT INTO public.messages (sender_id,recipient_id,text,reply_id,client_key) VALUES ($1,$2,$3,$4,$5) RETURNING id
    `,[actor.id,peer,text,parent,key ?? null]);
    if (ids.length) await client.query("UPDATE public.social_media SET message_id=$1 WHERE id=ANY($2::uuid[])", [id,ids]);
    await client.query(`INSERT INTO public.notifications (account_id,kind,from_account_id)
      SELECT $1,'message',$2 WHERE NOT EXISTS(SELECT 1 FROM public.chat_notification_rules WHERE account_id=$1
        AND scope='peer' AND target_id=$2 AND (until_at IS NULL OR until_at>now()))`,[peer,actor.id]);
    return {id};
  }
  const id = integer(body.messageId);
  const {rows:[message]} = await client.query<{sender_id:number;recipient_id:number;created_at:Date;reactions:Record<string,string>}>(`
    SELECT * FROM public.messages WHERE id=$1 AND (sender_id=$2 OR recipient_id=$2) FOR UPDATE
  `,[id,actor.id]);
  required(message,"Сообщение недоступно.",404);
  const own = message.sender_id === actor.id;
  if (body.action === "deleteMessage") {
    required(own,"Можно удалить только своё сообщение.",403);
    await client.query("DELETE FROM public.messages WHERE id=$1",[id]);
    return {};
  }
  required(!await blockBetween(client, message.sender_id,message.recipient_id),"Переписка заблокирована.",403);
  if (body.action === "editMessage") {
    required(own && Date.now()-message.created_at.getTime()<MESSAGE_EDIT_WINDOW_MS,"Срок редактирования истёк.",403);
    const text = clean(body.text,1000,true);
    if (!text) {
      const {rowCount} = await client.query("SELECT 1 FROM public.social_media WHERE message_id=$1 LIMIT 1",[id]);
      required(rowCount,"Сообщение не может быть пустым.");
    }
    await client.query("UPDATE public.messages SET text=$1,edited_at=now() WHERE id=$2",[text,id]);
  } else {
    const reaction = body.reaction as typeof CHAT_REACTIONS[number];
    required(CHAT_REACTIONS.includes(reaction));
    const account = actor.id + profileIdOffset;
    if (message.reactions[account] === reaction) delete message.reactions[account];
    else message.reactions[account] = reaction;
    await client.query("UPDATE public.messages SET reactions=$1 WHERE id=$2",[message.reactions,id]);
  }
  return {};
}

export function socialAction(actor: SocialActor, body: Input) {
  return transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock($1::bigint)",[actor.id]);
    const posting = ["createPost","editPost","addComment","afterword"].includes(String(body.action))
      || body.action === "markPost" && body.kind === "repost" && body.enabled === true;
    const messaging = ["sendMessage","editMessage","reaction"].includes(String(body.action));
    const restriction = await activeRestriction(client, actor.id, ["ban", ...(posting ? ["posts"] : messaging ? ["messages"] : [])]);
    if (restriction) throw new SocialError(`Действие ограничено. Причина: ${restriction.reason}`,403);
    switch (body.action) {
      case "notificationKind": case "mutePost": {
        await client.query("INSERT INTO public.notification_preferences (account_id) VALUES ($1) ON CONFLICT DO NOTHING",[actor.id]);
        if (body.action === "notificationKind") {
          const kind = body.kind as typeof preferenceKinds[number];
          required(preferenceKinds.includes(kind));
          await client.query(`UPDATE public.notification_preferences SET disabled=CASE WHEN $3 THEN array_remove(disabled,$2)
            WHEN $2=ANY(disabled) THEN disabled ELSE array_append(disabled,$2) END WHERE account_id=$1`,[actor.id,kind,body.enabled===true]);
        } else {
          const post = await getPost(client,integer(body.postId),actor);
          await client.query(`UPDATE public.notification_preferences SET muted_posts=CASE WHEN NOT $3 THEN array_remove(muted_posts,$2)
            WHEN $2=ANY(muted_posts) THEN muted_posts ELSE array_append(muted_posts,$2) END WHERE account_id=$1`,[actor.id,post.id,body.enabled===true]);
        }
        return {};
      }
      case "restrict": {
        assureModerator(actor);
        const target = await otherAccount(client,actor,body.userId);
        const kind = body.kind;
        required(typeof kind === "string" && Object.hasOwn(restrictionLabels,kind));
        const reason = clean(body.reason,300);
        const hours = kind === "warning" || kind === "ban" && body.hours === undefined ? null : integer(body.hours,1,8760);
        const { rows } = await client.query("SELECT role FROM public.accounts WHERE id=$1",[target]);
        required(rows[0]?.role === "user","Меры доступны для обычных аккаунтов.",403);
        await client.query(`INSERT INTO public.account_restrictions (account_id,moderator_id,kind,reason,ends_at)
          VALUES ($1,$2,$3,$4,now() + $5::int * interval '1 hour')`,[target,actor.id,kind,reason,hours]);
        await client.query("INSERT INTO public.notifications (account_id,kind,detail) VALUES ($1,'moderation',$2)",
          [target,`${restrictionLabels[kind as keyof typeof restrictionLabels]}. Причина: ${reason}`]);
        return {};
      }
      case "downrankTag": {
        const tag = typeof body.tag === "string" && normalizePostTag(body.tag);
        required(tag,"Хэштег недоступен.");
        if (body.enabled === true) await client.query("INSERT INTO public.deprioritized_tags VALUES ($1,$2) ON CONFLICT DO NOTHING",[actor.id,tag]);
        else await client.query("DELETE FROM public.deprioritized_tags WHERE account_id=$1 AND tag=$2",[actor.id,tag]);
        return {};
      }
      case "afterword": case "hidePost": case "votePoll": case "createPost": case "editPost": case "deletePost": case "rejectPostDeletion": case "dismissReports":
      case "markPost": case "reportPost": case "reportComment": case "addComment": case "deleteComment": case "dismissCommentReports":
        return postAction(client,actor,body);
      case "sendMessage": case "readConversation": case "deleteMessage": case "editMessage": case "reaction":
        return chatAction(client,actor,body);
      case "follow": case "block": {
        const peer = await otherAccount(client,actor,body.userId);
        await lockChat(client,actor.id,peer);
        if (body.enabled === true) {
          required(body.action !== "follow" || !await blockBetween(client,actor.id,peer),"Пользователь заблокирован.",403);
          await client.query("INSERT INTO public.relationships VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",[actor.id,peer,body.action]);
          if (body.action === "block") await client.query(`
            DELETE FROM public.relationships WHERE kind='follow'
            AND ((source_id=$1 AND target_id=$2) OR (source_id=$2 AND target_id=$1))
          `,[actor.id,peer]);
        } else await client.query("DELETE FROM public.relationships WHERE source_id=$1 AND target_id=$2 AND kind=$3",[actor.id,peer,body.action]);
        return {};
      }
      case "tag": {
        const tag = clean(body.tag,41).toLowerCase();
        required(hashtags(tag)[0]===tag);
        if (body.enabled === true) await client.query("INSERT INTO public.tag_subscriptions VALUES ($1,$2) ON CONFLICT DO NOTHING",[actor.id,tag]);
        else await client.query("DELETE FROM public.tag_subscriptions WHERE account_id=$1 AND tag=$2",[actor.id,tag]);
        return {};
      }
      case "readNotice":
        await client.query("UPDATE public.notifications SET read_at=now() WHERE account_id=$1 AND read_at IS NULL AND ($2::int IS NULL OR id=$2)",
          [actor.id, body.id === undefined ? null : integer(body.id)]);
        return {};
      case "updateModerationCase": {
        assureModerator(actor);
        const kind = body.kind;
        required(kind === "post" || kind === "comment" || kind === "account");
        const target = kind === "account" ? rawAccount(body.targetId) : integer(body.targetId);
        const column = ({post:"post_id",comment:"comment_id",account:"target_account_id"} as const)[kind];
        await enforceCaseOwner(client,actor.id,kind,target);
        required(await oldestReport(client,column,target),"Жалоба уже закрыта.",409);
        let assignee: number | null | undefined;
        if (body.assigneeId !== undefined) {
          assignee = body.assigneeId === null ? null : rawAccount(body.assigneeId);
          if (assignee !== null) {
            const mod = await client.query("SELECT 1 FROM public.accounts WHERE id=$1 AND role='moderator'",[assignee]);
            required(mod.rowCount,"Модератор недоступен.",404);
          }
        }
        required(assignee !== undefined || typeof body.urgent === "boolean");
        await client.query(`INSERT INTO public.moderation_cases (kind,target_id,assignee_id,urgent)
          VALUES ($1,$2,$3,coalesce($4,false)) ON CONFLICT (kind,target_id) DO UPDATE SET
          assignee_id=CASE WHEN $5 THEN EXCLUDED.assignee_id ELSE moderation_cases.assignee_id END,
          urgent=coalesce($4,moderation_cases.urgent)`,[kind,target,assignee ?? null,typeof body.urgent === "boolean" ? body.urgent : null,assignee !== undefined]);
        return {};
      }
      case "reportUser":
      case "dismissAccountReports": {
        const peer = await otherAccount(client,actor,body.userId);
        await lockModerationCase(client,"account",peer);
        if (body.action === "reportUser") {
          await client.query("INSERT INTO public.reports (reporter_id,target_account_id,reason) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
            [actor.id,peer,clean(body.reason,200)]);
        } else {
          assureModerator(actor);
          const submitted = await oldestReport(client,"target_account_id",peer);
          required(submitted,"Жалобы уже рассмотрены.",409);
          await logDecision(client,actor,"account",peer,"dismiss",clean(body.reason,300),submitted,peer,null);
          await client.query("DELETE FROM public.reports WHERE target_account_id=$1",[peer]);
        }
        return {};
      }
      case "profile": {
        const values = [body.coverUrl, body.linkUrl].map((value) => {
          const url = clean(value,400,true);
          if (!url) return null;
          let parsed: URL;
          try { parsed = new URL(url); } catch { throw new SocialError("Укажите корректную HTTPS-ссылку."); }
          required(parsed.protocol === "https:" && !parsed.username && !parsed.password, "Укажите корректную HTTPS-ссылку.");
          return parsed.href;
        });
        const pinned = body.pinnedPostId ? integer(body.pinnedPostId) : null;
        if (pinned) {
          const {rowCount} = await client.query("SELECT 1 FROM public.posts WHERE id=$1 AND author_id=$2 AND revealed_at IS NOT NULL",[pinned,actor.id]);
          required(rowCount,"Можно закрепить только свой раскрытый пост.");
        }
        await client.query(`
          INSERT INTO public.profile_details VALUES ($1,$2,$3,$4)
          ON CONFLICT(account_id) DO UPDATE SET cover_url=$2,link_url=$3,pinned_post_id=$4
        `,[actor.id,...values,pinned]);
        return {};
      }
      default: throw new SocialError("Неизвестное действие.");
    }
  });
}
