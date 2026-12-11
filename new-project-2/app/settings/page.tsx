import ProfileSettings from "@/components/ProfileSettings";
import { googleConfig } from "@/lib/server/googleAccounts";

export default async function SettingsPage({ searchParams }: {
  searchParams: Promise<{ google?: string | string[] }>;
}) {
  const { google } = await searchParams;
  return <ProfileSettings googleEnabled={Boolean(googleConfig())} googleStatus={typeof google === "string" ? google : undefined} />;
}
