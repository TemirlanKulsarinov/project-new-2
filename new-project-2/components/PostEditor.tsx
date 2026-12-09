"use client";

import { useContext, useEffect, useState, type ReactNode } from "react";
import { AppContext, POST_EDIT_WINDOW_MS, type Post } from "@/context/AppContext";
import { ghostBtn, inputClass, primaryBtn } from "@/lib/ui";

export default function PostEditor({ post, children }: { post: Post; children: ReactNode }) {
  const { editPost } = useContext(AppContext);
  const [available, setAvailable] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(post.title);
  const [body, setBody] = useState(post.body);
  const [error, setError] = useState("");

  useEffect(() => {
    const age = Date.now() - post.createdAt;
    if (age < 0 || age >= POST_EDIT_WINDOW_MS) return;
    const show = window.setTimeout(() => setAvailable(true), 0);
    const expire = window.setTimeout(() => setAvailable(false), POST_EDIT_WINDOW_MS - age);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(expire);
    };
  }, [post.createdAt]);

  if (!editing) {
    return <>
      {available && <button type="button" className={ghostBtn} onClick={() => {
        setTitle(post.title);
        setBody(post.body);
        setError("");
        setEditing(true);
      }}>
        Редактировать
      </button>}
      {children}
    </>;
  }

  return (
    <>
      {children}
      <form className="mt-2 grid w-full gap-3" onSubmit={async (event) => {
        event.preventDefault();
        if (!title.trim() || !body.trim()) {
          setError("Заполните заголовок и текст.");
          return;
        }
        if (await editPost(post.id, title, body)) setEditing(false);
        else setError("Срок редактирования истёк.");
      }}>
        <input aria-label="Заголовок поста" value={title} maxLength={80} required className={inputClass}
          onChange={(event) => setTitle(event.target.value)} />
        <textarea aria-label="Текст поста" value={body} maxLength={600} required className={inputClass}
          onChange={(event) => setBody(event.target.value)} />
        {(!available || error) && <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {available ? error : "15 минут с публикации истекли."}
        </p>}
        <div className="flex gap-2">
          <button type="submit" disabled={!available} className={`${primaryBtn} disabled:opacity-50`}>Сохранить</button>
          <button type="button" className={ghostBtn} onClick={() => setEditing(false)}>Отмена</button>
        </div>
      </form>
    </>
  );
}
