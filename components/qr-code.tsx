import { encode } from "uqr";

/** Dark on white with its empty border, which a camera needs. */
export function QrCode({ text, label, className }: { text: string; label: string; className: string }) {
  const { data, size } = encode(text, { border: 3 });
  const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className={`bg-surface ${className}`}>
      <path d={path} shapeRendering="crispEdges" />
    </svg>
  );
}
