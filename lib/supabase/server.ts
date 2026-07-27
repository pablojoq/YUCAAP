import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function serverSupabase() {
  const store = await cookies();
  type CookieWrite = {
    name: string;
    value: string;
    options: Parameters<typeof store.set>[2];
  };
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (items: CookieWrite[]) => {
          try {
            items.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            // Los Server Components no pueden escribir cookies; middleware las refresca.
          }
        },
      },
    },
  );
}
