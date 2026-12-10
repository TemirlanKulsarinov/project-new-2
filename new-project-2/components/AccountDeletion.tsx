"use client";

import { useContext, useRef, useState } from "react";
import { AppContext, DRAFT_KEY } from "@/context/AppContext";
import { clearAccountDraftMedia } from "@/lib/mediaStore";
import { inputClass } from "@/lib/ui";

export default function AccountDeletion({moderation=false}: {moderation?:boolean}) {
  const {currentUser,users,isModerator} = useContext(AppContext);
  const [target,setTarget] = useState(0);
  const [confirmation,setConfirmation] = useState("");
  const [password,setPassword] = useState("");
  const [reason,setReason] = useState("");
  const [error,setError] = useState("");
  const [pending,setPending] = useState(false);
  const submitting = useRef(false);
  if (!currentUser.id || moderation && !isModerator) return null;
  const account = moderation ? users[target] : currentUser;
  const sameName = confirmation.trim().toLowerCase().replace(/^@/,"") === account?.username;
  const button = moderation ? "Удалить выбранный аккаунт" : "Удалить мой аккаунт";

  return <section className="border-t border-gray-200 p-5 dark:border-neutral-800">
    <details className="mx-auto max-w-lg">
      <summary className="cursor-pointer font-semibold text-red-700 dark:text-red-400">
        {moderation ? "Удаление аккаунтов" : "Удаление аккаунта"}
      </summary>
      <form className="mt-3 grid gap-3 text-sm" onSubmit={async event => {
        event.preventDefault();
        if (submitting.current || !account || !sameName) return;
        submitting.current = true;
        setPending(true);
        setError("");
        try {
          const response = await fetch("/api/account",{
            method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify(moderation
              ? {action:"deleteOther",userId:target,username:confirmation,reason}
              : {action:"deleteSelf",username:confirmation,password}),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error);
          if (moderation) { window.location.reload(); return; }
          try {
            const prefix = `${DRAFT_KEY}:${account.id}`;
            for (const key of Object.keys(localStorage)) {
              if (key === prefix || key.startsWith(`${prefix}:`) || key.startsWith(`chat:${account.id}:`) ||
                  key.startsWith(`secretspace-group-draft:${account.id}:`)) localStorage.removeItem(key);
            }
            sessionStorage.removeItem(`secretspace-message-search:${account.id}`);
          } catch {}
          await clearAccountDraftMedia(account.id).catch(() => {});
          window.location.replace(result.switched ? "/" : "/login");
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "Не удалось удалить аккаунт.");
          setPending(false);
          submitting.current = false;
        }
      }}>
        <p>Аккаунт, публикации и сообщения будут удалены. Все сессии аккаунта завершатся. Восстановить аккаунт нельзя.</p>
        {moderation && <label className="grid gap-1">Удаляемый аккаунт
          <select required disabled={pending} className={inputClass} value={target || ""} onChange={event => {
            setTarget(Number(event.target.value));setConfirmation("");setError("");
          }}>
            <option value="">Выберите аккаунт</option>
            {Object.values(users).filter(user => user.id !== currentUser.id).sort((a,b) => a.username.localeCompare(b.username))
              .map(user => <option key={user.id} value={user.id}>@{user.username}</option>)}
          </select>
        </label>}
        <label className="grid gap-1">Повторите логин {account && `@${account.username}`}
          <input required autoComplete="off" maxLength={21} disabled={pending} className={inputClass}
            value={confirmation} onChange={event => setConfirmation(event.target.value)} />
        </label>
        {moderation ? <label className="grid gap-1">Причина удаления
          <textarea required maxLength={300} disabled={pending} className={inputClass} value={reason} onChange={event => setReason(event.target.value)} />
        </label> : <label className="grid gap-1">Текущий пароль
          <input type="password" required autoComplete="current-password" minLength={8} maxLength={128} disabled={pending}
            className={inputClass} value={password} onChange={event => setPassword(event.target.value)} />
        </label>}
        {error && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}
        <button type="submit" disabled={pending || !account || !sameName || (moderation ? !reason.trim() : password.length<8)}
          className="w-fit rounded-full bg-red-700 px-4 py-2 font-semibold text-white disabled:opacity-50">
          {pending ? "Удаляем…" : button}
        </button>
      </form>
    </details>
  </section>;
}
