import { redirect } from "next/navigation";

/** Eski adres: AI promptları artık menüdeki kendi sayfasında. */
export default function OldAdminPromptsPage() {
  redirect("/prompts");
}
