import sharp from "sharp";
import { NextRequest, NextResponse } from "next/server";
import { database } from "@/lib/server/accounts";
import { originAllowed } from "@/lib/server/requests";
import { SocialError, socialActor } from "@/lib/server/social";
import { removeStorageObjects, storageRequest } from "@/lib/server/socialStorage";

const max = 25 * 1024 * 1024;

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return NextResponse.json({error:"Запрос отклонён."},{status:403});
  let id: string | undefined;
  try {
    const actor = await socialActor(request);
    const size = Number(request.headers.get("content-length"));
    if (!size || size > max + 64 * 1024) throw new SocialError("Размер вложения должен быть не более 25 МБ.",413);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || !file.size || file.size > max) throw new SocialError("Добавьте файл размером до 25 МБ.");
    const forPost = form.get("purpose") === "post";
    let name = file.name.slice(0,160);
    let contents: Blob = file;
    let privacySafe = false;
    let mimeType = /^[\w.+-]+\/[\w.+-]+$/i.test(file.type) ? file.type : "application/octet-stream";
    if (forPost && mimeType.startsWith("image/")) {
      try {
        const image = sharp(await file.arrayBuffer(), { animated: true, limitInputPixels: 24_000_000 });
        const metadata = await image.metadata();
        if (!metadata.format || !["jpeg","png","gif","webp","heif","tiff","avif"].includes(metadata.format)) throw new Error("Format");
        const converted = await image.rotate().webp({quality:88}).toBuffer();
        if (converted.byteLength > max) throw new Error("Size");
        contents = new Blob([Uint8Array.from(converted)], {type:"image/webp"});
        mimeType = "image/webp";
        name = "Фото.webp";
        privacySafe = true;
      } catch {
        throw new SocialError("Фото не удалось очистить. Попробуйте JPG, PNG или WebP меньшего размера.",422);
      }
    }
    const db = database();
    const {rows} = await db.query<{id:string}>(`
      INSERT INTO public.social_media (owner_id,name,mime_type,bytes,privacy_safe) VALUES ($1,$2,$3,$4,$5) RETURNING id
    `,[actor.id,name,mimeType,contents.size,privacySafe]);
    id=rows[0].id;
    const response = await storageRequest(id,"POST",{body:contents,mimeType});
    if (!response.ok) {
      console.error("Storage upload:",response.status);
      throw new SocialError("Хранилище не приняло вложение.",502);
    }
    const updated = await db.query("UPDATE public.social_media SET ready=true WHERE id=$1",[id]);
    if (!updated.rowCount) throw new SocialError("Аккаунт больше недоступен.",410);
    return NextResponse.json({id,name,mimeType,size:contents.size,remote:true},{status:201});
  } catch (error) {
    if (id) {
      const failedId = id;
      await Promise.allSettled([
        database().query("DELETE FROM public.social_media WHERE id=$1 AND NOT ready",[failedId]),
        Promise.resolve().then(()=>removeStorageObjects([failedId])),
      ]);
    }
    if (!(error instanceof SocialError)) console.error("Media API:",error);
    return NextResponse.json({error:error instanceof SocialError ? error.message : "Не удалось загрузить файл."},
      {status:error instanceof SocialError ? error.status : 500});
  }
}
