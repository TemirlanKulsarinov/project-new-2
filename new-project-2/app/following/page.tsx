"use client";
import React, { useContext, useState } from "react";
import { AppContext, User } from "@/context/AppContext";
import AccountRow from "@/components/AccountRow";
import { matchesUser, userSearchTerms } from "@/lib/search";
import BackBar from "@/components/BackBar";
import { cardClass, inputClass } from "@/lib/ui";

export default function FollowingPage() {
  const { ready, users, currentUser, followingIds, followerCounts, blockedUserIds, blockedByUserIds } = useContext(AppContext);
  const [query, setQuery] = useState("");
  const terms = userSearchTerms(query);
  const followedUsers = followingIds
    .map((id) => users[id])
    .filter(
      (user): user is User =>
        !!user && !blockedUserIds.includes(user.id) && !blockedByUserIds.includes(user.id)
    );
  const discoverableUsers = Object.values(users)
    .filter(
      (user) =>
        user.id !== currentUser.id &&
        !blockedUserIds.includes(user.id) &&
        !blockedByUserIds.includes(user.id)
    )
    .sort((a, b) => (followerCounts[b.id] ?? 0) - (followerCounts[a.id] ?? 0));
  const suggestions = discoverableUsers.filter((user) => !followingIds.includes(user.id)).slice(0, 8);
  const results = terms.length ? discoverableUsers.filter((user) => matchesUser(user, terms)) : [];

  return (
    <div className={cardClass}>
      <BackBar label="В ленту" />
      <div className="border-b border-gray-200 px-5 py-5 dark:border-neutral-800">
        <h1 className="text-2xl font-black text-black dark:text-white">Подписки</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-neutral-400">
          Подписывайтесь на авторов. В персональной ленте показываются только их раскрытые посты — анонимные публикации остаются анонимными.
        </p>
        <label className="mt-4 block">
          <span className="sr-only">Поиск пользователей</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Поиск по имени или @логину"
            className={inputClass}
          />
        </label>
      </div>

      {!ready ? (
        <div className="p-8 text-center text-sm text-gray-500 dark:text-neutral-400">Загружаем подписки…</div>
      ) : terms.length ? (
        <section aria-labelledby="search-results-heading">
          <h2 id="search-results-heading" role="status" className="px-5 py-3 text-sm font-bold text-gray-700 dark:text-gray-200">
            {results.length ? `Найдено пользователей · ${results.length}` : "Пользователи не найдены"}
          </h2>
          {results.map((user) => (
            <AccountRow key={user.id} user={user} followers={followerCounts[user.id] ?? 0} />
          ))}
        </section>
      ) : (
        <>
          <section aria-labelledby="following-heading">
            <h2 id="following-heading" className="border-b border-gray-200 px-5 py-3 text-sm font-bold text-gray-700 dark:border-neutral-800 dark:text-gray-200">
              Вы подписаны · {followedUsers.length}
            </h2>
            {followedUsers.length ? (
              followedUsers.map((user) => (
                <AccountRow key={user.id} user={user} followers={followerCounts[user.id] ?? 0} />
              ))
            ) : (
              <p className="px-5 py-8 text-center text-sm text-gray-500 dark:text-neutral-400">
                Пока нет подписок. Найдите интересных авторов в рекомендациях ниже.
              </p>
            )}
          </section>

          <section aria-labelledby="suggestions-heading">
            <h2 id="suggestions-heading" className="border-y border-gray-200 px-5 py-3 text-sm font-bold text-gray-700 dark:border-neutral-800 dark:text-gray-200">
              Кого читать
            </h2>
            {suggestions.length ? (
              suggestions.map((user) => (
                <AccountRow key={user.id} user={user} followers={followerCounts[user.id] ?? 0} />
              ))
            ) : (
              <p className="px-5 py-8 text-center text-sm text-gray-500 dark:text-neutral-400">
                Вы уже подписаны на всех авторов.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
