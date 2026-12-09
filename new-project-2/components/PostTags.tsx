import Link from "next/link";
import { hashtags } from "@/lib/social";

export default function PostTags({ title, body }: { title: string; body: string }) {
  const tags = hashtags(`${title} ${body}`);
  if (!tags.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
      {tags.map((tag) => (
        <Link key={tag} href={`/search?q=${encodeURIComponent(tag)}`} onClick={(event) => event.stopPropagation()}
          className="break-all text-sm font-semibold text-purple-700 hover:underline dark:text-purple-300">{tag}</Link>
      ))}
    </div>
  );
}
