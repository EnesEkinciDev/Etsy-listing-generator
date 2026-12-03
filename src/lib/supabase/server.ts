import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { env } from "@/lib/config/env";

/** Kullanıcı oturumuyla (RLS uygulanır) çalışan Supabase istemcisi. */
export async function createSupabaseServerClient(): Promise<SupabaseClient> {
  const e = env();
  if (!e.NEXT_PUBLIC_SUPABASE_URL || !e.NEXT_PUBLIC_SUPABASE_ANON_KEY) throw new Error("Supabase yapılandırılmadı.");
  const cookieStore = await cookies();
  return createServerClient(e.NEXT_PUBLIC_SUPABASE_URL, e.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) cookieStore.set(name, value, options);
        } catch {
          // Server Component içinden çağrıldığında çerez yazılamaz; proxy.ts oturumu yeniler.
        }
      },
    },
  });
}

/**
 * service_role istemcisi — RLS'i bypass eder. YALNIZCA arka plan işleri ve
 * worker'lar için. Asla istemci tarafına aktarılmaz.
 */
export function createSupabaseServiceClient(): SupabaseClient {
  const e = env();
  if (!e.NEXT_PUBLIC_SUPABASE_URL || !e.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Supabase service role yapılandırılmadı.");
  return createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}
