import type { NextConfig } from "next";

// Admin paneli tamamen dinamik (oturum + canlı veri) olduğu için Cache Components
// bilinçli olarak kapalı. Bkz. docs/ARCHITECTURE.md → "Rendering".
const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["sharp"],
  // Galeri teknik kartları gerçek metin katmanıyla render edilir; font dosyası sunucu paketine dahil edilmeli
  outputFileTracingIncludes: { "/**": ["./assets/fonts/**"] },
  experimental: {
    // Baskı dosyaları büyük olabilir (ör. 8400×12600 px). Vercel'de istek gövdesi
    // sınırı daha düşüktür; büyük dosyalar için Supabase doğrudan yükleme (Faz 3) kullanılacak.
    serverActions: { bodySizeLimit: "200mb" },
    proxyClientMaxBodySize: "200mb",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
