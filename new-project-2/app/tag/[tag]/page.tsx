"use client";

import { useContext, useState } from "react";
import { useParams } from "next/navigation";
import { AppContext } from "@/context/AppContext";
import { normalizePostTag, postHashtags } from "@/lib/social";
import PostCard from "@/components/PostCard";
import BackBar from "@/components/BackBar";
import { cardClass } from "@/lib/ui";

export default function TagPage() {
  const params = useParams<{tag:string}>();
  const name = normalizePostTag(params.tag);
  const {posts,tags,toggleTag} = useContext(AppContext);
  const [sort,setSort] = useState("new");
  const matching = name ? posts.filter((post)=>postHashtags(post).includes(name)) : [];
  matching.sort((a,b)=>(sort==="popular" ? b.likes-a.likes : 0) || b.createdAt-a.createdAt);
  return <div className={cardClass}>
    <BackBar label="Назад" />
    <header className="space-y-2 border-b border-gray-200 p-5 dark:border-neutral-800">
      <h1 className="break-all text-2xl font-bold">{name ?? "Хэштег недоступен"}</h1>
      {name && <>
        <p className="text-sm text-gray-500">Публикаций: {matching.length}</p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" aria-pressed={tags.includes(name)} onClick={()=>toggleTag(name)} className="rounded-full bg-purple-700 px-4 py-2 text-sm font-bold text-white">
            {tags.includes(name) ? "Отписаться от тега" : "Подписаться на тег"}
          </button>
          <select aria-label="Сортировка публикаций" value={sort} onChange={(event)=>setSort(event.target.value)} className="rounded-xl bg-gray-100 p-2 text-sm dark:bg-neutral-900">
            <option value="new">Свежие</option><option value="popular">Популярные</option>
          </select>
        </div>
      </>}
    </header>
    {matching.length ? matching.map((post)=><PostCard key={post.id} post={post} />)
      : <p className="p-8 text-center text-sm text-gray-500">Публикаций пока нет.</p>}
  </div>;
}
