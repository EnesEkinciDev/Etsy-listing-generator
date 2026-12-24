import { describe, expect, it } from "vitest";
import { authErrorMessage, existingAccountNote, passwordField } from "@/lib/domain/account-access";

describe("hesap erişimi", () => {
  it("şifre 12–72 karakter olmalı", () => {
    expect(passwordField.safeParse("a".repeat(11)).success).toBe(false);
    expect(passwordField.safeParse("a".repeat(12)).success).toBe(true);
    expect(passwordField.safeParse("a".repeat(73)).success).toBe(false);
    expect(passwordField.safeParse(null).success).toBe(false);
  });

  it("e-posta sınırı ve izin hatalarını Türkçe açıklar, bilinmeyeni olduğu gibi verir", () => {
    expect(authErrorMessage({ code: "over_email_send_rate_limit", message: "email rate limit exceeded" })).toContain("sınırına ulaşıldı");
    expect(authErrorMessage({ code: "email_address_not_authorized" })).toContain("bağlantı oluşturup");
    expect(authErrorMessage({ message: "boom" })).toBe("boom");
    expect(authErrorMessage(null)).toBe("bilinmeyen hata");
  });

  it("davetini kabul etmemiş kişiye mevcut şifresi olduğunu söylemez", () => {
    expect(existingAccountNote("a@b.co", { invited: false, pending: false, emailError: null })).toContain("mevcut şifresiyle");
    const pending = existingAccountNote("a@b.co", { invited: false, pending: true, emailError: "sınır" });
    expect(pending).not.toContain("mevcut şifresiyle");
    expect(pending).toContain("sınır");
  });
});
