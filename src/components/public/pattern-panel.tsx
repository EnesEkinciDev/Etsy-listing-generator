/**
 * Tanıtım ve giriş sayfasındaki duvar kâğıdı: yarım kaydırmalı (half-drop) gerçek bir tekrar.
 * Motif burada hesaplanır (hazır görsel değil); istenirse tek tekrar birimi ölçü çizgileriyle işaretlenir.
 */
const W = 200;
const H = 280;
const r = (n: number) => Math.round(n * 10) / 10;

/** Eğri bir sap üzerinde uca doğru küçülen yaprakçıklar. */
function frond(x: number, y: number, len: number, angle: number, bend: number) {
  const n = 13;
  const leaves: string[] = [];
  let px = x;
  let py = y;
  let a = angle;
  let stem = `M${r(px)} ${r(py)}`;
  for (let i = 1; i <= n; i++) {
    a += bend / n;
    px += Math.cos(a) * (len / n);
    py += Math.sin(a) * (len / n);
    stem += `L${r(px)} ${r(py)}`;
    if (i < 2) continue;
    const size = len * 0.27 * Math.sin((Math.PI * (i + 1.5)) / (n + 3)) + 3;
    for (const side of [-1, 1]) {
      const d = a + side * 1.02;
      const tx = px + Math.cos(d) * size;
      const ty = py + Math.sin(d) * size;
      const w = size * 0.3;
      const c1x = px + Math.cos(d - side * 0.55) * size * 0.55 - Math.cos(a) * w * 0.2;
      const c1y = py + Math.sin(d - side * 0.55) * size * 0.55 - Math.sin(a) * w * 0.2;
      const c2x = px + Math.cos(d + side * 0.4) * size * 0.5;
      const c2y = py + Math.sin(d + side * 0.4) * size * 0.5;
      leaves.push(`M${r(px)} ${r(py)}Q${r(c1x)} ${r(c1y)} ${r(tx)} ${r(ty)}Q${r(c2x)} ${r(c2y)} ${r(px)} ${r(py)}Z`);
    }
  }
  return { stem, leaves: leaves.join("") };
}

const MAIN_FRONDS = [frond(98, 260, 205, -Math.PI / 2 - 0.5, 0.75), frond(106, 260, 160, -Math.PI / 2 + 0.78, -0.45)];
const SMALL_FRONDS = [frond(98, 262, 92, Math.PI + 0.1, 0.9), frond(108, 262, 88, -0.05, -0.9), frond(178, 108, 84, -Math.PI / 2 + 0.35, -0.8)];
const PETALS = Array.from({ length: 8 }, (_, i) => (i * 360) / 8);

export function PatternPanel({ id, cols = 4, rows = 3, showTile = false, className }: { id: string; cols?: number; rows?: number; showTile?: boolean; className?: string }) {
  const tiles: { x: number; y: number }[] = [];
  for (let c = -1; c <= cols; c++) for (let q = -1; q <= rows; q++) tiles.push({ x: c * W, y: q * H + (Math.abs(c) % 2 ? H / 2 : 0) });
  const tx = W;
  const ty = H / 2;
  return (
    <svg viewBox={`0 0 ${cols * W} ${rows * H}`} preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true" focusable="false">
      <defs>
        <g id={id}>
          {SMALL_FRONDS.map((f, i) => (
            <g key={i}>
              <path d={f.stem} fill="none" stroke="#7d9a8c" strokeWidth="1.4" />
              <path d={f.leaves} fill="#4d7670" />
            </g>
          ))}
          {MAIN_FRONDS.map((f, i) => (
            <g key={i}>
              <path d={f.stem} fill="none" stroke="#e2d6bb" strokeWidth="1.6" />
              <path d={f.leaves} fill={i === 0 ? "#cfc5a6" : "#8fa893"} />
            </g>
          ))}
          <g transform="translate(103 254)">
            {PETALS.map((d) => (
              <path key={d} d="M0 0C-9 -8 -8 -21 0 -25C8 -21 9 -8 0 0Z" fill="#b08d57" transform={`rotate(${d})`} />
            ))}
            <circle r="6" fill="#6e2f3a" />
          </g>
        </g>
      </defs>
      <rect width={cols * W} height={rows * H} fill="#24494d" />
      {tiles.map((t) => (
        <use key={`${t.x}:${t.y}`} href={`#${id}`} x={t.x} y={t.y} />
      ))}
      {showTile && (
        <g fill="none" stroke="#f6f1e7" strokeWidth="1.5">
          <rect x={tx} y={ty} width={W} height={H} strokeDasharray="7 5" />
          {[
            [tx, ty, -1, -1],
            [tx + W, ty, 1, -1],
            [tx, ty + H, -1, 1],
            [tx + W, ty + H, 1, 1],
          ].map(([x, y, dx, dy]) => (
            <path key={`${x}:${y}`} d={`M${x + dx * 5} ${y}h${dx * 16}M${x} ${y + dy * 5}v${dy * 16}`} strokeWidth="2" />
          ))}
        </g>
      )}
    </svg>
  );
}
