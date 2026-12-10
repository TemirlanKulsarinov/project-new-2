"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useContext, useMemo, useState } from "react";
import { AppContext } from "@/context/AppContext";
import AccountRow from "@/components/AccountRow";
import PostCard from "@/components/PostCard";
import { matchesUser, userSearchTerms } from "@/lib/search";
import { hashtags, postHashtags } from "@/lib/social";
import { PERIODS, postsInPeriod, type TrendPeriod, TOPICS } from "@/lib/trends";
import { cardClass, inputClass } from "@/lib/ui";

const scopes = [
  { id: "posts", label: "Посты" },
  { id: "users", label: "Пользователи" },
] as const;

export default function SearchPage() {
  const initial = useSearchParams().get("q") ?? "";
  return <SearchResults key={initial} initial={initial} />;
}

function SearchResults({initial}: {initial: string}) {
  const { ready, posts, users, currentUser, isModerator, followerCounts, blockedUserIds, blockedByUserIds, tags: followedTags, toggleTag } = useContext(AppContext);
  const [query, setQuery] = useState(initial);
  const [period, setPeriod] = useState<"all" | TrendPeriod>("all");
  const [visibility, setVisibility] = useState("all");
  const [calendar] = useState(() => new Date());
  const [scope, setScope] = useState<typeof scopes[number]["id"]>("posts");
  const needle = query.trim().toLowerCase();

  const blocked = useMemo(() => new Set([...blockedUserIds, ...blockedByUserIds]), [blockedUserIds, blockedByUserIds]);
  const searchablePosts = useMemo(() => posts.filter((post) => !blocked.has(post.userId)).map((post) => {
    const text = `${post.title} ${post.body}`.toLowerCase();
    const tags = new Set(postHashtags(post));
    for (const topic of TOPICS) {
      if (topic.terms.some((term) => text.includes(term))) tags.add(topic.tag);
    }
    return { post, tags };
  }), [posts, blocked]);
  const hashtagOptions = useMemo(() =>
    [...new Set(searchablePosts.flatMap(({ tags }) => [...tags]))].sort(), [searchablePosts]);
  const trendingTags = useMemo(() => {
    const count = new Map<string,number>();
    for (const {post,tags} of searchablePosts) {
      if (calendar.getTime() - post.createdAt > 7 * 86_400_000) continue;
      for (const tag of tags) count.set(tag,(count.get(tag) ?? 0) + 1 + Math.min(post.likes,10) + post.comments.length);
    }
    return [...count].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([tag])=>tag);
  }, [calendar, searchablePosts]);
  const tagPrefix = needle.match(/(?:^|\s)(#[\p{L}\p{N}_]*)$/u)?.[1];

  const postResults = (() => {
    if (scope !== "posts" || (!needle && period === "all" && visibility === "all")) return [];
    const tags = needle.match(/#[\p{L}\p{N}_]+/gu) ?? [];
    const text = needle.replace(/#[\p{L}\p{N}_]*/gu, " ").trim().replace(/\s+/g, " ");
    const username = text.replace(/^@/, "");
    if (!text && !tags.length && period === "all" && visibility === "all") return [];
    const matches = searchablePosts.filter(({ post, tags: postTags }) => {
      if (visibility === "anonymous" && !post.isAnonymous || visibility === "revealed" && post.isAnonymous) return false;
      if (!tags.every((tag) => postTags.has(tag))) return false;
      const author = !post.isAnonymous || isModerator ? users[post.userId] : undefined;
      return !text || post.title.toLowerCase().includes(text) || post.body.toLowerCase().includes(text) ||
        (username && author?.username.toLowerCase().includes(username));
    }).map(({ post }) => post);
    return (period === "all" ? matches : postsInPeriod(matches, period, calendar)).sort((a,b) => b.createdAt-a.createdAt);
  })();

  const terms = userSearchTerms(needle);
  const userResults = scope === "users" && terms.length ? Object.values(users)
    .filter((user) => user.id !== currentUser.id && !blocked.has(user.id) && matchesUser(user, terms))
    .sort((a, b) => (followerCounts[b.id] ?? 0) - (followerCounts[a.id] ?? 0)) : [];
  const hasResults = scope === "posts" ? postResults.length > 0 : userResults.length > 0;
  const waitingForQuery = scope === "posts" ? (!needle || needle === "#") && period === "all" && visibility === "all" : !terms.length;
  const selectedTag = hashtags(needle).find((tag) => tag === needle);

  return (
    <div className={cardClass}>
      <div className="space-y-4 border-b border-gray-200 px-5 py-5 dark:border-neutral-800">
        <h1 className="text-2xl font-black">Поиск</h1>
        <div className="glass-header-panel feed-filter-panel">
          <div role="group" aria-label="Что искать" className="glass-slider"
            style={{ "--glass-index": scope === "posts" ? 0 : 1 } as React.CSSProperties}>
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
          {scope === "posts" && <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Период публикации" className="rounded-lg bg-gray-100 p-2 text-sm dark:bg-neutral-900"
              value={period} onChange={(event)=>setPeriod(event.target.value as "all" | TrendPeriod)}>
              <option value="all">За всё время</option>
              {PERIODS.map(({id,label})=><option key={id} value={id}>{label}</option>)}
            </select>
            <select aria-label="Статус раскрытия" className="rounded-lg bg-gray-100 p-2 text-sm dark:bg-neutral-900"
              value={visibility} onChange={(event)=>setVisibility(event.target.value)}>
              <option value="all">Все авторы</option><option value="anonymous">Анонимные</option><option value="revealed">Автор виден</option>
            </select>
            {selectedTag && <button type="button" aria-pressed={followedTags.includes(selectedTag)}
              className="rounded-lg px-3 py-2 text-sm font-semibold text-purple-700 dark:text-purple-300"
              onClick={()=>toggleTag(selectedTag)}>
              {followedTags.includes(selectedTag) ? "Отписаться от тега" : "Подписаться на тег"}
            </button>}
          </div>}
          {scope === "posts" && waitingForQuery && !needle && trendingTags.length > 0 && (
            <section className="space-y-2 pt-1" aria-label="Популярные хэштеги">
              <h2 className="text-sm font-semibold">Популярные за неделю</h2>
              <div className="flex flex-wrap gap-2">{trendingTags.map((tag)=>
                <Link key={tag} href={`/search?q=${encodeURIComponent(tag)}`}
                  className="rounded-full bg-purple-100 px-3 py-1 text-xs font-semibold text-purple-800 dark:bg-purple-950 dark:text-purple-200">{tag}</Link>
              )}</div>
            </section>
          )}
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
