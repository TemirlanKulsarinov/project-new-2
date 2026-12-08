"use client";
import React, { useState, useContext, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { AppContext, FEED_PREFS_KEY } from "@/context/AppContext";
import { FEED_ROTATION_KEY, PERIODS, postsInPeriod, TOPICS, trendScore, type TrendPeriod } from "@/lib/trends";
import PostCard from "@/components/PostCard";
import PostSkeleton from "@/components/PostSkeleton";
import { useScrollCollapse } from "@/lib/useScrollCollapse";
import { cardClass } from "@/lib/ui";


type Tab = "all" | "following" | "anon" | "revealed";
type FeedPeriod = TrendPeriod | "all";
type Sort = "trending" | "new" | "popular" | "discussed";

const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "Все" },
  { id: "following", label: "Подписки" },
  { id: "anon", label: "Анонимные" },
  { id: "revealed", label: "Раскрытые" },
];
const SORTS: Sort[] = ["trending", "new", "popular", "discussed"];
const PAGE_SIZE = 8;

// Главная страница: лента постов (адрес /)
export default function ExplorePage() {
  const { ready, posts, users, isModerator, followingIds, blockedUserIds, blockedByUserIds } = useContext(AppContext);

  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [sort, setSort] = useState<Sort>("trending");
  const [period, setPeriod] = useState<FeedPeriod>("all");
  const [rotation, setRotation] = useState(0);
  const [now, setNow] = useState<Date | null>(null);
  const [collapsed, setCollapsed] = useScrollCollapse();
  const searchRef = useRef<HTMLInputElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const [controlsHeight, setControlsHeight] = useState(0);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    // Keep the posts in place when the expanded controls leave the DOM.
    const observer = new ResizeObserver(() => setControlsHeight(controls.offsetHeight));
    observer.observe(controls);
    return () => observer.disconnect();
  }, [collapsed]);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // Вкладка и сортировка запоминаются в localStorage.
  useEffect(() => {
    const restore = window.setTimeout(() => {
      try {
        setRotation(Number(sessionStorage.getItem(FEED_ROTATION_KEY)) || 0);
        const raw = localStorage.getItem(FEED_PREFS_KEY);
        if (raw) {
          const p = JSON.parse(raw) as { tab?: Tab; sort?: Sort; dateRange?: FeedPeriod; period?: TrendPeriod };
          if (p.tab && TABS.some((t) => t.id === p.tab)) setTab(p.tab);
          const savedPeriod = p.dateRange ?? (p.sort === "popular" ? p.period : undefined);
          if (savedPeriod && PERIODS.some((option) => option.id === savedPeriod)) setPeriod(savedPeriod);
          if (p.sort && SORTS.includes(p.sort)) setSort(p.sort);
        }
      } catch {}
      setPrefsLoaded(true);
    }, 0);

    return () => {
      window.clearTimeout(restore);

    };
  }, []);

  useEffect(() => {
    const refresh = () => setNow(new Date());
    const initial = window.setTimeout(refresh, 0);
    const tick = window.setInterval(refresh, 60_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(tick);
    };
  }, [posts]);

  useEffect(() => {
    if (!prefsLoaded) return;
    try {
      localStorage.setItem(FEED_PREFS_KEY, JSON.stringify({ tab, sort, dateRange: period }));
    } catch {}
  }, [tab, sort, period, prefsLoaded]);

  const availablePosts = useMemo(() => posts.filter(
    (post) => !blockedUserIds.includes(post.userId) && !blockedByUserIds.includes(post.userId)
  ), [posts, blockedUserIds, blockedByUserIds]);
  const searchablePosts = useMemo(() => availablePosts.map((post) => {
    const text = `${post.title} ${post.body}`.toLowerCase();
    const tags = new Set(text.match(/#[\p{L}\p{N}_]+/gu) ?? []);
    for (const topic of TOPICS) {
      if (topic.terms.some((term) => text.includes(term))) tags.add(topic.tag);
    }
    return { post, tags };
  }), [availablePosts]);
  const hashtagOptions = useMemo(() => [...new Set(searchablePosts.flatMap(({ tags }) => [...tags]))].sort(), [searchablePosts]);

  const visiblePosts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const tags = q.match(/#[\p{L}\p{N}_]+/gu) ?? [];
    const text = q.replace(/#[\p{L}\p{N}_]*/gu, " ").trim().replace(/\s+/g, " ");
    const list = searchablePosts.filter(({ post, tags: postTags }) => {
      if (tab === "following" && (post.isAnonymous || !followingIds.includes(post.userId))) return false;
      if (tab === "anon" && !post.isAnonymous) return false;
      if (tab === "revealed" && post.isAnonymous) return false;
      if (!tags.every((tag) => postTags.has(tag))) return false;
      const authorVisible = !post.isAnonymous || isModerator;
      return !text || post.title.toLowerCase().includes(text) || post.body.toLowerCase().includes(text) ||
        (authorVisible && users[post.userId]?.username.toLowerCase().includes(text));
    }).map(({ post }) => post);

    const sorted = period !== "all" && now ? postsInPeriod(list, period, now) : list;
    if (sort === "trending") sorted.sort((a, b) => trendScore(b) - trendScore(a) || b.createdAt - a.createdAt);
    if (sort === "new") sorted.sort((a, b) => b.createdAt - a.createdAt);
    if (sort === "popular") sorted.sort((a, b) => b.likes - a.likes || b.createdAt - a.createdAt);
    if (sort === "discussed") sorted.sort((a, b) => b.comments.length - a.comments.length);
    if (sort === "trending" && period === "all" && tab === "all" && !q && sorted.length > 1) {
      const offset = rotation % sorted.length;
      return [...sorted.slice(offset), ...sorted.slice(0, offset)];
    }
    return sorted;
  }, [searchablePosts, tab, query, sort, users, isModerator, followingIds, now, period, rotation]);

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!ready || !sentinel || limit >= visiblePosts.length) return;

    let hasTriggered = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !hasTriggered) {
          hasTriggered = true;
          setLimit((current) => Math.min(current + PAGE_SIZE, visiblePosts.length));
        }
      },
      { rootMargin: "600px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [ready, limit, visiblePosts.length]);

  const resetFilters = () => {
    setQuery("");
    setPeriod("all");
    setTab("all");
    setLimit(PAGE_SIZE);
  };

  const shown = visiblePosts.slice(0, limit);
  const filtered = query || period !== "all" || tab !== "all";

  return (
    <div className={cardClass}>
      {/* Поиск, вкладки, сортировка */}
      <div className="feed-toolbar-shell pointer-events-none" data-collapsed={collapsed}
        style={collapsed ? { minHeight: controlsHeight } : undefined}>
        {collapsed ? (
          <button type="button" aria-label="Открыть поиск и фильтры ленты" aria-expanded={false}
            onClick={() => { setCollapsed(false); requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true })); }}
            className="feed-toolbar-toggle pointer-events-auto ml-auto mr-2 grid size-11 place-items-center rounded-full border border-purple-200 text-purple-900 focus-visible:outline-2 focus-visible:outline-violet-500 dark:border-purple-700 dark:text-purple-100">
            <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="10" cy="10" r="5.5" />
              <path d="m14 14 4.5 4.5" />
            </svg>
          </button>
        ) : (
          <div ref={controlsRef} className="feed-toolbar-panel pointer-events-auto flex flex-col gap-2 px-3 py-2 sm:px-5">
            <div role="search" aria-label="Поиск по постам" className="group flex flex-col gap-2">
              <div className="relative min-w-40 flex-1">
                <svg className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.5-3.5" />
                </svg>
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setLimit(PAGE_SIZE); }}
                  placeholder="Найти пост или #хэштег"
                  aria-label="Найти пост"
                  className="w-full bg-gray-100 dark:bg-neutral-900 border border-transparent focus:border-purple-500 text-black dark:text-white rounded-full py-2 pl-10 pr-4 text-sm outline-none"
                />
              </div>
              {/(?:^|\s)#[\p{L}\p{N}_]*$/u.test(query) && (
                <div className="hidden flex-wrap gap-1.5 group-focus-within:flex">
                  {hashtagOptions.filter((tag) => tag.startsWith(query.trim().split(/\s+/).at(-1)?.toLowerCase() ?? ""))
                    .slice(0, 8).map((tag) => (
                      <button type="button" key={tag}
                        className="rounded-full bg-purple-100 px-3 py-1 text-xs font-semibold text-purple-800 dark:bg-purple-950 dark:text-purple-200"
                        onClick={() => { setQuery(query.replace(/#[\p{L}\p{N}_]*$/u, tag)); setLimit(PAGE_SIZE); }}>
                        {tag}
                      </button>
                    ))}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="glass-header-panel feed-filter-panel">
                <div role="group" aria-label="Тип постов" className="glass-slider"
                  style={{ "--glass-index": TABS.findIndex(({ id }) => id === tab) } as React.CSSProperties}>
                  <span className="glass-slider-indicator" aria-hidden="true" />
                  {TABS.map(({ id, label }) => (
                    <button type="button" key={id} aria-pressed={tab === id}
                      onClick={() => { setTab(id); setLimit(PAGE_SIZE); }} className="glass-nav-link">
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-neutral-400">
                Сортировка
                <select
                  value={sort}
                  onChange={(e) => { setSort(e.target.value as Sort); setLimit(PAGE_SIZE); }}
                  className="bg-gray-100 dark:bg-neutral-900 text-black dark:text-white rounded-full px-3 py-1.5 text-sm font-semibold outline-none cursor-pointer"
                >
                  <option value="trending">В тренде</option>
                  <option value="new">Новые</option>
                  <option value="popular">Популярные</option>
                  <option value="discussed">Обсуждаемые</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-neutral-400">
                Период
                <select value={period} onChange={(e) => { setPeriod(e.target.value as FeedPeriod); setLimit(PAGE_SIZE); }}
                  className="rounded-full bg-gray-100 px-3 py-1.5 font-semibold text-black dark:bg-neutral-900 dark:text-white">
                  <option value="all">За всё время</option>
                  {PERIODS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              </label>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col">
        {!ready && (
          <>
            <PostSkeleton />
            <PostSkeleton />
            <PostSkeleton />
          </>
        )}
        {ready && shown.map((post) => <PostCard key={post.id} post={post} />)}
        {ready && visiblePosts.length === 0 && (
          <div className="text-center py-16 px-5">
            <p className="text-gray-500 dark:text-neutral-500 mb-4">
              {tab === "following" && !query && period === "all"
                ? followingIds.length === 0
                  ? "Вы пока ни на кого не подписаны. Найдите интересных авторов и настройте свою ленту."
                  : "У авторов, на которых вы подписаны, пока нет раскрытых постов."
                : filtered
                  ? "Ничего не найдено. Попробуйте изменить поиск или фильтр."
                  : "В ленте пока пусто. Опубликуйте первый пост."}
            </p>
            {tab === "following" && !query && period === "all" && followingIds.length === 0 ? (
              <Link href="/following" className="inline-block text-sm font-bold px-5 py-2 rounded-full bg-black dark:bg-white text-white dark:text-black">
                Найти авторов
              </Link>
            ) : filtered ? (
              <button onClick={resetFilters} className="text-sm font-bold px-5 py-2 rounded-full border border-gray-300 dark:border-neutral-700 text-black dark:text-white hover:bg-gray-50 dark:hover:bg-neutral-900">
                Сбросить фильтры
              </button>
            ) : null}
          </div>
        )}
        {ready && visiblePosts.length > limit && (
          <div ref={loadMoreRef} role="status" aria-label="Загрузка следующих публикаций" className="flex justify-center gap-1 py-5">
            <span className="h-2 w-2 animate-bounce rounded-full bg-purple-500 [animation-delay:-0.2s]" />
            <span className="h-2 w-2 animate-bounce rounded-full bg-purple-500 [animation-delay:-0.1s]" />
            <span className="h-2 w-2 animate-bounce rounded-full bg-purple-500" />
          </div>
        )}
      </div>
    </div>
  );
}
