import { permanentRedirect } from "next/navigation";

/** Eski adres: Tüm mağazalar ana panele taşındı. */
export default function PlatformRedirect() {
  permanentRedirect("/ana-panel/magazalar");
}
