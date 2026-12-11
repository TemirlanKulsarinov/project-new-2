import type { FileAttachment } from "@/lib/mediaStore";

export async function uploadSocialFiles(files: File[]): Promise<FileAttachment[]> {
  const uploaded: FileAttachment[] = [];
  for (const file of files) {
    const body = new FormData();
    body.set("file", file);
    const response = await fetch("/api/social/media", { method:"POST", body });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error ?? "Не удалось загрузить вложение.");
    }
    uploaded.push(await response.json());
  }
  return uploaded;
}

export const socialMediaUrl = (id: string) => `/api/social/media/${encodeURIComponent(id)}`;

export function uploadSocialFile(file: File, signal: AbortSignal, onProgress: (percent: number)=>void, forPost = false): Promise<FileAttachment> {
  return new Promise((resolve,reject)=>{
    if (signal.aborted) {
      reject(new DOMException("Загрузка отменена.", "AbortError"));
      return;
    }
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    signal.addEventListener("abort",abort,{once:true});
    request.open("POST","/api/social/media");
    request.responseType = "json";
    request.timeout = 180_000;
    request.upload.onprogress = (event)=>{
      if (event.lengthComputable) onProgress(Math.min(99,Math.round(event.loaded/event.total*100)));
    };
    request.onload = ()=>{
      const data = request.response;
      if (request.status >= 200 && request.status < 300 && data?.id) resolve(data);
      else reject(new Error(data?.error ?? "Не удалось загрузить вложение."));
    };
    request.onerror = () => reject(new Error("Соединение прервано. Повторите загрузку."));
    request.ontimeout = () => reject(new Error("Загрузка заняла слишком много времени. Повторите её."));
    request.onabort = () => reject(new DOMException("Загрузка отменена.", "AbortError"));
    request.onloadend = () => signal.removeEventListener("abort",abort);
    const body = new FormData();
    body.set("file",file);
    if (forPost) body.set("purpose","post");
    request.send(body);
  });
}
