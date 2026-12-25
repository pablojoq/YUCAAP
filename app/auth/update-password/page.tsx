import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { authLinkRedirect } from "@/lib/auth-rules";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const target = authLinkRedirect(await searchParams, "/auth/update-password");
  if (target) redirect(target);
  return <AuthForm mode="password" />;
}
