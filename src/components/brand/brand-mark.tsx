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
            ? "font-serif text-3xl"
            : "font-serif text-2xl leading-tight"
        }
      >
        {BRAND.name}
      </p>
      <p className="text-[11px] uppercase tracking-[0.2em] text-gold">
        <span lang="en">{BRAND.tagline}</span>
        {sub && <> · {sub}</>}
      </p>
    </div>
  );
}
