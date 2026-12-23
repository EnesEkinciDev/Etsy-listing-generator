/**
 * Tanıtım ve giriş sayfasındaki katman katman basılmış figür (scripts/build-figure-art.mjs üretir).
 * Boy çizgileri çizimle aynı ölçektedir: 1 inç = 62 birim, taban y = 770.
 */
const HEIGHTS = [4, 6, 8, 10];

export function FigurePanel({ ruler = false, className }: { ruler?: boolean; className?: string }) {
  return (
    <svg viewBox="0 100 500 760" className={className} aria-hidden="true" focusable="false">
      {ruler &&
        HEIGHTS.map((h) => {
          const y = 770 - h * 62;
          return (
            <g key={h}>
              <line x1="20" x2="480" y1={y} y2={y} stroke="#f6f1e7" strokeOpacity=".32" strokeDasharray="3 6" />
              <text x="480" y={y - 8} textAnchor="end" fill="#f6f1e7" fontSize="17">
                {h} in
              </text>
            </g>
          );
        })}
      <image href="/brand/figure-layers.svg" x="0" y="100" width="500" height="760" />
    </svg>
  );
}
