import type { AccountReport, AppNotification, ChatMessage, Post, User } from "@/context/AppContext";

export type RevealMode = "likes" | "time" | "public";
export type RevealSettings = { mode: RevealMode; likes?: number; minutes?: number };
export type ProfileDetails = { coverUrl?: string; linkUrl?: string; pinnedPostId?: number };
export type ModerationDecision = { id: number; targetKind: string; targetId: number; decision: string; reason: string; createdAt: number };
export type SocialStats = { registrations: number; activeAuthors: number; revealed: number; handled: number; averageReviewMinutes: number | null };
export type SocialSnapshot = {
  posts: Post[];
  preferences: { disabled: PreferenceKind[]; mutedPosts: number[] };
  restrictions: AccountRestriction[];
  directory: Omit<User, "image">[];
  messages: ChatMessage[];
  notifications: AppNotification[];
  accountReports: AccountReport[];
  watching: number[];
  bookmarks: number[];
  following: number[];
  followerCounts: Record<number, number>;
  followingCounts: Record<number, number>;
  blocked: number[];
  blockedBy: number[];
  tags: string[];
  profiles: Record<number, ProfileDetails>;
  moderationLog: ModerationDecision[];
};

export const POST_EDIT_WINDOW_MS = 15 * 60_000;
export const MESSAGE_EDIT_WINDOW_MS = 10 * 60_000;
export const CHAT_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥"] as const;

export function hashtags(text: string) {
  return [...new Set(text.toLowerCase().match(/#[\p{L}\p{N}_]{1,40}(?![\p{L}\p{N}_])/gu) ?? [])];
}

export const preferenceKinds = ["reveal", "comment", "mention", "message"] as const;
export type PreferenceKind = typeof preferenceKinds[number];
export const restrictionLabels = { warning: "Предупреждение", posts: "Ограничение публикаций", messages: "Ограничение переписки", ban: "Блокировка аккаунта" } as const;
export type RestrictionKind = keyof typeof restrictionLabels;
export type AccountRestriction = { id: number; userId: number; kind: RestrictionKind; reason: string; createdAt: number; endsAt: number | null };

export const MAX_POST_TAGS = 8;

export function normalizePostTag(value: string) {
  const tag = value.trim().toLowerCase().replace(/^#/, "");
  return /^[\p{L}\p{N}_]{1,40}$/u.test(tag) ? `#${tag}` : undefined;
}

export function postHashtags({ title, body, tags = [] }: Pick<Post, "title" | "body" | "tags">) {
  return [...new Set([...tags, ...hashtags(`${title} ${body}`)])];
}
