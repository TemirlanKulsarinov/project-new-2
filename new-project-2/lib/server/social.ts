import type { PoolClient } from "pg";
import type { NextRequest } from "next/server";
import { database, getAccountId, profileIdOffset, SESSION_COOKIE } from "@/lib/server/accounts";
import type { SocialSnapshot, SocialStats } from "@/lib/social";

export class SocialError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export type SocialActor = { id: number; moderator: boolean };

export async function socialActor(request: NextRequest, allowBanned = false): Promise<SocialActor> {
  const id = await getAccountId(request.cookies.get(SESSION_COOKIE)?.value);
  if (id === undefined) throw new SocialError("Войдите в аккаунт.", 401);
  const { rows } = await database().query("SELECT role FROM public.accounts WHERE id = $1", [id]);
  if (!rows.length) throw new SocialError("Войдите в аккаунт.", 401);
  const ban = !allowBanned && await activeRestriction(database(), id, ["ban"]);
  if (ban) throw new SocialError(`Аккаунт заблокирован${ban.ends_at ? ` до ${ban.ends_at.toISOString().replace("T", " ").slice(0, 16)} UTC` : ""}. Причина: ${ban.reason}`, 403);
  return { id, moderator: rows[0].role === "moderator" };
}

export async function activeRestriction(client: Pick<PoolClient, "query">, id: number, kinds: string[]) {
  const { rows } = await client.query<{reason: string; ends_at: Date | null}>(`
    SELECT reason,ends_at FROM public.account_restrictions
    WHERE account_id=$1 AND kind=ANY($2::text[]) AND lifted_at IS NULL AND (ends_at IS NULL OR ends_at > now())
    ORDER BY ends_at DESC NULLS FIRST LIMIT 1
  `, [id,kinds]);
  return rows[0];
}

export async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function revealDuePosts(client: PoolClient) {
  await client.query(`
    WITH opened AS (
      UPDATE public.posts SET revealed_at = now()
      WHERE reveal_mode = 'time' AND revealed_at IS NULL AND reveal_at <= now()
      RETURNING id, author_id, title
    )
    INSERT INTO public.notifications (account_id, post_id, kind, detail)
    SELECT author_id, id, 'reveal', title FROM opened
    UNION
    SELECT account_id, opened.id, 'reveal', opened.title FROM opened
    JOIN public.post_interactions ON post_id = opened.id AND kind = 'watch'
  `);
}

const offset = profileIdOffset;
const ms = (expression: string) => `(extract(epoch FROM ${expression}) * 1000)::double precision`;
const empty = "'[]'::jsonb";
const mediaFields = `'id', f.id, 'mimeType', f.mime_type, 'size', f.bytes, 'remote', true`;

export async function socialSnapshot(actor: SocialActor): Promise<SocialSnapshot> {
  return transaction(async (client) => {
    await revealDuePosts(client);
    const { rows: [snapshot] } = await client.query<SocialSnapshot>(`
      WITH blocks AS (
        SELECT CASE WHEN source_id = $1 THEN target_id ELSE source_id END AS peer
        FROM public.relationships WHERE kind = 'block' AND (source_id = $1 OR target_id = $1)
      ), visible AS (
        SELECT p.* FROM public.posts p WHERE $2 OR p.author_id NOT IN (SELECT peer FROM blocks)
      ), post_rows AS (
        SELECT p.id, CASE WHEN p.revealed_at IS NOT NULL OR p.author_id = $1 OR $2
          THEN p.author_id + ${offset} ELSE 0 END AS "userId",
          p.title, p.body, p.tags, p.afterword,
          CASE WHEN p.poll_options IS NOT NULL THEN jsonb_build_object(
            'question', p.poll_question, 'options', p.poll_options,
            'choice', (SELECT choice FROM public.poll_votes WHERE post_id=p.id AND account_id=$1),
            'votes', ARRAY(SELECT count(v.account_id)::int FROM generate_series(0,cardinality(p.poll_options)-1) x(choice)
              LEFT JOIN public.poll_votes v ON v.post_id=p.id AND v.choice=x.choice GROUP BY x.choice ORDER BY x.choice)
          ) END AS poll, ${ms("p.created_at")} AS "createdAt",
          p.revealed_at IS NULL AS "isAnonymous", p.reveal_mode AS "revealMode",
          ${ms("p.reveal_at")} AS "revealAt", ${ms("p.revealed_at")} AS "revealedAt",
          COALESCE(p.reveal_likes, 0) AS "revealLikes",
          (p.deletion_requested_at IS NOT NULL AND ($2 OR p.author_id = $1)) AS "deletionRequested",
          (SELECT count(*)::int FROM public.post_interactions i WHERE i.post_id = p.id AND i.kind = 'like') AS likes,
          ARRAY(SELECT i.account_id + ${offset} FROM public.post_interactions i
            WHERE i.post_id = p.id AND i.kind = 'like' AND i.account_id = $1) AS "likedBy",
          ARRAY(SELECT i.account_id + ${offset} FROM public.post_interactions i
            WHERE i.post_id = p.id AND i.kind = 'repost'
              AND (p.revealed_at IS NOT NULL OR i.account_id <> p.author_id OR i.account_id = $1)) AS "repostedBy",
          COALESCE((SELECT jsonb_agg(jsonb_build_object('userId', r.reporter_id + ${offset}, 'reason', r.reason, 'createdAt', ${ms("r.created_at")}))
            FROM public.reports r WHERE r.post_id = p.id AND ($2 OR r.reporter_id = $1)), ${empty}) AS reports,
          COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'parentId', c.parent_id,
            'userId', CASE WHEN p.revealed_at IS NULL AND c.author_id = p.author_id AND c.author_id <> $1 AND NOT $2
              THEN 0 ELSE c.author_id + ${offset} END,
            'text', c.text, 'createdAt', ${ms("c.created_at")}, 'reports', COALESCE((
              SELECT jsonb_agg(jsonb_build_object('userId', r.reporter_id + ${offset}, 'reason', r.reason, 'createdAt', ${ms("r.created_at")}))
              FROM public.reports r WHERE r.comment_id = c.id AND ($2 OR r.reporter_id = $1)
            ), ${empty})) ORDER BY c.id)
            FROM public.comments c WHERE c.post_id = p.id AND ($2 OR c.author_id NOT IN (SELECT peer FROM blocks))), ${empty}) AS comments,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(${mediaFields}, 'kind', split_part(f.mime_type,'/',1),
            'name', CASE WHEN p.revealed_at IS NULL AND p.author_id <> $1 AND NOT $2 THEN 'Вложение' ELSE f.name END)
            ORDER BY f.created_at, f.id) FROM public.social_media f WHERE f.post_id=p.id AND f.ready), ${empty}) AS media
        FROM visible p
      ), message_rows AS (
        SELECT m.id, m.sender_id + ${offset} AS "fromUserId", m.recipient_id + ${offset} AS "toUserId",
          m.text, m.forwarded, ${ms("m.created_at")} AS "createdAt", ${ms("m.edited_at")} AS "editedAt",
          ${ms("m.read_at")} AS "readAt", m.reply_id AS "replyToId", m.reactions,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(${mediaFields}, 'name', f.name) ORDER BY f.created_at, f.id)
            FROM public.social_media f WHERE f.ready AND (f.message_id=m.id OR EXISTS (SELECT 1 FROM public.forwarded_media x WHERE x.message_id=m.id AND x.media_id=f.id))), ${empty}) AS attachments
        FROM public.messages m WHERE m.sender_id=$1 OR m.recipient_id=$1
      ), prefs AS (
        SELECT disabled,muted_posts FROM public.notification_preferences WHERE account_id=$1
      ), recent_notifications AS (
        SELECT n.id, $1 + ${offset} AS "userId", n.kind AS type, n.post_id AS "postId", n.comment_id AS "commentId",
          CASE WHEN p.revealed_at IS NULL AND n.from_account_id = p.author_id AND NOT $2 THEN NULL
            ELSE n.from_account_id + ${offset} END AS "fromUserId",
          n.detail, ${ms("n.created_at")} AS "createdAt", n.read_at IS NOT NULL AS read
        FROM public.notifications n LEFT JOIN visible p ON p.id=n.post_id
        WHERE n.account_id=$1 AND (n.post_id IS NULL OR p.id IS NOT NULL)
          AND (n.from_account_id IS NULL OR n.from_account_id NOT IN (SELECT peer FROM blocks))
          AND NOT EXISTS (SELECT 1 FROM prefs WHERE n.kind=ANY(disabled) OR
            (n.kind IN ('reveal','comment','mention') AND n.post_id=ANY(muted_posts)))
        ORDER BY n.id DESC LIMIT 100
      ), recent_decisions AS (
        SELECT id, target_kind AS "targetKind", target_id AS "targetId", decision, reason, ${ms("created_at")} AS "createdAt"
        FROM public.moderation_log WHERE $2 ORDER BY id DESC LIMIT 50
      )
      SELECT
        COALESCE((SELECT jsonb_agg(jsonb_build_object('kind',kind,'targetId',target_id + CASE WHEN kind='account' THEN ${offset} ELSE 0 END,
          'assigneeId',assignee_id + ${offset},'urgent',urgent)) FROM public.moderation_cases WHERE $2), ${empty}) AS "moderationCases",
        ARRAY(SELECT post_id FROM public.hidden_feed_posts WHERE account_id=$1) AS "hiddenPosts",
        ARRAY(SELECT tag FROM public.deprioritized_tags WHERE account_id=$1) AS "downrankedTags",
        COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id DESC) FROM (
          SELECT e.id,e.post_id AS "postId",e.comment_id AS "commentId",e.title,e.body,e.reason,
            ${ms("e.created_at")} AS "createdAt",EXISTS(SELECT 1 FROM public.reports r WHERE r.id=e.id) AS open
          FROM public.report_snapshots e WHERE $2 ORDER BY e.id DESC LIMIT 100
        ) s), ${empty}) AS "reportSnapshots",
        COALESCE((SELECT jsonb_build_object('disabled',disabled,'mutedPosts',muted_posts) FROM prefs),
          '{"disabled":[],"mutedPosts":[]}'::jsonb) AS preferences,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id',r.id,'userId',r.account_id + ${offset},'kind',r.kind,'reason',r.reason,
          'createdAt',${ms("r.created_at")},'endsAt',${ms("r.ends_at")},'liftedAt',${ms("r.lifted_at")}) ORDER BY r.id DESC)
          FROM public.account_restrictions r WHERE $2 OR r.account_id=$1), ${empty}) AS restrictions,
        COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id DESC) FROM post_rows p), ${empty}) AS posts,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id + ${offset}, 'username',username, 'firstName',first_name,
          'lastName',last_name, 'bio',bio, 'role',role)) FROM public.accounts), ${empty}) AS directory,
        COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) FROM message_rows m), ${empty}) AS messages,
        COALESCE((SELECT jsonb_agg(to_jsonb(n) ORDER BY n.id DESC) FROM recent_notifications n), ${empty}) AS notifications,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('reporterId', reporter_id + ${offset}, 'targetUserId', target_account_id + ${offset},
          'reason', reason, 'createdAt', ${ms("created_at")})) FROM public.reports WHERE target_account_id IS NOT NULL
          AND ($2 OR reporter_id=$1)), ${empty}) AS "accountReports",
        ARRAY(SELECT post_id FROM public.post_interactions WHERE account_id=$1 AND kind='bookmark' ORDER BY created_at DESC) AS bookmarks,
        ARRAY(SELECT post_id FROM public.post_interactions WHERE account_id=$1 AND kind='watch') AS watching,
        ARRAY(SELECT target_id + ${offset} FROM public.relationships WHERE source_id=$1 AND kind='follow') AS following,
        ARRAY(SELECT target_id + ${offset} FROM public.relationships WHERE source_id=$1 AND kind='block') AS blocked,
        ARRAY(SELECT source_id + ${offset} FROM public.relationships WHERE target_id=$1 AND kind='block') AS "blockedBy",
        ARRAY(SELECT tag FROM public.tag_subscriptions WHERE account_id=$1 ORDER BY tag) AS tags,
        COALESCE((SELECT jsonb_object_agg(target_id + ${offset}, count) FROM (
          SELECT target_id, count(*)::int FROM public.relationships WHERE kind='follow' GROUP BY target_id
        ) totals), '{}'::jsonb) AS "followerCounts",
        COALESCE((SELECT jsonb_object_agg(source_id + ${offset}, count) FROM (
          SELECT source_id, count(*)::int FROM public.relationships WHERE kind='follow' GROUP BY source_id
        ) totals), '{}'::jsonb) AS "followingCounts",
        COALESCE((SELECT jsonb_object_agg(account_id + ${offset}, jsonb_strip_nulls(jsonb_build_object(
          'coverUrl', cover_url, 'linkUrl', link_url, 'pinnedPostId', pinned_post_id
        ))) FROM public.profile_details), '{}'::jsonb) AS profiles,
        COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id DESC) FROM recent_decisions m), ${empty}) AS "moderationLog"
    `, [actor.id, actor.moderator]);
    return snapshot;
  });
}

export async function socialStats(actor: SocialActor, days: number): Promise<SocialStats> {
  if (!actor.moderator) throw new SocialError("Только для модераторов.", 403);
  if (![1, 7, 30].includes(days)) throw new SocialError("Неверный период.");
  const { rows: [stats] } = await database().query<SocialStats>(`
    WITH period AS (SELECT now() - ($1::int * interval '1 day') AS start)
    SELECT
      (SELECT count(*)::int FROM public.accounts, period WHERE registered_at >= start) AS registrations,
      (SELECT count(DISTINCT author_id)::int FROM public.posts, period WHERE created_at >= start) AS "activeAuthors",
      (SELECT count(*)::int FROM public.posts, period WHERE revealed_at >= start AND reveal_mode <> 'public') AS revealed,
      count(*)::int AS handled,
      round(avg(extract(epoch FROM (created_at - submitted_at)) / 60))::int AS "averageReviewMinutes"
    FROM public.moderation_log, period WHERE created_at >= start
  `, [days]);
  return stats;
}
