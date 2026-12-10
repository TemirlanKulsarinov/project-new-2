import Link from "next/link";
import type { Post } from "@/context/AppContext";
import { postHashtags } from "@/lib/social";

export default function PostTags({ post }: { post: Pick<Post, "title" | "body" | "tags"> }) {
  const tags = postHashtags(post);
  if (!tags.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
      {tags.map((tag) => (
        <Link key={tag} href={`/tag/${encodeURIComponent(tag.slice(1))}`} onClick={(event) => event.stopPropagation()}
          className="break-all text-sm font-semibold text-purple-700 hover:underline dark:text-purple-300">{tag}</Link>
      ))}
    </div>
  );
}
