"use client";

import { useContext, useMemo, useState } from "react";
import { AppContext } from "@/context/AppContext";
import AccountRow from "@/components/AccountRow";
import PostCard from "@/components/PostCard";
import { matchesUser, userSearchTerms } from "@/lib/search";
import { TOPICS } from "@/lib/trends";
import { cardClass, inputClass } from "@/lib/ui";

const scopes = [
  { id: "posts", label: "Посты" },
  { id: "users", label: "Пользователи" },
] as const;

export default function SearchPage() {
  const { ready, posts, users, currentUser, isModerator, followerCounts, blockedUserIds, blockedByUserIds } = useContext(AppContext);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<typeof scopes[number]["id"]>("posts");
  const needle = query.trim().toLowerCase();

  const blocked = useMemo(() => new Set([...blockedUserIds, ...blockedByUserIds]), [blockedUserIds, blockedByUserIds]);
  const searchablePosts = useMemo(() => posts.filter((post) => !blocked.has(post.userId)).map((post) => {
    const text = `${post.title} ${post.body}`.toLowerCase();
    const tags = new Set(text.match(/#[\p{L}\p{N}_]+/gu) ?? []);
    for (const topic of TOPICS) {
      if (topic.terms.some((term) => text.includes(term))) tags.add(topic.tag);
    }
    return { post, tags };
  }), [posts, blocked]);
  const hashtagOptions = useMemo(() =>
    [...new Set(searchablePosts.flatMap(({ tags }) => [...tags]))].sort(), [searchablePosts]);
  const tagPrefix = needle.match(/(?:^|\s)(#[\p{L}\p{N}_]*)$/u)?.[1];

  const postResults = (() => {
    if (!needle || scope !== "posts") return [];
    const tags = needle.match(/#[\p{L}\p{N}_]+/gu) ?? [];
    const text = needle.replace(/#[\p{L}\p{N}_]*/gu, " ").trim().replace(/\s+/g, " ");
    const username = text.replace(/^@/, "");
    if (!text && !tags.length) return [];
    return searchablePosts.filter(({ post, tags: postTags }) => {
      if (!tags.every((tag) => postTags.has(tag))) return false;
      const author = !post.isAnonymous || isModerator ? users[post.userId] : undefined;
      return !text || post.title.toLowerCase().includes(text) || post.body.toLowerCase().includes(text) ||
        (username && author?.username.toLowerCase().includes(username));
    }).map(({ post }) => post).sort((a, b) => b.createdAt - a.createdAt);
  })();

  const terms = userSearchTerms(needle);
  const userResults = scope === "users" && terms.length ? Object.values(users)
    .filter((user) => user.id !== currentUser.id && !blocked.has(user.id) && matchesUser(user, terms))
    .sort((a, b) => (followerCounts[b.id] ?? 0) - (followerCounts[a.id] ?? 0)) : [];
  const hasResults = scope === "posts" ? postResults.length > 0 : userResults.length > 0;
  const waitingForQuery = !needle || (scope === "posts" ? needle === "#" : !terms.length);

  return (
    <div className={cardClass}>
      <div className="space-y-4 border-b border-gray-200 px-5 py-5 dark:border-neutral-800">
        <h1 className="text-2xl font-black">Поиск</h1>
        <div className="glass-header-panel feed-filter-panel">
          <div role="group" aria-label="Что искать" className="glass-slider"
            style={{ "--glass-index": scope === "posts" ? 0 : 1, "--glass-count": scopes.length } as React.CSSProperties}>
            <span className="glass-slider-indicator" aria-hidden="true" />
            {scopes.map(({ id, label }) => (
              <button type="button" key={id} aria-pressed={scope === id} className="glass-nav-link"
                onClick={() => setScope(id)}>{label}</button>
            ))}
          </div>
        </div>
        <div role="search" aria-label="Поиск по сайту" className="space-y-2">
          <input type="search" aria-label={scope === "posts" ? "Поиск постов" : "Поиск пользователей"}
            placeholder={scope === "posts" ? "Текст поста или #хэштег" : "Имя или @логин"}
            value={query} onChange={(event) => setQuery(event.target.value)} className={inputClass} />
          {scope === "posts" && tagPrefix && (
            <div className="flex flex-wrap gap-2">
              {hashtagOptions.filter((tag) => tag.startsWith(tagPrefix)).slice(0, 8).map((tag) => (
                <button key={tag} type="button"
                  onClick={() => setQuery(query.trimEnd().replace(/#[\p{L}\p{N}_]*$/u, tag))}
                  className="rounded-full bg-purple-100 px-3 py-1 text-xs font-semibold text-purple-800 dark:bg-purple-950 dark:text-purple-200">
                  {tag}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {!ready ? <p role="status" className="p-8 text-center text-sm text-gray-500">Загружаем данные…</p> :
        !waitingForQuery && !hasResults ? (
          <p role="status" className="p-8 text-center text-sm text-gray-500 dark:text-neutral-400">
            {scope === "posts" ? "Посты не найдены." : "Пользователи не найдены."}
          </p>
        ) : scope === "posts" ? postResults.map((post) => <PostCard key={post.id} post={post} />) :
          userResults.map((user) => <AccountRow key={user.id} user={user} followers={followerCounts[user.id] ?? 0} />)}
    </div>
  );
}
