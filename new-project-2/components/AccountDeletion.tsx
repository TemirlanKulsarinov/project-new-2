"use client";

import { useContext, useId, useRef, useState } from "react";
import { AppContext, DRAFT_KEY } from "@/context/AppContext";
import UserSearchPicker from "@/components/UserSearchPicker";
import { clearAccountDraftMedia } from "@/lib/mediaStore";
import { inputClass } from "@/lib/ui";

const consequence = "Аккаунт, публикации и сообщения будут удалены. Все сессии завершатся. Восстановить аккаунт нельзя.";
const deleteButton = "w-fit rounded-full bg-red-700 px-4 py-2 font-semibold text-white transition-colors hover:bg-red-800 disabled:opacity-50";

export default function AccountDeletion({moderation=false}: {moderation?:boolean}) {
  const {currentUser,users,isModerator} = useContext(AppContext);
  const [target,setTarget] = useState<number | null>(null);
  const [confirmation,setConfirmation] = useState("");
  const [password,setPassword] = useState("");
  const [reason,setReason] = useState("");
  const [error,setError] = useState("");
  const [pending,setPending] = useState(false);
  const submitting = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  if (!currentUser.id || moderation && !isModerator) return null;

  const account = moderation ? target === null ? undefined : users[target] : currentUser;
  const sameName = confirmation.trim().toLowerCase().replace(/^@/,"") === account?.username;
  const canSubmit = !pending && !!account && (moderation ? !!reason.trim() : sameName && password.length>=8);

  const remove = async () => {
    if (submitting.current || !account || !canSubmit || moderation && !dialog.current?.open) return;
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/account",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify(moderation
          ? {action:"deleteOther",userId:account.id,username:account.username,reason}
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
  };

  return <section className="border-t border-gray-200 p-5 dark:border-neutral-800">
    <details open={moderation || undefined} className={`mx-auto max-w-lg ${moderation ? "group rounded-2xl border border-rose-200/80 bg-rose-50/50 p-4 dark:border-rose-900/70 dark:bg-rose-950/15 sm:p-5" : ""}`}>
      <summary className={`cursor-pointer font-semibold text-red-700 dark:text-red-400 ${moderation ? "flex list-none items-center justify-between gap-3 focus-visible:outline-2 [&::-webkit-details-marker]:hidden" : ""}`}>
        {moderation ? "Удаление аккаунтов" : "Удаление аккаунта"}
        {moderation && <span aria-hidden="true" className="text-lg leading-none transition-transform group-open:rotate-45 motion-reduce:transition-none">+</span>}
      </summary>
      <form className="mt-3 grid gap-3 text-sm" onSubmit={event => {
        event.preventDefault();
        if (!canSubmit) return;
        if (moderation) {
          setError("");
          dialog.current?.showModal();
        } else void remove();
      }}>
        {moderation ? <>
          <UserSearchPicker value={target} onChange={id => {setTarget(id);setError("");}} disabled={pending} />
          <label className="grid gap-1 font-medium">Причина удаления
            <textarea className={inputClass} required maxLength={300} rows={2} disabled={pending}
              value={reason} onChange={event => setReason(event.target.value)} />
          </label>
        </> : <>
          <p>{consequence}</p>
          <label className="grid gap-1">Повторите логин {account && `@${account.username}`}
            <input required autoComplete="off" maxLength={21} disabled={pending} className={inputClass}
              value={confirmation} onChange={event => setConfirmation(event.target.value)} />
          </label>
          <label className="grid gap-1">Текущий пароль
            <input type="password" required autoComplete="current-password" minLength={8} maxLength={128} disabled={pending}
              className={inputClass} value={password} onChange={event => setPassword(event.target.value)} />
          </label>
          {error && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}
        </>}
        <button type="submit" className={deleteButton} disabled={!canSubmit}>
          {pending ? "Удаляем…" : moderation ? "Перейти к подтверждению" : "Удалить мой аккаунт"}
        </button>
      </form>
      {moderation && <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
        onCancel={event => { if (submitting.current) event.preventDefault(); }}
        className="modal-panel m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md space-y-4 overflow-y-auto rounded-2xl border border-rose-200 bg-white p-5 text-gray-950 shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-sm dark:border-rose-900 dark:bg-neutral-900 dark:text-white">
        <h2 id={titleId} className="break-words text-xl font-bold">Удалить @{account?.username}?</h2>
        <p id={descriptionId} className="text-sm text-gray-600 dark:text-neutral-300">{consequence}</p>
        <p className="break-words rounded-xl bg-rose-50 px-3 py-2 text-sm dark:bg-rose-950/35"><strong>Причина</strong> · {reason.trim()}</p>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 text-sm">
          <button type="button" disabled={pending} className="rounded-full border px-4 py-2 font-semibold" onClick={() => dialog.current?.close()}>Отмена</button>
          <button type="button" disabled={!canSubmit} className={deleteButton} onClick={() => void remove()}>
            {pending ? "Удаляем…" : "Удалить аккаунт"}
          </button>
        </div>
      </dialog>}
    </details>
  </section>;
}
