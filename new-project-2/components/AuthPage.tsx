import { cookies } from "next/headers";
import AccountForm from "@/components/AccountForm";
import { googleConfig, googleCookie, googleRegistration, safeNext } from "@/lib/server/googleAccounts";

export type AuthPageParams = Promise<{ google?: string | string[]; next?: string | string[] }>;

export default async function AuthPage({ registering = false, searchParams }: {
  registering?: boolean; searchParams: AuthPageParams;
}) {
  const params = await searchParams;
  const config = googleConfig();
  const registration = registering && config
    ? await googleRegistration((await cookies()).get(googleCookie(config, "registration"))?.value)
    : null;
  const next = safeNext(typeof params.next === "string" ? params.next : null);
  return <AccountForm key={registration?.email ?? "unverified"} registering={registering} email={registration?.email}
    googleEnabled={Boolean(config)} googleStatus={typeof params.google === "string" ? params.google : undefined} next={next} />;
}
