const LEAF = "M0 0C8-16 26-24 46-18 38 2 18 10 0 0Z";

// Height of the stem and where leaf pairs sit, from first sprout to full bloom.
const STAGES = [
  { height: 48, leaves: [40] },
  { height: 104, leaves: [48, 94] },
  { height: 164, leaves: [48, 100, 154] },
  { height: 208, leaves: [48, 100, 152] },
] as const;

const petals = (count: number, radius: number, size: number) =>
  Array.from({ length: count }, (_, i) => (
    <circle key={`${radius}-${i}`} cy={-radius} r={size} transform={`rotate(${(360 / count) * i})`} />
  ));

export function GrowingPlant({ stage, className }: { stage: 0 | 1 | 2 | 3; className?: string }) {
  const { height, leaves } = STAGES[stage];
  const ground = 260;
  return (
    <svg viewBox="0 0 120 260" className={className} aria-hidden="true">
      <path d={`M60 ${ground}V${ground - height}`} className="stroke-primary" strokeWidth="5" strokeLinecap="round" />
      <g className="fill-primary">
        {leaves.map((y, i) => {
          const scale = 1 - i * 0.12;
          return (
            <g key={y} transform={`translate(60 ${ground - y}) scale(${scale})`}>
              <path d={LEAF} />
              <path d={LEAF} transform="translate(0 10) scale(-1 1)" />
            </g>
          );
        })}
      </g>
      {stage === 3 && (
        <g transform={`translate(60 ${ground - height})`} className="fill-accent stroke-page" strokeWidth="1.2">
          {petals(14, 29, 8.5)}
          {petals(11, 20, 8)}
          {petals(7, 10.5, 7)}
          <circle r="7" />
        </g>
      )}
    </svg>
  );
}
