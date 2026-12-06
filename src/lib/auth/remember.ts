/**
 * “Beni hatırla”. İşaretliyse oturum çerezleri kalıcıdır (Supabase varsayılanı
 * ~400 gün; yerel mod 30 gün). İşaretli değilse çerezler tarayıcı oturumu
 * çerezidir: tarayıcı kapanınca giriş düşer.
 *
 * Seçim `vf_remember` çerezinde tutulur ("0" = hatırlama). Supabase oturumu
 * proxy.ts'de her yenilendiğinde aynı kural uygulanır; aksi halde yenileme
 * çerezleri yeniden kalıcı yapardı. Saf mantık: proxy (edge) ve sunucu kullanır.
 */
export const REMEMBER_COOKIE = "vf_remember";

export const rememberFromCookie = (value: string | undefined) => value !== "0";

type CookieOpts = { maxAge?: number; expires?: Date | number | string } & Record<string, unknown>;

/** Hatırlanmayan oturumda süre alanlarını kaldırır (silme çerezleri, maxAge 0, dokunulmaz). */
export function applyRemember<T extends CookieOpts | undefined>(options: T, remember: boolean): T {
  if (remember || !options || options.maxAge === 0) return options;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { maxAge, expires, ...rest } = options;
  return rest as T;
}
