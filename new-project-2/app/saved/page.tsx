"use client";
import React, { useContext, useEffect, useState } from "react";
import Link from "next/link";
import { AppContext } from "@/context/AppContext";
import PostCard from "@/components/PostCard";
import PostSkeleton from "@/components/PostSkeleton";
import BackBar from "@/components/BackBar";
import { cardClass, inputClass } from "@/lib/ui";

type Folder = { id: number; title: string; postIds: number[] };
const endpoint = "/api/saved-folders";

async function loadFolders(signal?: AbortSignal): Promise<Folder[]> {
  const response = await fetch(endpoint,{signal,cache:"no-store"});
  if (!response.ok) throw new Error("Не удалось загрузить папки.");
  return response.json();
}

// Сохранённые посты текущего аккаунта (адрес /saved)
export default function SavedPage() {
  const { ready, posts, savedIds, currentUser, isModerator, blockedUserIds, blockedByUserIds } = useContext(AppContext);

  const [folders,setFolders] = useState<Folder[]>([]);
  const [selected,setSelected] = useState("all");
  const [query,setQuery] = useState("");
  const [title,setTitle] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    void loadFolders(controller.signal).then(setFolders).catch(cause => {
      if (!controller.signal.aborted) setError(cause.message);
    });
    return () => controller.abort();
  },[ready,currentUser.id]);

  const update = async (data: Record<string,unknown>) => {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
      if (!response.ok) throw new Error((await response.json()).error);
      setFolders(await loadFolders());
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось изменить папки.");
      return false;
    } finally { setBusy(false); }
  };
  const assignment = new Map(folders.flatMap(folder => folder.postIds.map(post => [post,folder.id] as const)));
  const needle = query.trim().toLowerCase();

  // Порядок: недавно сохранённые первыми
  const saved = savedIds
    .map((id) => posts.find((p) => p.id === id))
    .filter(
      (post): post is NonNullable<typeof post> =>
        !!post &&
        (isModerator || (!blockedUserIds.includes(post.userId) && !blockedByUserIds.includes(post.userId)))
    ).filter(post => (selected === "all" || String(assignment.get(post.id) ?? 0) === selected) &&
      [post.title,post.body,...(post.tags ?? [])].some(value => value.toLowerCase().includes(needle)));

  return (
    <div className={cardClass}>
      <BackBar label="В ленту" />
      <div className="px-5 py-4 border-b border-gray-200 dark:border-neutral-800">
        <h1 className="text-2xl font-black text-black dark:text-white">Сохранённое</h1>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <input type="search" aria-label="Поиск в сохранённом" placeholder="Поиск в сохранённом" value={query} onChange={event => setQuery(event.target.value)} className={inputClass} />
          <select aria-label="Выбрать папку" value={selected} onChange={event => setSelected(event.target.value)} className={inputClass}>
            <option value="all">Все сохранённые</option><option value="0">Без папки</option>
            {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.title}</option>)}
          </select>
        </div>
        <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={async event => {
          event.preventDefault();
          if (await update({action:"create",title})) setTitle("");
        }}>
          <input aria-label="Название папки" placeholder="Название папки" maxLength={50} value={title} onChange={event => setTitle(event.target.value)} className={`${inputClass} min-w-36 flex-1`} />
          <button disabled={busy || !title.trim()} className="rounded-full border px-3 py-2 text-sm font-semibold disabled:opacity-50">Создать папку</button>
          {Number(selected)>0 && <button type="button" disabled={busy} className="text-sm text-red-600" onClick={async () => {
            if (window.confirm("Удалить папку? Посты останутся в сохранённом.") && await update({action:"remove",folder:Number(selected)})) setSelected("all");
          }}>Удалить папку</button>}
        </form>
        {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
      </div>

      {!ready ? (
        <>
          <PostSkeleton />
          <PostSkeleton />
        </>
      ) : saved.length === 0 ? (
        <div className="text-center py-16 px-5">
          <p className="text-gray-500 dark:text-neutral-500 mb-4">{needle ? "Ничего не найдено." : selected !== "all" ? "В этой папке пока нет постов." : "Пока ничего нет. Нажмите на закладку у поста, чтобы сохранить его."}</p>
          <Link href="/" className="inline-block text-sm font-bold px-5 py-2 rounded-full border border-gray-300 dark:border-neutral-700 text-black dark:text-white hover:bg-gray-50 dark:hover:bg-neutral-900">
            Перейти в ленту
          </Link>
        </div>
      ) : (
        saved.map(post => <div key={post.id}>
          <PostCard post={post} />
          <label className="flex items-center gap-2 px-5 pb-3 text-sm">Папка
            <select aria-label={`Папка для поста «${post.title}»`} disabled={busy} value={assignment.get(post.id) ?? 0}
              onChange={event => void update({action:"move",post:post.id,folder:Number(event.target.value) || null})}
              className="rounded-lg border px-2 py-1 dark:bg-neutral-900">
              <option value={0}>Без папки</option>
              {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.title}</option>)}
            </select>
          </label>
        </div>)
      )}
    </div>
  );
}
