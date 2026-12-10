export const messageKinds = [
  ["all", "Все типы"],
  ["text", "Только текст"],
  ["image", "Фото"],
  ["video", "Видео"],
  ["audio", "Аудио и голосовые"],
  ["file", "Файлы"],
] as const;

export type MessageSearchHit = {
  id: number;
  scope: "peer" | "group";
  chatId: number;
  chat: string;
  route: string;
  sender: string;
  text: string;
  createdAt: string;
  files: {name: string; mimeType: string}[];
};
