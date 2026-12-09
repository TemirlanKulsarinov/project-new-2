"use client";

import { useContext } from "react";
import { AppContext, type Post } from "@/context/AppContext";

export default function RevealSubscription({post}: {post: Post}) {
  const { currentUser, watching, toggleWatch } = useContext(AppContext);
  if (!post.isAnonymous || post.userId === currentUser.id) return null;
  const subscribed = watching.includes(post.id);
  return (
    <button type="button" aria-pressed={subscribed} onClick={(event) => {
      event.stopPropagation();
      toggleWatch(post.id);
    }} className="text-xs font-semibold text-purple-700 hover:underline dark:text-purple-300">
      {subscribed ? "Отписаться от раскрытия" : "Сообщить при раскрытии"}
    </button>
  );
}
