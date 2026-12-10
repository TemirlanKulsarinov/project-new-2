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

export function removeStorageObjects(ids: string[]) {
  const base = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_STORAGE_KEY?.trim();
  if (!base || !key) throw new SocialError("Хранилище не настроено.",503);
  const url = new URL(`/storage/v1/object/${bucket}`,base);
  if (url.protocol !== "https:") throw new SocialError("Storage требует HTTPS.",503);
  return fetch(url,{
    method:"DELETE",
    body:JSON.stringify({prefixes:ids}),
    headers:{
      apikey:key, "Content-Type":"application/json",
      ...(key.startsWith("sb_secret_") ? {} : {Authorization:`Bearer ${key}`}),
    },
    signal:AbortSignal.timeout(10000),
    cache:"no-store",
  });
}
