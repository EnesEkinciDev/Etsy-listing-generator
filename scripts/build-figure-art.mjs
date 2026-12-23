/**
 * Tanıtım ve giriş sayfasındaki figür çizimi: katman katman basılan bir Athena.
 * Her yatay kesit, gövde parçalarının o yükseklikteki elipsidir (dilimleyici önizlemesi gibi).
 * Çıktı: public/brand/figure-layers.svg — `node scripts/build-figure-art.mjs`
 */
import { mkdirSync, writeFileSync } from "node:fs";

const SCALE = 62; // px / inç
const STEP = 0.048; // katman yüksekliği (inç)
const TILT = 0.3; // kamera eğimi: derinliğin dikeye katkısı
const X0 = 250;
const Y0 = 770;
const lerp = (a, b, t) => a + (b - a) * t;
/** [z, yarıçap] noktalarından yumuşak profil. */
const profile = (pts) => (z) => {
  if (z < pts[0][0] || z > pts.at(-1)[0]) return null;
  const i = Math.max(1, pts.findIndex((p) => p[0] >= z));
  const [z0, r0] = pts[i - 1];
  const [z1, r1] = pts[i];
  const t = (z - z0) / (z1 - z0 || 1);
  return lerp(r0, r1, (1 - Math.cos(Math.PI * t)) / 2);
};
/** Dönel gövde; folds > 0 ise kumaş kıvrımı. */
const body = (tone, pts, { x = 0, y = 0, flat = 1, folds = 0, rot = 0 } = {}) => {
  const f = profile(pts);
  return (z) => {
    const r = f(z);
    return r === null ? null : { tone, x: typeof x === "function" ? x(z) : x, y, rx: r, ry: r * flat, folds, rot, z };
  };
};
/** İki nokta arasında kapsül (kol): kesit, eksene göre uzar. */
const limb = (tone, a, b, ra, rb) => {
  const [lo, hi] = a[2] < b[2] ? [{ p: a, r: ra }, { p: b, r: rb }] : [{ p: b, r: rb }, { p: a, r: ra }];
  const dz = hi.p[2] - lo.p[2];
  const slope = (hi.p[0] - lo.p[0]) / dz;
  return (z) => {
    if (z < lo.p[2] - lo.r || z > hi.p[2] + hi.r) return null;
    const t = Math.min(1, Math.max(0, (z - lo.p[2]) / dz));
    const cap = z < lo.p[2] ? (lo.p[2] - z) / lo.r : z > hi.p[2] ? (z - hi.p[2]) / hi.r : 0;
    const r = lerp(lo.r, hi.r, t) * Math.sqrt(Math.max(0, 1 - cap * cap));
    return { tone, x: lerp(lo.p[0], hi.p[0], t), y: lerp(lo.p[1], hi.p[1], t), rx: r * Math.min(1.7, Math.hypot(1, slope * 0.7)), ry: r, folds: 0, rot: 0, z };
  };
};
const disc = (tone, cx, cy, cz, R, th) => (z) => {
  const d = Math.abs(z - cz);
  return d > R ? null : { tone, x: cx, y: cy, rx: Math.sqrt(R * R - d * d), ry: th, folds: 0, rot: 0, z };
};

const parts = [
  body("base", [[0, 2.15], [0.18, 2.15], [0.3, 1.95], [0.62, 1.95], [0.75, 2.05], [0.86, 2.05]]),
  body("robe", [[0.86, 1.32], [1.6, 1.16], [3.2, 0.98], [4.6, 0.92], [5.4, 0.68]], { flat: 0.8, folds: 0.1, x: (z) => 0.08 * Math.sin(z * 0.9) }),
  body("sash", [[5.3, 0.74], [5.5, 0.72], [5.66, 0.7]], { flat: 0.8 }),
  body("robe", [[5.66, 0.66], [6.5, 0.9], [7.0, 0.92], [7.35, 0.62], [7.5, 0.3]], { flat: 0.66, folds: 0.03 }),
  body("skin", [[7.4, 0.25], [7.65, 0.24], [7.75, 0.25]]),
  body("skin", [[7.62, 0.2], [7.84, 0.37], [8.25, 0.45], [8.55, 0.45]], { flat: 1.05 }),
  body("metal", [[8.32, 0.51], [8.6, 0.54], [8.9, 0.44], [9.08, 0.12]], { flat: 1.12 }),
  body("crest", [[8.1, 0.3], [8.6, 0.62], [9.1, 0.76], [9.42, 0.62], [9.6, 0.2]], { flat: 0.16, rot: 0.42, x: -0.12, y: -0.14 }),
  limb("skin", [0.84, 0, 6.95], [1.42, 0.1, 6.1], 0.25, 0.2),
  limb("skin", [1.42, 0.1, 6.1], [1.86, 0.3, 6.95], 0.19, 0.15),
  limb("skin", [-0.84, 0, 6.95], [-1.4, 0.1, 5.7], 0.25, 0.2),
  body("shaft", [[0.86, 0.065], [9.3, 0.065]], { x: 1.9, y: 0.35 }),
  body("metal", [[9.2, 0.05], [9.45, 0.17], [10, 0.02]], { x: 1.9, y: 0.35, flat: 0.4 }),
  disc("metal", -1.35, 0.72, 4.3, 1.45, 0.14),
  disc("shield", -1.35, 0.82, 4.3, 1.18, 0.14),
  disc("metal", -1.35, 0.95, 4.3, 0.36, 0.16),
];

const TONES = {
  base: ["#6a6660", "#48453f", "#33312d"],
  robe: ["#fbf6ea", "#ddd2b9", "#9d9079"],
  sash: ["#d5b27c", "#b08d57", "#77592d"],
  skin: ["#f3e6d2", "#d9c4a6", "#a08663"],
  metal: ["#e0c18d", "#b08d57", "#6f5229"],
  crest: ["#a34c5b", "#7b3541", "#4a1d26"],
  shaft: ["#a88f6d", "#7d6647", "#54432c"],
  shield: ["#4b8088", "#2f5d62", "#1b3c40"],
};
const n1 = (n) => Math.round(n * 10) / 10;
let out = "";
let count = 0;
for (let z = 0; z <= 10; z += STEP) {
  const slices = parts.map((p) => p(z)).filter((s) => s && s.rx > 0.015).sort((a, b) => a.y - b.y);
  for (const s of slices) {
    const cx = X0 + s.x * SCALE;
    const cy = Y0 - z * SCALE + s.y * SCALE * TILT;
    const h = STEP * SCALE;
    count++;
    if (!s.folds) {
      const rot = s.rot ? ` transform="rotate(${n1((s.rot * 180) / Math.PI)} ${n1(cx)} ${n1(cy)})"` : "";
      out += `<ellipse class="${s.tone}" cx="${n1(cx)}" cy="${n1(cy)}" rx="${n1(s.rx * SCALE)}" ry="${n1(Math.max(h * 0.75, s.ry * SCALE * TILT))}"${rot}/>`;
      continue;
    }
    const pts = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const k = 1 + s.folds * Math.sin(a * 9 + z * 0.35) * Math.min(1, (6 - Math.min(z, 5.4)) / 3 + 0.35);
      pts.push(`${n1(cx + Math.cos(a) * s.rx * k * SCALE)} ${n1(cy + Math.sin(a) * s.ry * k * SCALE * TILT)}`);
    }
    out += `<path class="${s.tone}" d="M${pts.join("L")}Z"/>`;
  }
}
const grads = Object.entries(TONES)
  .map(([k, [a, b, c]]) => `<linearGradient id="${k}"><stop offset="0" stop-color="${b}"/><stop offset=".3" stop-color="${a}"/><stop offset=".62" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`)
  .join("");
const css = Object.entries(TONES)
  .map(([k, t]) => `.${k}{fill:url(#${k});stroke:${t[2]}}`)
  .join("");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 100 500 760" width="500" height="760"><style>ellipse,path{stroke-width:.45;stroke-opacity:.6}${css}</style><defs>${grads}</defs>${out}</svg>\n`;
mkdirSync("public/brand", { recursive: true });
writeFileSync("public/brand/figure-layers.svg", svg);
console.log(`${count} kesit, ${(svg.length / 1024).toFixed(0)} KB`);
