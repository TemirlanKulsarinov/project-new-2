"use client";

import { useState, type FormEvent } from "react";
import { inputClass, labelClass, primaryBtn } from "@/lib/ui";

export default function RecoveryForm() {
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    if (values.get("password") !== values.get("repeat")) { setStatus("Пароли не совпадают."); return; }
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/account/recover",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password:values.get("password")})});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      window.location.replace("/login?google=password-reset");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось сохранить пароль.");
      setBusy(false);
    }
  }
  return <form onSubmit={submit} className="grid gap-3">
    <label className={labelClass}>Новый пароль
      <input className={inputClass} type="password" name="password" minLength={8} maxLength={128} autoComplete="new-password" required />
    </label>
    <label className={labelClass}>Повторите пароль
      <input className={inputClass} type="password" name="repeat" minLength={8} maxLength={128} autoComplete="new-password" required />
    </label>
    {status && <p role="alert" className="text-sm text-red-600">{status}</p>}
    <button className={primaryBtn} disabled={busy}>{busy ? "Сохраняем…" : "Сохранить пароль"}</button>
  </form>;
}
