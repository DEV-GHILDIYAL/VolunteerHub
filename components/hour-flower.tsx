import { milestones } from "@/lib/hours";

/** A petal of this length and half width, that points up. */
const petal = (long: number, wide: number) => {
  const [x, low, high] = [Math.round(wide * 1.34), Math.round(long * 0.3), Math.round(long * 0.72)];
  return { left: `M0 0C-${x}-${low}-${x}-${high} 0-${long}`, right: `C${x}-${high} ${x}-${low} 0 0Z`, x, low, high, long };
};
// From the middle outwards. A ring has as many petals as there are hours between two milestones, so a full ring is a milestone.
const shapes = [petal(196, 74), petal(290, 72), petal(384, 66), petal(480, 62)];
const rings = milestones.map(({ hours }, i) => {
  const before = milestones[i - 1]?.hours ?? 0;
  return { before, count: hours - before, turn: i * 9 };
});

/** One petal for each verified hour, up to 50, with the person in the middle. It needs <BloomDefs> on the page. The text next to it says the same. */
export function HourFlower({ minutes, mark, className }: { minutes: number; mark: string; className?: string }) {
  const given = Math.floor(minutes / 60);
  return (
    <svg viewBox="-490 -490 980 980" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="hour-glow">
          <stop offset=".35" stopColor="#ff4b32" />
          <stop offset="1" stopColor="#ff4b32" stopOpacity="0" />
        </radialGradient>
        {shapes.map(({ left, right, x, low, high, long }, i) =>
          (["dark", "coral"] as const).map((look) => (
            <g key={look + i} id={`hour-${look}-${i}`} opacity={look === "dark" ? 0.86 : 1}>
              <path d={left + right} fill={look === "dark" ? "url(#bloom-dark)" : i % 2 ? "url(#bloom-coral)" : "url(#bloom-hot)"} />
              <path d={`M0 0C${x}-${low} ${x}-${high} 0-${long}C${Math.round(x * 0.3)}-${high} ${Math.round(x * 0.26)}-${low} 0 0Z`} fill={look === "dark" ? "#000" : "#8e1206"} opacity=".4" />
              <path
                d={`M-7-${long - 26}C-${Math.round(x * 0.8)}-${Math.round(high * 0.98)}-${Math.round(x * 0.82)}-${Math.round(long * 0.42)}-${Math.round(x * 0.46)}-${Math.round(long * 0.2)}`}
                fill="none"
                stroke="url(#bloom-shine)"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </g>
          )),
        )}
      </defs>
      <circle r="340" fill="url(#hour-glow)" />
      {rings
        .map(({ before, count, turn }, i) => (
          <g key={before}>
            {Array.from({ length: count }, (_, n) => (
              <use key={n} href={`#hour-${before + n < given ? "coral" : "dark"}-${i}`} transform={`rotate(${turn + (n * 360) / count})`} />
            ))}
            {/* The petal of the next hour glows a little. */}
            {given >= before && given < before + count && (
              <use href={`#hour-coral-${i}`} transform={`rotate(${turn + ((given - before) * 360) / count})`} opacity=".45" />
            )}
          </g>
        ))
        .reverse()}
      <circle r="92" fill="url(#bloom-core)" stroke="#ff4b32" strokeWidth="5" />
      <text y="4" textAnchor="middle" dominantBaseline="central" fontSize="76" fontWeight="700" letterSpacing="-3" fill="#fff">
        {mark}
      </text>
    </svg>
  );
}
