"use client";

import { useContext, useState } from "react";
import { AppContext, type Post } from "@/context/AppContext";
import { inputClass } from "@/lib/ui";

export default function PostAfterword({post}: {post: Post}) {
  const {currentUser,addAfterword} = useContext(AppContext);
  const [open,setOpen] = useState(false);
  const [text,setText] = useState("");
  const [busy,setBusy] = useState(false);
  if (post.afterword) return <section className="mt-4 rounded-xl border border-purple-200 p-4 dark:border-purple-900">
    <h2 className="mb-1 text-sm font-semibold">Послесловие автора</h2>
    <p className="whitespace-pre-wrap break-words text-sm">{post.afterword}</p>
  </section>;
  if (post.isAnonymous || post.revealMode === "public" || post.userId !== currentUser.id) return null;
  return <div className="mt-4">
    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="text-sm font-semibold text-purple-700 dark:text-purple-300">Добавить послесловие</button>
    {open && <form className="mt-2 space-y-2" onSubmit={async event => {
      event.preventDefault();
      if (busy || !text.trim()) return;
      setBusy(true);
      try { if (await addAfterword(post.id,text.trim())) setOpen(false); }
      finally { setBusy(false); }
    }}>
      <textarea aria-label="Послесловие автора" className={inputClass} maxLength={600} value={text} onChange={event => setText(event.target.value)} />
      <button className="rounded-full border px-3 py-1.5 text-sm disabled:opacity-50" disabled={busy || !text.trim()}>Опубликовать послесловие</button>
    </form>}
  </div>;
}
