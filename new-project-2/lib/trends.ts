import type { Post } from "@/context/AppContext";

export const TOPICS = [
  { name: "Работа и карьера", tag: "#работа", terms: ["работ", "дедлайн", "проект", "стартап", "команд", "собесед", "задач", "встреч"] },
  { name: "Дизайн и UX", tag: "#дизайн", terms: ["дизайн", "дизайнер", "макет", "интерфейс", "кнопк", "шрифт", "прототип", "пользоват"] },
  { name: "Технологии", tag: "#технологии", terms: ["модель", "данн", "код", "react", "next", "программ", "баг", "метрик"] },
  { name: "Город и поездки", tag: "#путешествия", terms: ["город", "путешеств", "астан", "алмат", "поезд", "прогул", "стран"] },
  { name: "Музыка и культура", tag: "#музыка", terms: ["музык", "трек", "бит", "альбом", "звук", "сэмпл", "книг"] },
];

export const PERIODS = [
  { id: "today", label: "Сегодня" },
  { id: "week", label: "Неделя" },
  { id: "month", label: "Месяц" },
] as const;

export type TrendPeriod = typeof PERIODS[number]["id"];

export function postsInPeriod(posts: Post[], period: TrendPeriod, now: Date) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (period === "week") start.setDate(start.getDate() - 6);
  if (period === "month") start.setDate(start.getDate() - 29);
  return posts.filter((post) => post.createdAt >= +start && post.createdAt <= +now);
}

export function trendScore(post: Post) {
  return post.likes + post.comments.length * 3;
}

export function rankAuthors(posts: Post[]) {
  const authors = new Map<number, { userId: number; likes: number; comments: number; posts: number; score: number }>();
  for (const post of posts) {
    const author = authors.get(post.userId) ?? { userId: post.userId, likes: 0, comments: 0, posts: 0, score: 0 };
    author.posts++;
    author.likes += post.likes;
    author.comments += post.comments.length;
    author.score += trendScore(post);
    authors.set(post.userId, author);
  }
  return [...authors.values()].sort((a, b) => b.score - a.score || b.posts - a.posts || a.userId - b.userId);
}

export function rankTopics(posts: Post[]) {
  return TOPICS.map((topic) => ({
    ...topic,
    count: posts.filter((post) => {
      const text = `${post.title} ${post.body}`.toLowerCase();
      return topic.terms.some((term) => text.includes(term));
    }).length,
  })).sort((a, b) => b.count - a.count);
}

export const FEED_ROTATION_KEY = "secretspace-feed-rotation";
