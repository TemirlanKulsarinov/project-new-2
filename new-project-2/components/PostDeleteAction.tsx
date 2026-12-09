"use client";

import { useContext, useEffect, useState, type MouseEvent } from "react";
import { AppContext, POST_EDIT_WINDOW_MS, type Post } from "@/context/AppContext";
import { ghostBtn } from "@/lib/ui";

export default function PostDeleteAction({ post, onDeleted }: { post: Post; onDeleted?: () => void }) {
  const { currentUser, isModerator, deletePost } = useContext(AppContext);
  const isOwn = post.userId === currentUser.id;
  const [expired, setExpired] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!isOwn || post.deletionRequested) return;
    const remaining = Math.max(0, post.createdAt + POST_EDIT_WINDOW_MS - Date.now());
    const timer = window.setTimeout(() => setExpired(true), remaining);
    return () => window.clearTimeout(timer);
  }, [isOwn, post.createdAt, post.deletionRequested]);

  if (!isOwn && !isModerator) return null;
  if (isOwn && post.deletionRequested) {
    return (
      <span role="status" className="px-3 py-1.5 text-sm text-gray-500 dark:text-neutral-400">
        Запрос на удаление на рассмотрении
      </span>
    );
  }

  const needsApproval = isOwn && expired;
  const confirm = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    // Если 15 минут истекли во время подтверждения, покажем новый вариант действия.
    if (isOwn && !expired && Date.now() - post.createdAt >= POST_EDIT_WINDOW_MS) {
      setExpired(true);
      setConfirming(false);
      return;
    }
    const result = deletePost(post.id);
    setConfirming(false);
    if (result === "deleted") onDeleted?.();
  };

  if (confirming) {
    return (
      <span className="flex items-center gap-1">
        <button type="button" onClick={confirm} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-bold text-white">
          {needsApproval ? "Отправить запрос" : "Да, удалить"}
        </button>
        <button type="button" className={ghostBtn} onClick={(event) => {
          event.stopPropagation();
          setConfirming(false);
        }}>Отмена</button>
      </span>
    );
  }

  return (
    <button type="button" onClick={(event) => {
      event.stopPropagation();
      setConfirming(true);
    }} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20">
      {needsApproval ? "Запросить удаление" : isOwn ? "Удалить" : "Удалить как модератор"}
    </button>
  );
}
