"use client";
import React, { useCallback, useContext, useId, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { AppContext, AppNotification } from "@/context/AppContext";
import Avatar from "@/components/Avatar";
import TimeAgo from "@/components/TimeAgo";
import { restrictionLabels } from "@/lib/social";
import { useDismiss } from "@/lib/useModal";

export default function NotificationsBell() {
  const { notifications, unreadCount, users, posts, restrictions, markNotificationsRead } = useContext(AppContext);
  const [open, setOpen] = useState(false);
  const [selected,setSelected] = useState<AppNotification | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const bell = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const detailId = useId();
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current;
    if (selected && node && !node.open) node.showModal();
  },[selected]);
  const closeDetail = () => dialog.current?.close();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref);

  const groupMention = (n: AppNotification) => (n.type === "mention" || n.type === "message") ? /^group:(\d+)$/.exec(n.detail ?? "")?.[1] : undefined;

  const describe = (n: AppNotification) => {
    const post = posts.find((p) => p.id === n.postId);
    const name = post?.title ?? (n.type === "reveal" ? n.detail : undefined);
    const title = name ? ` «${name}»` : "";
    const from = n.fromUserId ? users[n.fromUserId]?.username : undefined;
    if (n.type === "reveal") return `Автор поста${title} раскрыт.`;
    if (n.type === "moderation") return n.detail ?? "Модератор рассмотрел жалобу.";
    if (groupMention(n)) return n.type === "message" ? "Новое сообщение в группе." : `@${from ?? "участник"} упомянул вас или ответил в группе.`;
    if (n.type === "message") return from ? `Новое сообщение от @${from}.` : "Новое сообщение.";
    if (n.type === "mention") return `@${from ?? "автор"} упомянул вас в комментарии${title}.`;
    if (n.type === "comment") return `@${from ?? "кто-то"} оставил комментарий к вашему посту${title}.`;
    const what = n.commentId ? "комментарий в посте" : "пост";
    return `Жалоба на ${what}${title}${from ? ` от @${from}` : ""}.`;
  };

  const dot: Record<AppNotification["type"], string> = {
    reveal: "bg-purple-500",
    comment: "bg-sky-500",
    report: "bg-red-500",
    moderation: "bg-amber-500",
    mention: "bg-sky-500",
    message: "bg-violet-500",
  };

  const titles: Record<AppNotification["type"],string> = {
    moderation:"Решение модерации", reveal:"Автор раскрыт", comment:"Новый комментарий",
    report:"Жалоба", mention:"Упоминание или ответ", message:"Новое сообщение",
  };
  const reasonSeparator = ". Причина: ";
  const reasonAt = selected?.type === "moderation" ? selected.detail?.indexOf(reasonSeparator) ?? -1 : -1;
  const decision = selected && reasonAt >= 0 ? selected.detail?.slice(0,reasonAt) : undefined;
  const reason = selected && reasonAt >= 0 ? selected.detail?.slice(reasonAt+reasonSeparator.length) : undefined;
  const restrictionKind = Object.entries(restrictionLabels).find(([,label]) => label === decision)?.[0];
  const restriction = selected && restrictionKind ? restrictions.find(item =>
    item.kind === restrictionKind && item.reason === reason && Math.abs(item.createdAt-selected.createdAt)<1000) : undefined;
  const post = selected && posts.find(item => item.id === selected.postId);
  const reveal = selected?.type === "reveal";
  const postTitle = post?.title ?? (reveal ? selected?.detail : undefined);
  const author = reveal && post && !post.isAnonymous ? users[post.userId] : undefined;
  const relatedComment = selected?.commentId && post ? post.comments.find(comment => comment.id === selected.commentId) : undefined;
  const group = selected && groupMention(selected);
  const sender = selected?.fromUserId ? users[selected.fromUserId] : undefined;
  const postLink = selected && post
    ? `/post/${post.id}${selected.type === "report" ? "?review=1" : ""}${relatedComment ? `#comment-${relatedComment.id}` : ""}`
    : null;
  const action = postLink ? {href:postLink,label:"Открыть пост"}
    : group ? {href:`/messages/group/${group}`,label:"Открыть переписку"}
    : selected?.type === "message" && sender ? {href:`/messages/${sender.username}`,label:"Открыть переписку"}
    : restrictionKind ? {href:"/appeals",label:"Ограничения и апелляции"}
    : null;

  return (
    <div className="relative" ref={ref}>
      <button
        ref={bell}
        onClick={() => setOpen((o) => !o)}
        aria-label={unreadCount ? `Уведомления: ${unreadCount} новых` : "Уведомления"}
        aria-haspopup="menu"
        aria-expanded={open}
        className="glass-icon relative"
      >
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 01-3.4 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute top-1 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center border-2 border-white dark:border-black">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="account-menu absolute -right-8 sm:right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
          <div className="px-4 py-3 flex items-center justify-between border-b border-gray-100 dark:border-neutral-800">
            <h2 className="font-bold text-black dark:text-white">Уведомления</h2>
            <Link href="/settings#notifications" onClick={close} className="text-xs text-purple-600 dark:text-purple-300">Настроить</Link>
            {unreadCount > 0 && (
              <button onClick={() => markNotificationsRead()} className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline">
                Прочитать все
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {notifications.length === 0 && (
              <li className="px-4 py-10 text-center text-sm text-gray-500 dark:text-neutral-500">
                Пока ничего нет. Здесь появятся комментарии и раскрытия ваших постов.
              </li>
            )}
            {notifications.slice(0, 30).map((n) => (
              <li key={n.id}>
                <button
                  aria-haspopup="dialog"
                  onClick={() => {
                    markNotificationsRead(n.id);
                    setOpen(false);
                    setSelected(n);
                  }}
                  className={`w-full text-left px-4 py-3 flex gap-3 items-start hover:bg-gray-50 dark:hover:bg-neutral-800 transition ${n.read ? "" : "bg-purple-50/60 dark:bg-purple-900/10"}`}
                >
                  <span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${n.read ? "bg-gray-300 dark:bg-neutral-700" : dot[n.type]}`} />
                  <span className="min-w-0">
                    <span className="block text-sm text-gray-900 dark:text-gray-100 break-words">{describe(n)}</span>
                    <TimeAgo ts={n.createdAt} className="text-xs text-gray-400 dark:text-neutral-500" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={detailId}
        onClose={() => {setSelected(null);bell.current?.focus({preventScroll:true});}}
        onClick={event => { if (event.target === event.currentTarget) closeDetail(); }}
        className="modal-panel fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-gray-200 bg-white p-0 text-gray-950 shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-md dark:border-neutral-700 dark:bg-neutral-900 dark:text-white">
        {selected && <div className="space-y-4 p-5 sm:p-6">
          <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-neutral-400">
            <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dot[selected.type]}`} />
            <time dateTime={new Date(selected.createdAt).toISOString()}>
              {new Intl.DateTimeFormat("ru-RU",{dateStyle:"medium",timeStyle:"short"}).format(selected.createdAt)}
            </time>
          </div>
          <h2 id={titleId} className="break-words text-xl font-bold">{decision ?? titles[selected.type]}</h2>
          <div id={detailId} className="space-y-2 text-sm text-gray-700 dark:text-neutral-300">
            {!reveal && (reason !== undefined ? <div className="rounded-xl bg-gray-100 p-3 dark:bg-neutral-800">
              <p className="font-semibold">Причина</p>
              <p className="whitespace-pre-wrap break-words">{reason}</p>
            </div> : <p className="whitespace-pre-wrap break-words">{describe(selected)}</p>)}
            {postTitle && <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3.5 dark:border-neutral-700 dark:bg-neutral-800">
              <p className="text-xs font-semibold text-gray-500 dark:text-neutral-400">Публикация</p>
              <p className="break-words font-semibold text-gray-950 dark:text-white">{postTitle}</p>
              {author && <Link href={`/u/${author.username}`} onClick={closeDetail}
                className="flex w-fit max-w-full items-center gap-2 font-medium text-purple-700 hover:underline dark:text-purple-300">
                <Avatar src={author.image} alt="" sizeClass="size-7" />
                <span className="truncate">@{author.username}</span>
              </Link>}
              {post && <p className="line-clamp-3 whitespace-pre-wrap break-words">{post.body}</p>}
              {relatedComment && <blockquote className="line-clamp-3 whitespace-pre-wrap break-words border-l-2 border-purple-400 pl-2">{relatedComment.text}</blockquote>}
            </div>}
            {reveal && !post && <p className="text-gray-500 dark:text-neutral-400">Публикация больше недоступна.</p>}
            {restriction?.liftedAt != null ? <p>Ограничение снято.</p>
              : restriction?.endsAt != null && <p>Срок ограничения до {new Intl.DateTimeFormat("ru-RU",{dateStyle:"medium",timeStyle:"short"}).format(restriction.endsAt)}</p>}
          </div>
          <div className="flex flex-wrap justify-end gap-2 text-sm">
            <button type="button" onClick={closeDetail} className="rounded-full border border-gray-200 px-4 py-2 font-semibold dark:border-neutral-700">Закрыть</button>
            {action && <Link href={action.href} onClick={closeDetail} className="rounded-full bg-purple-700 px-4 py-2 font-semibold text-white transition-colors hover:bg-purple-800">
              {action.label}
            </Link>}
          </div>
        </div>}
      </dialog>
    </div>
  );
}
