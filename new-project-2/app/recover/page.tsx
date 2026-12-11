import Link from "next/link";
import { cookies } from "next/headers";
import { GoogleSignIn, GoogleStatus } from "@/components/GoogleSignIn";
import RecoveryForm from "@/components/RecoveryForm";
import { googleConfig, googleCookie } from "@/lib/server/googleAccounts";
import { cardClass } from "@/lib/ui";

export default async function RecoverPage({searchParams}: {searchParams:Promise<{google?:string}>}) {
  const {google} = await searchParams;
  const config = googleConfig();
  const verified = config && (await cookies()).has(googleCookie(config,"recovery"));
  return <div className={cardClass}>
    <section className="mx-auto grid max-w-md gap-4 p-6">
      <h1 className="text-2xl font-black">Восстановление доступа</h1>
      <GoogleStatus status={google} />
      {verified ? <><p className="text-sm">Новый пароль завершит все сеансы этого аккаунта.</p><RecoveryForm /><GoogleSignIn mode="recover" /></>
        : config ? <><p className="text-sm">Выберите Google-аккаунт, который привязан к профилю SecretSpace.</p><GoogleSignIn mode="recover" /></>
        : <p className="text-sm">Восстановление будет доступно после подключения Google.</p>}
      <Link href="/login" className="text-sm font-semibold underline">Вернуться ко входу</Link>
    </section>
  </div>;
}
