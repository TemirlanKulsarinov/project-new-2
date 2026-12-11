import AuthPage, { type AuthPageParams } from "@/components/AuthPage";

export default function RegisterPage({ searchParams }: { searchParams: AuthPageParams }) {
  return <AuthPage registering searchParams={searchParams} />;
}
