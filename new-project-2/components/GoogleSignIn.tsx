const messages: Record<string, string> = {
  expired: "Запрос устарел. Нажмите кнопку Google ещё раз.",
  cancelled: "Вход через Google отменён.",
  email: "Для входа нужен подтверждённый адрес Gmail или Google Workspace.",
  existing: "Эта почта уже используется в SecretSpace. Войдите по паролю и подключите Google в настройках профиля.",
  limit: "В этом браузере уже сохранено 12 аккаунтов. Выйдите из одного, чтобы освободить место.",
  failed: "Не удалось завершить вход через Google. Попробуйте ещё раз.",
  "recovery-unavailable": "Для этого Google-аккаунта не найден связанный профиль SecretSpace.",
  "password-reset": "Пароль обновлён. Войдите снова.",
  linked: "Google подключён. Теперь через него можно войти в этот аккаунт.",
  "link-mismatch": "Привязка не выполнена. Выберите Google-аккаунт с той же почтой, что в профиле SecretSpace.",
};

export function GoogleStatus({ status }: { status?: string }) {
  const text = status && Object.hasOwn(messages, status) ? messages[status] : null;
  if (!text) return null;
  const success = status === "linked" || status === "password-reset";
  return <p role={success ? "status" : "alert"} className={success
    ? "text-sm text-green-700 dark:text-green-300" : "text-sm text-red-600 dark:text-red-400"}>{text}</p>;
}

export function GoogleSignIn({ mode, next, alternate = false }: {
  mode: "register" | "login" | "link" | "recover"; next?: string; alternate?: boolean;
}) {
  return (
    <form action="/api/account/google" method="post">
      <input type="hidden" name="mode" value={mode} />
      {next && <input type="hidden" name="next" value={next} />}
      <button type="submit" className="flex w-full items-center justify-center gap-2 rounded-full border border-gray-300 px-4 py-2.5 text-sm font-semibold transition-colors hover:border-purple-500 hover:bg-purple-50 focus-visible:outline-2 focus-visible:outline-purple-500 dark:border-neutral-700 dark:hover:border-purple-400 dark:hover:bg-purple-950/45">
        {mode === "recover" ? "Подтвердить почту через Google" : mode === "link" ? "Подключить вход через Google" : alternate ? "Выбрать другой Google-аккаунт" : "Продолжить с Google"}
      </button>
    </form>
  );
}
