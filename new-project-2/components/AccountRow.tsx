import Link from "next/link";
import type { User } from "@/context/AppContext";
import Avatar from "@/components/Avatar";
import FollowButton from "@/components/FollowButton";
import VerifiedBadge from "@/components/VerifiedBadge";
import { plural } from "@/lib/format";

export default function AccountRow({ user, followers }: { user: User; followers: number }) {
  return (
    <div className="flex items-center gap-3 border-b border-gray-100 px-5 py-4 last:border-b-0 dark:border-neutral-800">
      <Link href={`/u/${user.username}`} aria-label={`Профиль ${user.username}`} className="shrink-0">
        <Avatar src={user.image} sizeClass="w-12 h-12" />
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={`/u/${user.username}`} className="flex items-center gap-1 font-bold text-black hover:underline dark:text-white">
          <span className="truncate">{user.firstName} {user.lastName}</span>
          {user.verified && <VerifiedBadge className="w-4 h-4 shrink-0" />}
        </Link>
        <p className="truncate text-sm text-gray-500 dark:text-neutral-400">@{user.username}</p>
        <p className="text-xs text-gray-400 dark:text-neutral-500">
          {followers} {plural(followers, ["подписчик", "подписчика", "подписчиков"])}
        </p>
      </div>
      <FollowButton userId={user.id} />
    </div>
  );
}
