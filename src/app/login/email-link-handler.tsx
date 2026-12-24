"use client";
import { useEffect, useState } from "react";
import { acceptEmailLinkAction } from "@/app/actions/password";

/** URL parçasındaki davet/sıfırlama oturumunu yakalar ve şifre belirleme ekranına geçirir. */
export function EmailLinkHandler() {
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    const type = params.get("type");
    const linkError = params.get("error_description");
    if (!accessToken && !linkError) return;
    // Token'lar adres çubuğunda ve geçmişte kalmasın.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    const fail = (m: string) => {
      setStatus("error");
      setMessage(m);
    };
    void (async () => {
      await Promise.resolve();
      if (linkError || !accessToken || !refreshToken || (type !== "invite" && type !== "recovery")) {
        fail("E-postadaki bağlantının süresi dolmuş ya da daha önce kullanılmış. Aşağıdaki “Şifremi unuttum” ile kendinize yeni bağlantı gönderebilirsiniz.");
        return;
      }
      setStatus("working");
      const r = await acceptEmailLinkAction({ accessToken, refreshToken });
      if (r?.error) fail(r.error);
    })();
  }, []);

  if (status === "idle") return null;
  return (
    <p className={`mb-4 text-sm ${status === "error" ? "text-burgundy" : "text-muted"}`} role={status === "error" ? "alert" : "status"}>
      {status === "working" ? "Bağlantı doğrulanıyor…" : message}
    </p>
  );
}
