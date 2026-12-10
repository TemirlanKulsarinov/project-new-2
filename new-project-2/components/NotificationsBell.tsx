"use client";
import React, { useCallback, useContext, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppContext, AppNotification } from "@/context/AppContext";
import TimeAgo from "@/components/TimeAgo";
import { useDismiss } from "@/lib/useModal";

export default function NotificationsBell() {
  const router = useRouter();
  const { notifications, unreadCount, users, posts, markNotificationsRead } = useContext(AppContext);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref);

  const groupMention = (n: AppNotification) => (n.type === "mention" || n.type === "message") ? /^group:(\d+)$/.exec(n.detail ?? "")?.[1] : undefined;

  const describe = (n: AppNotification) => {
    const post = posts.find((p) => p.id === n.postId);
    const title = post ? `«${post.title}»` : "";
    const from = n.fromUserId ? users[n.fromUserId]?.username : undefined;
    if (n.type === "reveal") return `Автор поста ${title} раскрыт.`;
    if (n.type === "moderation") return n.detail ?? "Модератор рассмотрел жалобу.";
    if (groupMention(n)) return n.type === "message" ? "Новое сообщение в группе." : `@${from ?? "участник"} упомянул вас или ответил в группе.`;
    if (n.type === "message") return from ? `Новое сообщение от @${from}.` : "Новое сообщение.";
    if (n.type === "mention") return `@${from ?? "автор"} упомянул вас в комментарии ${title}.`;
    if (n.type === "comment") return `@${from ?? "кто-то"} оставил комментарий к вашему посту ${title}.`;
    const what = n.commentId ? "комментарий в посте" : "пост";
    return `Жалоба на ${what} ${title}${from ? ` от @${from}` : ""}.`;
  };

  const dot: Record<AppNotification["type"], string> = {
    reveal: "bg-purple-500",
    comment: "bg-sky-500",
    report: "bg-red-500",
    moderation: "bg-amber-500",
    mention: "bg-sky-500",
    message: "bg-violet-500",
  };

  return (
    <div className="relative" ref={ref}>
      <button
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
                  onClick={() => {
                    markNotificationsRead(n.id);
                    const group = groupMention(n);
                    if (!group && n.type === "message" && n.fromUserId && users[n.fromUserId]) router.push(`/messages/${users[n.fromUserId].username}`);
                    if (group) router.push(`/messages/group/${group}`);
                    if (n.postId !== null) router.push(`/post/${n.postId}${n.type === "report" ? "?review=1" : ""}`);
                    setOpen(false);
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
    </div>
  );
}
