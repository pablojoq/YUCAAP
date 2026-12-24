import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { serverSupabase } from "@/lib/supabase/server";
import { safeDestination } from "@/lib/auth-rules";
export async function GET(request: Request) {
  const url = new URL(request.url),
    db = await serverSupabase();
  const code = url.searchParams.get("code"),
    hash = url.searchParams.get("token_hash"),
    type = url.searchParams.get("type");
  const next = safeDestination(url.searchParams.get("next"));
  const result = code
    ? await db.auth.exchangeCodeForSession(code)
    : hash && ["recovery", "invite", "signup", "email"].includes(type ?? "")
      ? await db.auth.verifyOtp({
          token_hash: hash!,
          type: type as "recovery" | "invite" | "signup" | "email",
        })
      : null;
  if (!result || result.error)
    return NextResponse.redirect(
      new URL("/auth/update-password?invalid=1", url.origin),
    );
  const destination =
    type === "recovery"
      ? "/auth/update-password"
      : type === "invite"
        ? "/auth/invite"
        : next;
  if (destination === "/auth/update-password" || destination === "/auth/invite")
    (await cookies()).set("yuca-password-flow", result.data.user!.id, {
      httpOnly: true,
      secure: url.protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: 900,
    });
  return NextResponse.redirect(new URL(destination, url.origin));
}
