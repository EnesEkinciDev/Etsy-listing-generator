import { describe, expect, it } from "vitest";
import { validateTags, validateTitle } from "@/lib/domain/etsy-validation";

describe("Etsy tag doğrulama", () => {
  it("20 karakter sınırını ve uzunlukları hesaplar", () => {
    const r = validateTags(["dark floral wallpaper", "moody wallpaper"]);
    expect(r.lengths[0].length).toBe(21);
    expect(r.issues[0]).toMatchObject({ problem: "TOO_LONG", length: 21 });
    expect(r.lengths[1].length).toBe(15);
    expect(r.valid).toBe(false);
  });

  it("13'ten fazla tag'i reddeder, eksik slotları bildirir", () => {
    expect(validateTags(Array.from({ length: 14 }, (_, i) => `tag ${i}`)).tooMany).toBe(true);
    expect(validateTags(["a tag"]).unusedSlots).toBe(12);
  });

  it("tekrar eden ve geçersiz karakterli tag'leri yakalar", () => {
    const r = validateTags(["Peony Wallpaper", "peony  wallpaper", "floral|decor"]);
    expect(r.issues.map((i) => i.problem)).toEqual(["DUPLICATE", "INVALID_CHARS"]);
  });

  it("aşırı kelime tekrarını işaretler", () => {
    const r = validateTags(["botanical mural", "botanical decor", "botanical print"]);
    expect(r.overusedWords).toContain("botanical");
  });

  it("geçerli 13 tag kabul edilir", () => {
    const tags = [
      "dark floral mural", "moody wallpaper", "peel and stick", "botanical decor", "vintage floral",
      "accent wall", "bedroom wallpaper", "english country", "removable mural", "powder room decor",
      "heritage interior", "chinoiserie print", "dining room wall",
    ];
    const r = validateTags(tags);
    expect(r.valid).toBe(true);
    expect(r.count).toBe(13);
  });
});

describe("Etsy başlık doğrulama", () => {
  it("140 karakter sınırını uygular", () => {
    expect(validateTitle("a".repeat(141)).valid).toBe(false);
    expect(validateTitle("Dark Botanical Peony Wallpaper, Moody Floral Peel and Stick Mural").valid).toBe(true);
  });
  it("keyword stuffing'i yakalar", () => {
    expect(validateTitle("Floral wallpaper floral mural floral decor").problems.join()).toMatch(/floral/);
  });
});
