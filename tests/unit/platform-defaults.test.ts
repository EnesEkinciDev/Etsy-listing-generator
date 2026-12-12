import { describe, expect, it } from "vitest";
import { pickSetting } from "@/lib/domain/platform-defaults";

describe("platform varsayılanı mirası", () => {
  const valid = (t: string) => t.trim().length >= 20;
  const shop = "Shop-specific instructions, long enough.";
  const platform = "Platform-wide instructions, long enough.";
  const system = "System default instructions, long enough.";

  it("mağazanın kendi değeri platformun önüne geçer", () => {
    expect(pickSetting(shop, platform, system, valid)).toEqual({ value: shop, source: "SHOP" });
  });
  it("mağaza değeri yoksa platform varsayılanı, o da yoksa sistem varsayılanı", () => {
    expect(pickSetting(null, platform, system, valid)).toEqual({ value: platform, source: "PLATFORM" });
    expect(pickSetting(null, null, system, valid)).toEqual({ value: system, source: "SYSTEM" });
  });
  it("geçersiz (çok kısa) değer atlanır", () => {
    expect(pickSetting("short", "tiny", system, valid).source).toBe("SYSTEM");
  });
});
