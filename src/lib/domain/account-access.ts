import { z } from "zod";

/** Hesap erişimi: şifre kuralı, Supabase Auth hata çevirileri ve davet sonucu metinleri (saf mantık). */
export const passwordField = z.string().min(12, "Şifre en az 12 karakter olmalı.").max(72, "Şifre en fazla 72 karakter olabilir.");

/** Supabase Auth hatasını Türkçe ve ne yapılacağını söyleyen bir mesaja çevirir. */
export function authErrorMessage(e: { code?: string; message?: string } | null | undefined): string {
  switch (e?.code) {
    case "over_email_send_rate_limit":
      return "E-posta gönderim sınırına ulaşıldı. Bir saat sonra tekrar deneyin ya da ana paneldeki “Kullanıcılar & yetkiler” sayfasından bağlantı oluşturun.";
    case "over_request_rate_limit":
      return "Çok sık denendi. Bir dakika sonra tekrar deneyin.";
    case "email_address_not_authorized":
      return "Supabase'in varsayılan e-posta servisi bu adrese gönderim yapmıyor. Ana paneldeki “Kullanıcılar & yetkiler” sayfasından bağlantı oluşturup kişiye kendiniz iletin.";
    case "weak_password":
      return "Şifre çok zayıf. Daha uzun, tahmin edilmesi zor bir şifre seçin.";
    case "same_password":
      return "Yeni şifre eskisiyle aynı olamaz.";
    case "user_not_found":
      return "Hesap bulunamadı.";
    default:
      return e?.message || "bilinmeyen hata";
  }
}

export interface InviteResult {
  /** Bu istekte davet e-postası gitti mi (ilk ya da yeniden). */
  invited: boolean;
  /** Hesap var ama davetini hiç kabul etmemiş. */
  pending: boolean;
  /** Bekleyen hesaba davet yeniden gönderilemediyse nedeni. */
  emailError: string | null;
}

/** Hesap zaten varken gösterilecek açıklama. Davetini kabul etmemiş kişiye "mevcut şifresi" denmez. */
export function existingAccountNote(email: string, r: InviteResult): string {
  if (!r.pending) return `${email} zaten kayıtlı; mevcut şifresiyle giriş yapabilir.`;
  return `${email} daha önce davet edilmiş ama şifresini belirlememiş. Davet yeniden gönderilemedi: ${r.emailError ?? "bilinmeyen hata"}`;
}
