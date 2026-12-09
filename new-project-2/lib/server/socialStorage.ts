import { SocialError } from "@/lib/server/social";

const bucket = "secretspace-media";

export function storageRequest(id: string, method: "GET" | "POST" | "DELETE", options?: {body?: Blob; mimeType?: string; range?: string}) {
  const base = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_STORAGE_KEY?.trim();
  if (!base || !key) throw new SocialError("Добавьте SUPABASE_URL и серверный ключ SUPABASE_STORAGE_KEY для загрузки файлов.", 503);
  const route = method === "GET" ? "object/authenticated" : "object";
  const url = new URL(`/storage/v1/${route}/${bucket}/${id}`,base);
  if (url.protocol !== "https:") throw new SocialError("Storage требует HTTPS.",503);
  return fetch(url,{
    method,
    body: options?.body,
    headers: {
      apikey:key,
      ...(key.startsWith("sb_secret_") ? {} : {Authorization:`Bearer ${key}`}),
      ...(options?.mimeType ? {"Content-Type":options.mimeType} : {}),
      ...(options?.range ? {Range:options.range} : {}),
    },
    cache:"no-store",
  });
}
