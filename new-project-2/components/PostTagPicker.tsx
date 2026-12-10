"use client";

import { useContext, useId, useMemo, useState } from "react";
import { AppContext } from "@/context/AppContext";
import { MAX_POST_TAGS, normalizePostTag, postHashtags } from "@/lib/social";
import { inputClass } from "@/lib/ui";

export default function PostTagPicker({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const { posts } = useContext(AppContext);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const panelId = useId();
  const available = useMemo(() => [...new Set(posts.flatMap(postHashtags))].sort(), [posts]);
  const input = query.trim().toLowerCase().replace(/^#/, "");
  const candidate = normalizePostTag(query);
  const matches = available.filter((tag) => !tags.includes(tag) && tag.slice(1).includes(input)).slice(0, 10);
  const canAdd = tags.length < MAX_POST_TAGS;
  const add = (tag: string) => {
    if (!canAdd || tags.includes(tag)) return;
    onChange([...tags, tag]);
    setQuery("");
  };

  return (
    <section className="space-y-2">
      <button type="button" aria-expanded={open} aria-controls={panelId}
        onClick={() => setOpen(!open)} className="rounded-full border border-purple-200 px-4 py-2 text-sm font-semibold text-purple-800 dark:border-purple-700 dark:text-purple-200">
        Добавить хэштэги!
      </button>
      {tags.length > 0 && <div className="flex flex-wrap gap-2">
        {tags.map((tag) => <button type="button" key={tag} aria-label={`Удалить тег ${tag}`}
          className="break-all rounded-full bg-purple-100 px-3 py-1 text-sm font-semibold text-purple-900 dark:bg-purple-950 dark:text-purple-200"
          onClick={() => onChange(tags.filter((item) => item !== tag))}>{tag} <span aria-hidden="true">×</span></button>)}
      </div>}
      <div id={panelId} hidden={!open} className="surface-enter space-y-2 rounded-xl border border-gray-200 p-3 dark:border-neutral-800">
        <input type="search" aria-label="Поиск или создание хэштега" placeholder="Найти или создать хэштег"
          className={inputClass} value={query} onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (candidate) add(candidate);
            }
          }} />
        <div className="flex flex-wrap gap-2">
          {matches.map((tag) => <button type="button" key={tag} disabled={!canAdd} onClick={() => add(tag)}
            className="break-all rounded-lg bg-gray-100 px-3 py-2 text-sm dark:bg-neutral-800">{tag}</button>)}
          {candidate && !available.includes(candidate) && !tags.includes(candidate) && <button type="button" disabled={!canAdd}
            onClick={() => add(candidate)} className="break-all rounded-lg bg-purple-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
            Создать {candidate}
          </button>}
        </div>
        {(!canAdd || !matches.length && !candidate) && <p className="text-xs text-gray-600 dark:text-neutral-400">
          {!canAdd ? "Можно добавить до 8 хэштегов." : "Введите слово из букв, цифр или подчёркиваний."}
        </p>}
      </div>
    </section>
  );
}
