import { BRAND } from "@/lib/config/brand";

/** Logo yazısı: marka adı + altında küçük satır (ör. "Kurulum"). */
export function BrandMark({
  sub,
  size = "lg",
}: {
  sub?: string;
  size?: "md" | "lg";
}) {
  return (
    <div>
      <p
        className={
          size === "lg"
            ? "font-serif text-2xl uppercase tracking-[0.18em]"
            : "font-serif text-lg uppercase leading-tight tracking-[0.18em]"
        }
        lang="en"
      >
        {BRAND.name}
      </p>
      <p className="mt-1 text-xs opacity-60">
        <span lang="en">{BRAND.tagline}</span>
        {sub && <> · {sub}</>}
      </p>
    </div>
  );
}
