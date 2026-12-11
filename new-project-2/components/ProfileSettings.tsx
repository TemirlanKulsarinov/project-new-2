"use client";
import Link from "next/link";
import React, { useContext, useState } from "react";
import { useRouter } from "next/navigation";
import { AppContext, type User } from "@/context/AppContext";
import { preferenceKinds } from "@/lib/social";
import SearchPicker from "@/components/SearchPicker";
import { GoogleSignIn, GoogleStatus } from "@/components/GoogleSignIn";
import ActiveSessions from "@/components/ActiveSessions";
import AccountDeletion from "@/components/AccountDeletion";
import Avatar from "@/components/Avatar";
import BackBar from "@/components/BackBar";
import PostSkeleton from "@/components/PostSkeleton";
import { cardClass, inputClass, labelClass, primaryBtn } from "@/lib/ui";

export default function ProfileSettings({ googleEnabled, googleStatus }: { googleEnabled: boolean; googleStatus?: string }) {
  const { ready, currentUser, preferences, setNotificationKind } = useContext(AppContext);
  return (
    <div className={cardClass}>
      <BackBar />
      {ready ? <SettingsForm key={currentUser.id} currentUser={currentUser} /> : <PostSkeleton />}
      {ready && <fieldset id="notifications" className="mx-auto grid max-w-lg gap-3 border-t border-gray-200 p-5 dark:border-neutral-800">
        <legend className="text-lg font-bold">Уведомления</legend>
        {preferenceKinds.map((kind) => <label key={kind} className="flex items-center gap-3 text-sm">
          <input type="checkbox" checked={!preferences.disabled.includes(kind)}
            onChange={(event) => setNotificationKind(kind,event.currentTarget.checked)} />
          {{reveal:"Раскрытия авторов",comment:"Комментарии и ответы",mention:"Упоминания",message:"Личные сообщения"}[kind]}
        </label>)}
      </fieldset>}
      {ready && googleEnabled && <section className="mx-auto grid max-w-lg gap-3 border-t border-gray-200 p-5 dark:border-neutral-800">
        <h2 className="text-lg font-bold">Вход через Google</h2>
        <p className="text-sm text-gray-600 dark:text-neutral-300">Для привязки выберите Google-аккаунт с той же почтой, что в SecretSpace.</p>
        <GoogleStatus status={googleStatus} />
        <GoogleSignIn mode="link" />
      </section>}
      {ready && <ActiveSessions key={currentUser.id} />}
      {ready && <AccountDeletion key={currentUser.id} />}
      {ready && <Link href="/reports" className="block px-5 pt-5 font-semibold underline">Мои жалобы</Link>}
      {ready && <Link href="/appeals" className="block p-5 font-semibold underline">Ограничения и апелляции</Link>}
    </div>
  );
}

function SettingsForm({ currentUser }: { currentUser: User }) {
  const router = useRouter();
  const { updateUser, profileDetails, updateProfileDetails, posts } = useContext(AppContext);
  const [firstName, setFirstName] = useState(currentUser.firstName);
  const [lastName, setLastName] = useState(currentUser.lastName);
  const [bio, setBio] = useState(currentUser.bio);
  const details = profileDetails[currentUser.id];
  const [coverUrl, setCoverUrl] = useState(details?.coverUrl ?? "");
  const [linkUrl, setLinkUrl] = useState(details?.linkUrl ?? "");
  const [pinnedPostId, setPinnedPostId] = useState(details?.pinnedPostId);
  const pinnablePosts = posts.filter((post) => post.userId === currentUser.id && !post.isAnonymous);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !firstName.trim() || !lastName.trim()) return;
    setSaving(true);
    const saved = await updateUser(currentUser.id, firstName.trim(), lastName.trim(), bio);
    if (saved && await updateProfileDetails({ coverUrl, linkUrl, pinnedPostId })) router.push(`/u/${currentUser.username}`);
    else setSaving(false);
  };

  return (
    <form onSubmit={submit} className="p-5 flex flex-col gap-4 max-w-lg mx-auto">
      <div>
        <h1 className="text-2xl font-black text-black dark:text-white">Настройки профиля</h1>
        <p className="text-sm text-gray-500 dark:text-neutral-400 mt-1">Изменения сохраняются в аккаунте.</p>
      </div>

      <div className="flex items-center gap-4">
        <Avatar src={currentUser.image} sizeClass="w-16 h-16" />
        <div>
          <div className="font-bold text-black dark:text-white">@{currentUser.username}</div>
          <div className="text-xs text-gray-500 dark:text-neutral-400">Имя пользователя изменить нельзя</div>
        </div>
      </div>

      <div className="flex gap-4">
        <div className="flex-1">
          <label className={labelClass} htmlFor="st-first">Имя</label>
          <input id="st-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} required maxLength={30} className={`${inputClass} font-medium`} />
        </div>
        <div className="flex-1">
          <label className={labelClass} htmlFor="st-last">Фамилия</label>
          <input id="st-last" value={lastName} onChange={(e) => setLastName(e.target.value)} required maxLength={30} className={`${inputClass} font-medium`} />
        </div>
      </div>
      <div>
        <label className={labelClass} htmlFor="st-bio">О себе</label>
        <textarea id="st-bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={200} className={`${inputClass} min-h-[100px] resize-none`} />
      </div>

      <label className={labelClass}>Обложка профиля
        <input type="url" maxLength={400} value={coverUrl} onChange={(event) => setCoverUrl(event.target.value)}
          placeholder="https://… адрес изображения" className={inputClass} />
      </label>
      <label className={labelClass}>Ссылка в профиле
        <input type="url" maxLength={400} value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)}
          placeholder="https://…" className={inputClass} />
      </label>
      <SearchPicker label="Закреплённый пост" placeholder="Поиск по заголовку" value={pinnedPostId ?? null}
        options={pinnablePosts.map(({id,title}) => ({value:id,label:title}))}
        onChange={value => setPinnedPostId(value ?? undefined)} disabled={saving} clearLabel="Снять закрепление" preserveSelection />
      <div className="flex justify-end pt-1">
        <button type="submit" disabled={saving} className={`${primaryBtn} outline-2 outline-offset-2 outline-transparent transition-[outline-color] hover:outline-violet-500 focus-visible:outline-violet-500`}>{saving ? "Сохраняем…" : "Сохранить"}</button>
      </div>
    </form>
  );
}
