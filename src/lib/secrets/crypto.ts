import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Entegrasyon anahtarları için AES-256-GCM şifreleme.
 * - Anahtar, SECRETS_ENCRYPTION_KEY (yoksa AUTH_SECRET) değerinden HKDF ile türetilir.
 * - Alan adı ek doğrulama verisi (AAD) olarak bağlanır: bir alanın şifreli
 *   metni başka bir alana kopyalanırsa çözülmez.
 * Biçim: "v1.<iv>.<tag>.<ciphertext>" (base64url).
 */

const VERSION = "v1";
const INFO = "vesper-fern/integration-secrets/v1";

export function deriveKey(material: string): Buffer {
  if (material.length < 32) throw new Error("Şifreleme anahtarı en az 32 karakter olmalı.");
  return Buffer.from(hkdfSync("sha256", material, "vesper-fern-studio-os", INFO, 32));
}

export function encryptSecret(plaintext: string, key: Buffer, aad: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [VERSION, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

/** Çözülemezse (yanlış anahtar, bozulmuş veri, farklı alan) null döner. */
export function decryptSecret(payload: string, key: Buffer, aad: string): string | null {
  const [v, iv, tag, ct] = payload.split(".");
  if (v !== VERSION || !iv || !tag || ct === undefined) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
