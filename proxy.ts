import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  if (
    process.env.YUCA_DEMO_MODE === "1" ||
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    request.nextUrl.pathname === "/offline"
  ) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
  type CookieWrite = {
    name: string;
    value: string;
    options: Parameters<typeof response.cookies.set>[2];
  };
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (items: CookieWrite[]) => {
          items.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          items.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const { data } = await supabase.auth.getUser();
  const isPublic =
    request.nextUrl.pathname.startsWith("/acceso") ||
    request.nextUrl.pathname.startsWith("/auth/");
  if (
    !data.user &&
    !isPublic &&
    !request.nextUrl.pathname.startsWith("/api/cron")
  ) {
    if (request.nextUrl.pathname.startsWith("/api/"))
      return NextResponse.json(
        { error: "Vuelve a iniciar sesión para continuar." },
        { status: 401 },
      );
    const url = request.nextUrl.clone();
    url.pathname = "/acceso";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  if (data.user && request.nextUrl.pathname === "/acceso") {
    const url = request.nextUrl.clone();
    url.pathname = "/bienvenida";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|icon.svg|sw.js|manifest.webmanifest).*)",
  ],
};
