"use client";

import { useContext, useState } from "react";
import Link from "next/link";
import { AppContext } from "@/context/AppContext";
import { PERIODS, postsInPeriod, rankAuthors, rankTopics, type TrendPeriod } from "@/lib/trends";

export default function ModerationTrends() {
  const { posts, users, isModerator } = useContext(AppContext);
  const [period, setPeriod] = useState<TrendPeriod>("week");
  const [now, setNow] = useState(() => new Date());
  if (!isModerator) return null;

  const inPeriod = postsInPeriod(posts, period, now);
  const popular = [...inPeriod].sort((a, b) =>
    b.likes - a.likes || b.comments.length - a.comments.length || b.createdAt - a.createdAt
  );
  const authors = rankAuthors(inPeriod).filter((author) => author.score > 0);
  const topics = rankTopics(inPeriod).filter((topic) => topic.count > 0);

  return (
    <section className="space-y-5 border-b border-gray-200 p-5 dark:border-neutral-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Тренды сайта</h2>
        <label className="flex items-center gap-2 text-sm">
          Период
          <select value={period} onChange={(event) => {
            setPeriod(event.target.value as TrendPeriod);
            setNow(new Date());
          }} className="rounded-full bg-gray-100 px-3 py-1.5 dark:bg-neutral-800">
            {PERIODS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
      </div>
      <p className="text-sm text-gray-600 dark:text-neutral-400">
        Постов {inPeriod.length} · Лайков {inPeriod.reduce((sum, post) => sum + post.likes, 0)}
        {" · "}Комментариев {inPeriod.reduce((sum, post) => sum + post.comments.length, 0)}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-gray-200 p-4 dark:border-neutral-800">
          <h3 className="mb-3 font-bold">Популярные посты</h3>
          {popular.length === 0 && <p className="text-sm text-gray-500">За этот период постов нет.</p>}
          <ol className="max-h-72 space-y-2 overflow-auto">
            {popular.map((post) => (
              <li key={post.id} className="text-sm">
                <Link href={`/post/${post.id}`} className="block break-words font-semibold hover:underline">{post.title}</Link>
                <span className="text-xs text-gray-500 dark:text-neutral-400">
                  Лайков {post.likes} · Комментариев {post.comments.length} · Репостов {post.repostedBy.length}
                </span>
              </li>
            ))}
          </ol>
        </div>
        <div className="min-w-0 rounded-xl border border-gray-200 p-4 dark:border-neutral-800">
          <h3 className="mb-3 font-bold">Авторы в тренде</h3>
          {authors.length === 0 && <p className="text-sm text-gray-500">За этот период активности нет.</p>}
          <ol className="max-h-72 space-y-2 overflow-auto">
            {authors.map((author) => {
              const user = users[author.userId];
              return (
                <li key={author.userId} className="text-sm">
                  {user && <Link href={`/u/${user.username}`} className="font-semibold hover:underline">@{user.username}</Link>}
                  <p className="text-xs text-gray-500 dark:text-neutral-400">
                    Постов {author.posts} · Лайков {author.likes} · Комментариев {author.comments}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      <div>
        <h3 className="mb-2 font-bold">Популярные темы</h3>
        {topics.length === 0 && <p className="text-sm text-gray-500">За этот период тем нет.</p>}
        <ul className="flex flex-wrap gap-2">
          {topics.map((topic) => <li key={topic.name} className="rounded-full bg-gray-100 px-3 py-1 text-sm dark:bg-neutral-800">{topic.name} · {topic.count}</li>)}
        </ul>
      </div>
    </section>
  );
}
