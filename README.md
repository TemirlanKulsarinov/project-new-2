# SecretSpace

Исходный код сайта находится в [new-project-2](new-project-2/README.md).

## Запуск

Из корня репозитория выполните команды. Требуется Node.js 22.13 или новее.

```bash
cd new-project-2
npm ci
npm run dev
```

Откройте [localhost:3000](http://localhost:3000). Инструкции для общей базы аккаунтов находятся в [разделе о Turso](new-project-2/README.md#общая-база-в-turso).

## Работа вдвоём

Рабочая ветка проекта — `main`. Один раз переключитесь на неё и настройте обновление без merge-коммитов:

```bash
git switch main
git config --local pull.ff only
git pull --ff-only origin main
```

Перед новой задачей обновите `main` через `git pull --ff-only origin main`. Когда изменения проверены и закоммичены, отправьте их через `git push origin main`. Если партнёр успел отправить изменения, выполните `git pull --rebase origin main`. Разрешите конфликты, если они возникнут, и повторите обычный push.

Для просмотра основной линии истории используйте `git log --first-parent --oneline`.
