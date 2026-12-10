"use client";
import React, { useState, useContext, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { AppContext, FEED_PREFS_KEY } from "@/context/AppContext";
import { FEED_ROTATION_KEY, PERIODS, postsInPeriod, trendScore, type TrendPeriod } from "@/lib/trends";
import { postHashtags } from "@/lib/social";
import PostCard from "@/components/PostCard";
import PostSkeleton from "@/components/PostSkeleton";
import { cardClass } from "@/lib/ui";


type Tab = "all" | "following" | "anon" | "revealed" | "recent" | "near";
type FeedPeriod = TrendPeriod | "all";
type Sort = "trending" | "new" | "popular" | "discussed";

const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "Все" },
  { id: "following", label: "Подписки" },
  { id: "anon", label: "Анонимные" },
  { id: "revealed", label: "Раскрытые" },
  { id: "near", label: "На пороге раскрытия" },
  { id: "recent", label: "Недавно раскрылись" },
];
const SORTS: Sort[] = ["trending", "new", "popular", "discussed"];
const PAGE_SIZE = 8;

// Главная страница: лента постов (адрес /)
export default function ExplorePage() {
  const { ready, posts, followingIds, tags, hiddenPosts, downrankedTags, setPostHidden, setTagDownranked, blockedUserIds, blockedByUserIds } = useContext(AppContext);

  const [undo, setUndo] = useState<{message:string; run:()=>Promise<boolean>}>();
  const [tab, setTab] = useState<Tab>("all");
  const [sort, setSort] = useState<Sort>("trending");
  const [period, setPeriod] = useState<FeedPeriod>("all");
  const [rotation, setRotation] = useState(0);
  const [now, setNow] = useState<Date | null>(null);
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
    (post) => !hiddenPosts.includes(post.id) && !blockedUserIds.includes(post.userId) && !blockedByUserIds.includes(post.userId)
  ), [posts, hiddenPosts, blockedUserIds, blockedByUserIds]);
  const visiblePosts = useMemo(() => {
    if (tab === "near") {
      const remaining = (post: (typeof availablePosts)[number]) => post.revealLikes - post.likes;
      const candidates = period !== "all" && now ? postsInPeriod(availablePosts, period, now) : availablePosts;
      return candidates.filter(post => post.isAnonymous && post.revealMode === "likes" && remaining(post) >= 1 && remaining(post) <= 3)
        .sort((a,b) => remaining(a) - remaining(b) || b.createdAt - a.createdAt);
    }
    if (tab === "recent") {
      const today = now ?? new Date();
      const start = period === "today"
        ? new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
        : today.getTime() - 7 * 86_400_000;
      return availablePosts.filter((post) => !post.isAnonymous && post.revealMode !== "public" && (post.revealedAt ?? 0) >= start)
        .sort((a,b) => (b.revealedAt ?? 0) - (a.revealedAt ?? 0));
    }
    const list = availablePosts.filter((post) => {
      if (tab === "following") return !post.isAnonymous && followingIds.includes(post.userId);
      if (tab === "anon") return post.isAnonymous;
      if (tab === "revealed") return !post.isAnonymous;
      return true;
    });

    const sorted = period !== "all" && now ? postsInPeriod(list, period, now) : list;
    if (sort === "trending") {
      const subscribedTags = new Set(tags);
      const subscriptions = new Set(followingIds);
      const ranked = sorted.map((post) => ({
        post,
        score: trendScore(post)
          + (postHashtags(post).some((tag) => subscribedTags.has(tag)) ? 6 : 0)
          - (postHashtags(post).some((tag) => downrankedTags.includes(tag)) ? 24 : 0)
          + (!post.isAnonymous && subscriptions.has(post.userId) ? 4 : 0),
      }));
      ranked.sort((a,b) => b.score-a.score || b.post.createdAt-a.post.createdAt);
      sorted.splice(0,sorted.length,...ranked.map(({post})=>post));
    }
    if (sort === "new") sorted.sort((a, b) => b.createdAt - a.createdAt);
    if (sort === "popular") sorted.sort((a, b) => b.likes - a.likes || b.createdAt - a.createdAt);
    if (sort === "discussed") sorted.sort((a, b) => b.comments.length - a.comments.length);
    if (sort === "trending" && period === "all" && tab === "all" && sorted.length > 1) {
      const offset = rotation % sorted.length;
      const rotated = [...sorted.slice(offset), ...sorted.slice(0, offset)];
      const publishedBy = new Map<number,number>();
      for (const post of availablePosts) {
        if (!post.isAnonymous) publishedBy.set(post.userId,(publishedBy.get(post.userId) ?? 0)+1);
      }
      const fresh = [...rotated].sort((a,b) => b.createdAt-a.createdAt).find((post) =>
        !post.isAnonymous && publishedBy.get(post.userId) === 1);
      if (fresh && rotated.indexOf(fresh) >= 4) {
        rotated.splice(rotated.indexOf(fresh),1);
        rotated.splice(3,0,fresh);
      }
      return rotated;
    }
    return sorted;
  }, [availablePosts, tab, sort, followingIds, tags, downrankedTags, now, period, rotation]);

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
    setPeriod("all");
    setTab("all");
    setLimit(PAGE_SIZE);
  };

  const shown = visiblePosts.slice(0, limit);
  const filtered = period !== "all" || tab !== "all";

  return (
    <div className={cardClass}>
      <div className="feed-toolbar-shell">
        <div className="feed-toolbar-panel px-3 py-2 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="glass-header-panel feed-filter-panel">
              <div role="group" aria-label="Тип постов" className="glass-slider"
                style={{ "--glass-index": TABS.findIndex(({ id }) => id === tab) } as React.CSSProperties}>
                <span className="glass-slider-indicator" aria-hidden="true" />
                {TABS.map(({ id, label }) => (
                  <button type="button" key={id} aria-pressed={tab === id} aria-label={label}
                    onClick={() => { setTab(id); if (id === "recent") setPeriod("week"); setLimit(PAGE_SIZE); }} className="glass-nav-link">
                    {id === "recent" ? "Недавние" : id === "near" ? "На пороге" : label}
                  </button>
                ))}
              </div>
            </div>
            <div className="feed-sort-options">
              {tab !== "recent" && tab !== "near" && <label>
                Сортировка
                <select
                  value={sort}
                  onChange={(e) => { setSort(e.target.value as Sort); setLimit(PAGE_SIZE); }}
                >
                  <option value="trending">В тренде</option>
                  <option value="new">Новые</option>
                  <option value="popular">Популярные</option>
                  <option value="discussed">Обсуждаемые</option>
                </select>
              </label>}
              <label>
                Период
                <select value={tab === "recent" && period !== "today" ? "week" : period} onChange={(e) => { setPeriod(e.target.value as FeedPeriod); setLimit(PAGE_SIZE); }}>
                  {tab !== "recent" && <option value="all">За всё время</option>}
                  {(tab === "recent" ? PERIODS.filter(({id}) => id !== "month") : PERIODS).map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              </label>
            </div>
          </div>
        </div>
      </div>

      {undo && <div role="status" className="flex justify-between gap-3 border-b border-gray-200 p-3 text-sm dark:border-neutral-800">
        <span>{undo.message}</span>
        <button type="button" className="font-bold underline" onClick={async ()=>{if(await undo.run()) setUndo(undefined);}}>Отменить</button>
      </div>}
      <div className="flex flex-col">
        {!ready && (
          <>
            <PostSkeleton />
            <PostSkeleton />
            <PostSkeleton />
          </>
        )}
        {ready && shown.map((post) => <PostCard key={post.id} post={post} showRevealTime={tab === "recent"} feedActions={
          <details onClick={(event)=>event.stopPropagation()} className="absolute right-0 top-0 text-sm open:z-20">
            <summary aria-label="Настроить показ"
              className="flex size-9 cursor-pointer list-none items-center justify-center rounded-full text-gray-500 transition-[color,scale] duration-300 ease-in-out hover:text-purple-700 motion-safe:hover:scale-110 motion-safe:active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-500 motion-reduce:transition-none dark:text-neutral-400 dark:hover:text-purple-300 [&::-webkit-details-marker]:hidden">
              <svg aria-hidden="true" className="size-5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
                <path d="M1.75 4h5m3.5 0h4M1.75 8h2.5m3.5 0h6.5M1.75 12h7.5m3.5 0h1.5" />
                <circle cx="8.5" cy="4" r="1.75" />
                <circle cx="6" cy="8" r="1.75" />
                <circle cx="11" cy="12" r="1.75" />
              </svg>
            </summary>
            <div className="account-menu absolute right-0 top-full mt-1 grid w-48 gap-2 rounded-xl border border-gray-200 bg-white p-3 text-left shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
              <button type="button" className="text-left hover:underline" onClick={async ()=>{
                if(await setPostHidden(post.id,true)) setUndo({message:"Пост скрыт из ленты",run:()=>setPostHidden(post.id,false)});
              }}>Скрыть пост</button>
              {postHashtags(post).map((tag)=>{
                const reduced = downrankedTags.includes(tag);
                return <button key={tag} type="button" className="break-all text-left hover:underline" onClick={async ()=>{
                  if(await setTagDownranked(tag,!reduced)) setUndo({
                    message:reduced ? `Обычный показ ${tag}` : `Реже показываем ${tag}`,
                    run:()=>setTagDownranked(tag,reduced),
                  });
                }}>{reduced ? "Обычный показ" : "Реже показывать"} {tag}</button>;
              })}
            </div>
          </details>
        } />)}
        {ready && visiblePosts.length === 0 && (
          <div className="text-center py-16 px-5">
            <p className="text-gray-500 dark:text-neutral-500 mb-4">
              {tab === "near" ? "Пока нет постов, которым осталось до трёх лайков." : tab === "recent" ? "За этот период авторы ещё не раскрывались." : tab === "following" && period === "all"
                ? followingIds.length === 0
                  ? "Вы пока ни на кого не подписаны. Найдите интересных авторов и настройте свою ленту."
                  : "У авторов, на которых вы подписаны, пока нет раскрытых постов."
                : filtered
                  ? "Ничего не найдено. Попробуйте изменить поиск или фильтр."
                  : "В ленте пока пусто. Опубликуйте первый пост."}
            </p>
            {tab === "following" && period === "all" && followingIds.length === 0 ? (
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
