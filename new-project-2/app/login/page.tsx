import AuthPage, { type AuthPageParams } from "@/components/AuthPage";

export default function LoginPage({ searchParams }: { searchParams: AuthPageParams }) {
  return <AuthPage searchParams={searchParams} />;
}
