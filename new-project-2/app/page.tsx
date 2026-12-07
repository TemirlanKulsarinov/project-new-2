"use client";
import React, { useState, useContext, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { AppContext, FEED_PREFS_KEY } from "@/context/AppContext";
import { FEED_ROTATION_KEY, PERIODS, postsInPeriod, rankTopics, trendScore, type TrendPeriod } from "@/lib/trends";
import PostCard from "@/components/PostCard";
import PostSkeleton from "@/components/PostSkeleton";
import { cardClass } from "@/lib/ui";


type Tab = "all" | "following" | "anon" | "revealed";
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
  const [period, setPeriod] = useState<TrendPeriod>("week");
  const [rotation, setRotation] = useState(0);
  const [now, setNow] = useState<Date | null>(null);
  const [activeTopic, setActiveTopic] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // Вкладка и сортировка запоминаются в localStorage.
  useEffect(() => {
    const restore = window.setTimeout(() => {
      setNow(new Date());
      try {
        setRotation(Number(sessionStorage.getItem(FEED_ROTATION_KEY)) || 0);
        const raw = localStorage.getItem(FEED_PREFS_KEY);
        if (raw) {
          const p = JSON.parse(raw) as { tab?: Tab; sort?: Sort; period?: TrendPeriod };
          if (p.tab && TABS.some((t) => t.id === p.tab)) setTab(p.tab);
          if (p.period && PERIODS.some((option) => option.id === p.period)) setPeriod(p.period);
          if (p.sort && SORTS.includes(p.sort)) setSort(p.sort);
        }
      } catch {}
      setPrefsLoaded(true);
    }, 0);
    const tick = window.setInterval(() => setNow(new Date()), 60_000);
    return () => {
      window.clearTimeout(restore);
      window.clearInterval(tick);
    };
  }, []);

  useEffect(() => {
    if (!prefsLoaded) return;
    try {
      localStorage.setItem(FEED_PREFS_KEY, JSON.stringify({ tab, sort, period }));
    } catch {}
  }, [tab, sort, period, prefsLoaded]);

  const availablePosts = useMemo(() => posts.filter(
    (post) => !blockedUserIds.includes(post.userId) && !blockedByUserIds.includes(post.userId)
  ), [posts, blockedUserIds, blockedByUserIds]);
  const topics = useMemo(() => rankTopics(availablePosts), [availablePosts]);
  const selectedTopic = topics.find((topic) => topic.name === activeTopic);
  const visiblePosts = useMemo(() => {
    let list = availablePosts;
    if (tab === "following") {
      list = list.filter((p) => !p.isAnonymous && followingIds.includes(p.userId));
    } else if (tab === "anon") {
      list = list.filter((p) => p.isAnonymous);
    } else if (tab === "revealed") {
      list = list.filter((p) => !p.isAnonymous);
    }

    if (selectedTopic) {
      list = list.filter((post) => {
        const text = `${post.title} ${post.body}`.toLowerCase();
        return selectedTopic.terms.some((term) => text.includes(term));
      });
    }

    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter((p) => {
        const authorVisible = !p.isAnonymous || isModerator;
        return (
          p.title.toLowerCase().includes(q) ||
          p.body.toLowerCase().includes(q) ||
          (authorVisible && users[p.userId]?.username.toLowerCase().includes(q))
        );
      });
    }

    const sorted = sort === "popular" && now ? postsInPeriod(list, period, now) : [...list];
    if (sort === "trending") sorted.sort((a, b) => trendScore(b) - trendScore(a) || b.createdAt - a.createdAt);
    if (sort === "new") sorted.sort((a, b) => b.createdAt - a.createdAt);
    if (sort === "popular") sorted.sort((a, b) => b.likes - a.likes || b.createdAt - a.createdAt);
    if (sort === "discussed") sorted.sort((a, b) => b.comments.length - a.comments.length);
    if ((sort === "new" || sort === "trending") && tab === "all" && !q && !selectedTopic && sorted.length > 1) {
      const offset = rotation % sorted.length;
      return [...sorted.slice(offset), ...sorted.slice(0, offset)];
    }
    return sorted;
  }, [availablePosts, tab, query, sort, users, isModerator, followingIds, now, period, rotation, selectedTopic]);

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
    setActiveTopic(null);
    setTab("all");
    setLimit(PAGE_SIZE);
  };

  const shown = visiblePosts.slice(0, limit);
  const filtered = query || activeTopic || tab !== "all";

  return (
    <div className={cardClass}>
      {/* Поиск, вкладки, сортировка */}
      <div className="px-3 py-3 border-b border-gray-200 dark:border-neutral-800 flex flex-col gap-3 sm:px-5">
        <div role="search" aria-label="Поиск по постам" className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-40 flex-1">
            <svg className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setLimit(PAGE_SIZE); }}
              placeholder="Найти пост"
              aria-label="Найти пост"
              className="w-full bg-gray-100 dark:bg-neutral-900 border border-transparent focus:border-purple-500 text-black dark:text-white rounded-full py-2 pl-10 pr-4 text-sm outline-none"
            />
          </div>
          <select aria-label="Тема постов" value={activeTopic ?? ""}
            onChange={(event) => { setActiveTopic(event.target.value || null); setLimit(PAGE_SIZE); }}
            className="max-w-full rounded-full bg-gray-100 px-3 py-2 text-sm font-semibold dark:bg-neutral-900">
            <option value="">Все темы</option>
            {topics.filter(({ count, name }) => count > 0 || name === activeTopic).map(({ name }) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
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
          {sort === "popular" && (
            <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-neutral-400">
              Период
              <select value={period} onChange={(e) => { setPeriod(e.target.value as TrendPeriod); setLimit(PAGE_SIZE); }}
                className="rounded-full bg-gray-100 px-3 py-1.5 font-semibold text-black dark:bg-neutral-900 dark:text-white">
                {PERIODS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
          )}
        </div>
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
              {tab === "following" && !query && !activeTopic
                ? followingIds.length === 0
                  ? "Вы пока ни на кого не подписаны. Найдите интересных авторов и настройте свою ленту."
                  : "У авторов, на которых вы подписаны, пока нет раскрытых постов."
                : filtered
                  ? "Ничего не найдено. Попробуйте изменить поиск или фильтр."
                  : sort === "popular"
                    ? "За выбранный период публикаций нет."
                    : "В ленте пока пусто. Опубликуйте первый пост."}
            </p>
            {tab === "following" && !query && !activeTopic && followingIds.length === 0 ? (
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
