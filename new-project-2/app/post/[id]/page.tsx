"use client";
import React, { useContext, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AppContext, POST_EDIT_WINDOW_MS } from "@/context/AppContext";
import PostRevealEffect, { RevealBadge } from "@/components/PostRevealEffect";
import Avatar from "@/components/Avatar";
import VerifiedBadge from "@/components/VerifiedBadge";
import ModeratorBadge from "@/components/ModeratorBadge";
import LikeButton from "@/components/LikeButton";
import BookmarkButton from "@/components/BookmarkButton";
import RepostButton from "@/components/RepostButton";
import PostAfterword from "@/components/PostAfterword";
import PostMediaGallery from "@/components/PostMediaGallery";
import PostPoll from "@/components/PostPoll";
import PostTags from "@/components/PostTags";
import RevealSubscription from "@/components/RevealSubscription";
import TimeAgo from "@/components/TimeAgo";
import BackBar from "@/components/BackBar";
import ReportDialog from "@/components/ReportDialog";
import PostEditor from "@/components/PostEditor";
import PostSkeleton from "@/components/PostSkeleton";
import { cardClass, inputClass, ghostBtn } from "@/lib/ui";
import { plural } from "@/lib/format";

type ReportTarget = { type: "post" } | { type: "comment"; commentId: number } | null;

// Страница поста (адрес /post/123): текст, действия, комментарии
export default function PostPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const review = useSearchParams().get("review") === "1";
  const {
    ready, posts, users, reveal, currentUser, isModerator, deletePost, addComment, deleteComment,
    reportPost, reportComment, pushToast, preferences, mutePost, blockedUserIds, blockedByUserIds,
  } = useContext(AppContext);

  const [commentText, setCommentText] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [replyTo, setReplyTo] = useState<number>();
  const [commentSort, setCommentSort] = useState<"new" | "old" | "discussion">("new");
  const [collapsed, setCollapsed] = useState<number[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget>(null);

  const post = posts.find((item) => String(item.id) === params.id);
  const createdAt = post?.createdAt;
  const [elapsedSinceCreation, setElapsedSinceCreation] = useState<number | null>(null);

  useEffect(() => {
    if (createdAt === undefined) return;
    const remaining = Math.max(0, createdAt + POST_EDIT_WINDOW_MS - Date.now());
    const timer = window.setTimeout(() => setElapsedSinceCreation(createdAt), remaining);
    return () => window.clearTimeout(timer);
  }, [createdAt]);

  if (!ready) {
    return (
      <div className={cardClass}>
        <BackBar />
        <PostSkeleton />
        <PostSkeleton />
      </div>
    );
  }

  if (!post) {
    return (
      <div className={`${cardClass} p-10 text-center`}>
        <h1 className="text-xl font-black text-black dark:text-white mb-2">Пост не найден</h1>
        <p className="text-sm text-gray-500 dark:text-neutral-400 mb-6">Возможно, его удалили или ссылка неверная.</p>
        <Link href="/" className="inline-block bg-black dark:bg-white text-white dark:text-black px-6 py-2 rounded-full text-sm font-bold">
          В ленту
        </Link>
      </div>
    );
  }

  const author = users[post.userId];
  if (!isModerator && (blockedUserIds.includes(post.userId) || blockedByUserIds.includes(post.userId))) {
    return (
      <div className={`${cardClass} p-10 text-center`}>
        <h1 className="mb-2 text-xl font-black text-black dark:text-white">Публикация недоступна</h1>
        <p className="mb-6 text-sm text-gray-500 dark:text-neutral-400">Автор публикации заблокирован или ограничил вам доступ.</p>
        <Link href="/" className="inline-block rounded-full bg-black px-6 py-2 text-sm font-bold text-white dark:bg-white dark:text-black">
          В ленту
        </Link>
      </div>
    );
  }
  const visibleComments = post.comments.filter(
    (comment) =>
      isModerator ||
      (!blockedUserIds.includes(comment.userId) && !blockedByUserIds.includes(comment.userId))
  );
  const isOwn = post.userId === currentUser.id;
  const isModerating = isModerator && (review || post.deletionRequested || post.reports.length > 0 ||
    post.comments.some((comment) => comment.reports.length > 0));
  const commentIds = new Set(visibleComments.map(({id}) => id));
  const groups = new Map<number | null, typeof visibleComments>();
  for (const comment of visibleComments) {
    const parent = comment.parentId && commentIds.has(comment.parentId) ? comment.parentId : null;
    const siblings = groups.get(parent) ?? [];
    siblings.push(comment);
    groups.set(parent,siblings);
  }
  for (const siblings of groups.values()) {
    siblings.sort((a,b) => {
      if (commentSort === "old") return a.createdAt-b.createdAt;
      if (commentSort === "discussion") {
        const difference = (groups.get(b.id)?.length ?? 0) - (groups.get(a.id)?.length ?? 0);
        if (difference) return difference;
      }
      return b.createdAt-a.createdAt;
    });
  }
  const orderedComments: {comment: typeof visibleComments[number]; depth: number}[] = [];
  const stack = (groups.get(null) ?? []).map((comment) => ({comment,depth:0})).reverse();
  while (stack.length) {
    const entry = stack.pop()!;
    orderedComments.push(entry);
    if (collapsed.includes(entry.comment.id)) continue;
    const children = groups.get(entry.comment.id) ?? [];
    for (let index=children.length-1;index>=0;index--) stack.push({comment:children[index],depth:entry.depth+1});
  }
  const isAnon = post.isAnonymous;
  const revealStyle = !isAnon && reveal?.postId === post.id ? reveal.style : undefined;
  const canDelete = isOwn || isModerator;
  const needsApproval = isOwn && elapsedSinceCreation === post.createdAt;
  const deleteAction = isOwn && post.deletionRequested ? (
    <span role="status" className="px-3 py-1.5 text-sm text-gray-500 dark:text-neutral-400">
      Запрос на удаление на рассмотрении
    </span>
  ) : canDelete && (confirmDelete ? (
    <span className="flex items-center gap-1">
      <button
        onClick={async () => {
          const reason = isOwn ? undefined : window.prompt("Причина удаления поста")?.trim();
          if (!isOwn && !reason) return;
          if (await deletePost(post.id, reason) === "deleted") router.push("/");
          setConfirmDelete(false);
        }}
        className="text-sm font-bold px-3 py-1.5 rounded-lg bg-red-500 text-white"
      >
        {needsApproval ? "Отправить запрос" : "Да, удалить"}
      </button>
      <button onClick={() => setConfirmDelete(false)} className={ghostBtn}>Отмена</button>
    </span>
  ) : (
    <button onClick={() => setConfirmDelete(true)} className="text-sm font-semibold px-3 py-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20">
      {needsApproval ? "Запросить удаление" : isOwn ? "Удалить" : "Удалить как модератор"}
    </button>
  ));
  const alreadyReported = post.reports.some((r) => r.userId === currentUser.id);

  const submitComment = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!commentText.trim() || sendingComment) return;
    setSendingComment(true);
    if (await addComment(post.id, commentText, replyTo)) {
      setCommentText("");
      setReplyTo(undefined);
    }
    setSendingComment(false);
  };

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      pushToast("Ссылка на пост скопирована");
    } catch {
      pushToast("Не удалось скопировать ссылку");
    }
  };

  return (
    <div className={cardClass}>
      <BackBar />

      <div data-reveal-style={revealStyle} className={`p-5 border-b border-gray-200 dark:border-neutral-800 ${revealStyle ? "post-reveal-active" : ""}`}>
        {revealStyle && <PostRevealEffect style={revealStyle} />}
        {/* Автор */}
        <div className="flex items-center gap-3 mb-4">
          {isAnon ? (
            <div className="w-11 h-11 rounded-full bg-gray-200 dark:bg-neutral-800 flex items-center justify-center text-gray-500 dark:text-gray-400 font-bold border border-gray-300 dark:border-neutral-700 shadow-inner">?</div>
          ) : (
            <Link href={`/u/${author.username}`} aria-label={`Профиль ${author.username}`} className="post-reveal-avatar">
              <Avatar src={author.image} sizeClass="w-11 h-11" />
            </Link>
          )}
          <div className="min-w-0">
            <div className="font-bold text-black dark:text-white flex items-center gap-1 flex-wrap">
              {isAnon ? (
                <span className="text-gray-500 dark:text-gray-400">Анонимный автор</span>
              ) : (
                <Link href={`/u/${author.username}`} className="hover:underline">{author.username}</Link>
              )}
              {!isAnon && author.verified && <VerifiedBadge />}
              {revealStyle && <RevealBadge />}
            </div>
            <TimeAgo ts={post.createdAt} className="text-xs text-gray-500 dark:text-neutral-400" />
          </div>
        </div>

        {isModerator && isAnon && !isOwn && (
          <div className="mb-4 text-sm text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/60 rounded-xl p-3">
            Пост анонимный. Автор:{" "}
            <Link href={`/u/${author.username}`} className="font-bold underline">@{author.username}</Link>{" "}
            (видно только модератору)
          </div>
        )}

        <h1 className="text-xl font-bold text-black dark:text-white mb-1 break-words">{post.title}</h1>
        <p className="text-[15px] text-gray-800 dark:text-gray-200 leading-relaxed whitespace-pre-wrap break-words">{post.body}</p>
        <PostMediaGallery media={post.media} />
        <PostAfterword post={post} />
        <PostPoll post={post} />
        <PostTags post={post} />

        {isAnon && post.revealAt && <p className="mt-3 text-sm font-semibold text-purple-700 dark:text-purple-300">
          Автор раскроется {new Date(post.revealAt).toLocaleString("ru-RU")}.
        </p>}
        {isAnon && post.revealMode === "likes" && (
          <div className="mt-4">
            <div className="h-1.5 max-w-xs rounded-full bg-purple-100 dark:bg-purple-900/30 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-purple-500 to-fuchsia-500 transition-all duration-500"
                style={{ width: `${Math.min(100, Math.round((post.likes / post.revealLikes) * 100))}%` }}
              />
            </div>
            <p className="mt-2 text-xs font-semibold text-purple-700 dark:text-purple-400">
              Автор раскроется после {post.revealLikes} {plural(post.revealLikes, ["лайка", "лайков", "лайков"])}.
            </p>
          </div>
        )}

        {isModerator && post.reports.length > 0 && (
          <p className="mt-3 text-xs font-semibold text-red-700 dark:text-red-400">
            Жалоб на пост: {post.reports.length}. Разобрать их можно в панели модерации.
          </p>
        )}

        {/* Действия */}
        <div className="mt-4 flex items-center gap-4 flex-wrap">
          <LikeButton post={post} />
          <BookmarkButton post={post} />
          <RepostButton post={post} />
          <RevealSubscription post={post} />
          <button type="button" className={ghostBtn} onClick={() => mutePost(post.id,!preferences.mutedPosts.includes(post.id))}
            aria-pressed={preferences.mutedPosts.includes(post.id)}>
            {preferences.mutedPosts.includes(post.id) ? "Включить уведомления поста" : "Отключить уведомления поста"}
          </button>
          <button
            onClick={share}
            aria-label="Скопировать ссылку"
            title="Скопировать ссылку"
            className="text-gray-500 dark:text-neutral-400 hover:text-sky-500 transition-colors"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7" />
              <path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7" />
            </svg>
          </button>
          <span className="text-sm text-gray-500 dark:text-neutral-400">
            {visibleComments.length} {plural(visibleComments.length, ["комментарий", "комментария", "комментариев"])}
          </span>

          <div className="ml-auto flex items-center gap-1 flex-wrap justify-end has-[form]:w-full">
            {!isOwn && !isModerating && (
              <button
                onClick={() => setReportTarget({ type: "post" })}
                disabled={alreadyReported}
                className={`${ghostBtn} disabled:opacity-60 disabled:cursor-default`}
              >
                {alreadyReported ? "Жалоба отправлена" : "Пожаловаться"}
              </button>
            )}
            {isOwn ? <PostEditor key={post.id} post={post}>{deleteAction}</PostEditor> : deleteAction}
          </div>
        </div>
      </div>

      {/* Комментарии */}
      <div className="flex items-center justify-between gap-2 px-5 pt-4">
        <h2 className="text-lg font-bold">Комментарии</h2>
        <select aria-label="Сортировка комментариев" value={commentSort}
          onChange={(event) => setCommentSort(event.target.value as "new" | "old" | "discussion")}
          className="rounded-lg bg-gray-100 p-2 text-sm dark:bg-neutral-900">
          <option value="new">Сначала новые</option><option value="old">Сначала старые</option>
          <option value="discussion">По числу ответов</option>
        </select>
      </div>
      <div className="py-2">
        {visibleComments.length === 0 && (
          <p className="text-center text-sm text-gray-500 dark:text-neutral-500 py-8">Комментариев пока нет. Напишите первым.</p>
        )}
        {orderedComments.map(({comment: c, depth}) => {
          const cu = users[c.userId];
          const canRemove = c.userId === currentUser.id || isModerator || isOwn;
          const canReport = !isModerating && c.userId !== currentUser.id;
          const hasReplies = !!groups.get(c.id)?.length;
          const reported = c.reports.some((r) => r.userId === currentUser.id);
          return (
            <div key={c.id} id={`comment-${c.id}`} style={{paddingInlineStart: 20 + Math.min(depth, 3) * 16}} className="px-5 py-3 flex gap-3">
              {cu ? <Link href={`/u/${cu.username}`} aria-label={`Профиль ${cu.username}`} className="flex-shrink-0">
                <Avatar src={cu.image} sizeClass="w-9 h-9" />
              </Link> : <Avatar src="" sizeClass="w-9 h-9" />}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  {cu ? <Link href={`/u/${cu.username}`} className="text-sm font-bold text-black dark:text-white hover:underline flex items-center gap-1">
                    {cu.username}
                    {cu.verified && <VerifiedBadge className="w-3.5 h-3.5" />}
                  </Link> : <span className="text-sm font-bold">Анонимный автор</span>}
                  {cu?.role === "moderator" && <ModeratorBadge />}
                  <TimeAgo ts={c.createdAt} className="text-xs text-gray-400 dark:text-neutral-500" />
                  {isModerator && c.reports.length > 0 && (
                    <span className="text-xs font-semibold text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-900/30 px-2 py-0.5 rounded-full border border-red-200 dark:border-red-800/60">
                      Жалоб: {c.reports.length}
                    </span>
                  )}
                </div>
                <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap break-words mt-0.5">{c.text}</p>
                <div className="flex flex-wrap gap-3 mt-1">
                  <button type="button" className="text-xs text-purple-600 dark:text-purple-300" onClick={() => setReplyTo(c.id)}>Ответить</button>
                  {hasReplies && <button type="button" aria-expanded={!collapsed.includes(c.id)}
                    className="text-xs text-gray-500" onClick={() => setCollapsed((previous) => previous.includes(c.id)
                      ? previous.filter((id) => id !== c.id) : [...previous, c.id])}>
                    {collapsed.includes(c.id) ? "Показать ответы" : "Свернуть ответы"}
                  </button>}
                  {canReport && (
                    <button
                      onClick={() => setReportTarget({ type: "comment", commentId: c.id })}
                      disabled={reported}
                      className="text-xs text-gray-400 hover:text-amber-600 dark:hover:text-amber-400 transition-colors disabled:hover:text-gray-400 disabled:cursor-default"
                    >
                      {reported ? "Жалоба отправлена" : "Пожаловаться"}
                    </button>
                  )}
                  {canRemove && (
                    <button
                      onClick={() => {
                        const asModerator = isModerator && !isOwn && c.userId !== currentUser.id;
                        const reason = asModerator ? window.prompt("Причина удаления комментария")?.trim() : undefined;
                        if (!asModerator || reason) deleteComment(post.id, c.id, reason);
                      }}
                      className="text-xs text-gray-400 hover:text-red-500 transition-colors"
                    >
                      Удалить
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Поле комментария */}
      <form onSubmit={submitComment} className="border-t border-gray-100 dark:border-neutral-800 p-4 flex gap-3 items-end">
        <Avatar src={currentUser.image} sizeClass="w-9 h-9" className="mb-1" />
        <div className="flex-1 min-w-0">
          {replyTo !== undefined && <div className="mb-2 flex items-center justify-between gap-2 text-xs">
            <a href={`#comment-${replyTo}`}>Ответ на комментарий</a>
            <button type="button" onClick={() => setReplyTo(undefined)}>Отменить ответ</button>
          </div>}
          <textarea
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submitComment();
              }
            }}
            placeholder={`Комментарий от @${currentUser.username}`}
            maxLength={300}
            rows={2}
            className={`${inputClass} resize-none text-sm`}
          />
          <div className="text-[11px] text-gray-400 dark:text-neutral-500 mt-1">
            Enter — отправить, Shift+Enter — новая строка · {commentText.length}/300
          </div>
        </div>
        <button
          type="submit"
          disabled={!commentText.trim() || sendingComment}
          className="mb-5 bg-black dark:bg-white text-white dark:text-black px-5 py-2 rounded-full text-sm font-bold disabled:opacity-40 transition-opacity"
        >
          Отправить
        </button>
      </form>

      {reportTarget && !isModerating && (
        <ReportDialog
          title={reportTarget.type === "post" ? "Пожаловаться на пост" : "Пожаловаться на комментарий"}
          onClose={() => setReportTarget(null)}
          onSubmit={(reason) => {
            if (reportTarget.type === "post") reportPost(post.id, reason);
            else reportComment(post.id, reportTarget.commentId, reason);
            setReportTarget(null);
          }}
        />
      )}
    </div>
  );
}
