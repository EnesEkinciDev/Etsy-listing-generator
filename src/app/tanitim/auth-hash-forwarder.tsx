"use client";
import { useEffect } from "react";

/**
 * Supabase davet/sıfırlama e-postası site köküne dönerse oturum bilgisi adresin # parçasında gelir.
 * Kök adres artık tanıtım sayfası olduğu için parça, onu işleyen giriş ekranına aktarılır.
 */
export function AuthHashForwarder() {
  useEffect(() => {
    const p = new URLSearchParams(window.location.hash.slice(1));
    if (p.has("access_token") || p.has("error_description")) window.location.replace(`/login${window.location.hash}`);
  }, []);
  return null;
}
