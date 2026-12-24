import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { WEBSITE_DB_SCHEMA } from "@backend/lib/supabase/config";

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  "";

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes("your-project-ref")
);

/**
 * Server-side cookie-aware client scoped exclusively to the isolated `website` PostgreSQL schema.
 */
export async function createServerSideClient() {
  if (!isSupabaseConfigured) {
    return null;
  }

  const cookieStore = await cookies();

  // The database has no generated types yet, so rows are untyped here.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return createServerClient<any, typeof WEBSITE_DB_SCHEMA>(
    supabaseUrl,
    supabaseAnonKey,
    {
      db: { schema: WEBSITE_DB_SCHEMA },
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value, ...options });
          } catch {
            // Handled in server components
          }
        },
        remove(name: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value: "", ...options });
          } catch {
            // Handled in server components
          }
        },
      },
    }
  );
}
