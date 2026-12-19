import { redirect } from "next/navigation";

/** Eski "Görselden ilan" adresi: artık her iki mağaza için "İlan oluştur". */
export default function ImageListingRedirect() {
  redirect("/listings/new");
}
