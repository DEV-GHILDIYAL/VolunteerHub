const TURNS = [0, 90, 180, 270];

function Ring({ of, transform }: { of: string; transform?: string }) {
  return (
    <g transform={transform}>
      {TURNS.map((turn) => (
        <use key={turn} href={of} transform={`rotate(${turn})`} />
      ))}
    </g>
  );
}

function Pair({ id, of }: { id: string; of: string }) {
  return (
    <g id={id}>
      <use href={of} />
      <use href={of} transform="rotate(45)" />
    </g>
  );
}

/** The flower itself. Render it once on a page; every <Bloom> and <use href="#bloom"> draws from it. */
export function BloomDefs() {
  return (
    <svg className="absolute size-0" aria-hidden="true">
      <defs>
        <linearGradient id="bloom-coral" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffb3a3" stopOpacity=".62" />
          <stop offset=".45" stopColor="#ff4b32" stopOpacity=".78" />
          <stop offset="1" stopColor="#a5180a" />
        </linearGradient>
        <linearGradient id="bloom-hot" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd9cf" />
          <stop offset=".3" stopColor="#ff6a50" />
          <stop offset="1" stopColor="#8e1206" />
        </linearGradient>
        <linearGradient id="bloom-dark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5b636c" />
          <stop offset=".4" stopColor="#262a2f" />
          <stop offset="1" stopColor="#0c0d0f" />
        </linearGradient>
        <linearGradient id="bloom-shine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".85" />
          <stop offset=".7" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="bloom-core" cx=".38" cy=".32" r=".8">
          <stop offset="0" stopColor="#6a727b" />
          <stop offset=".4" stopColor="#24272c" />
          <stop offset="1" stopColor="#08090a" />
        </radialGradient>
        <radialGradient id="bloom-halo">
          <stop offset="0" stopColor="#7d0f04" stopOpacity=".75" />
          <stop offset="1" stopColor="#7d0f04" stopOpacity="0" />
        </radialGradient>

        <g id="petal-dark">
          <path d="M0 0C-96-110-112-330 0-470C112-330 96-110 0 0Z" fill="url(#bloom-dark)" />
          <path d="M0 0C96-110 112-330 0-470C34-320 30-120 0 0Z" fill="#000" opacity=".38" />
          <path d="M-8-440C-84-330-84-190-44-80" fill="none" stroke="url(#bloom-shine)" strokeWidth="5" strokeLinecap="round" />
        </g>
        <g id="petal-coral">
          <path d="M0 0C-104-90-122-290 0-410C122-290 104-90 0 0Z" fill="url(#bloom-coral)" stroke="#ffe4dd" strokeOpacity=".6" strokeWidth="2" />
          <path d="M0 0C104-90 122-290 0-410C40-280 34-100 0 0Z" fill="#b01c0b" opacity=".34" />
          <path d="M-10-384C-90-290-88-180-50-80" fill="none" stroke="url(#bloom-shine)" strokeWidth="7" strokeLinecap="round" />
        </g>
        <g id="petal-hot">
          <path d="M0 0C-74-60-88-190 0-275C88-190 74-60 0 0Z" fill="url(#bloom-hot)" />
          <path d="M0 0C74-60 88-190 0-275C28-185 24-65 0 0Z" fill="#8e1206" opacity=".42" />
          <path d="M-8-255C-62-190-62-120-34-54" fill="none" stroke="url(#bloom-shine)" strokeWidth="5" strokeLinecap="round" />
        </g>
        <Pair id="petals-dark" of="#petal-dark" />
        <Pair id="petals-coral" of="#petal-coral" />
        <Pair id="petals-hot" of="#petal-hot" />

        <g id="bloom">
          <Ring of="#petals-dark" transform="rotate(22)" />
          <Ring of="#petals-coral" />
          <circle r="250" fill="url(#bloom-halo)" />
          <Ring of="#petals-hot" transform="rotate(20)" />
          <Ring of="#petals-dark" transform="rotate(44) scale(.62)" />
          <Ring of="#petals-hot" transform="scale(.6)" />
          <circle r="62" fill="url(#bloom-core)" />
          <ellipse cx="-20" cy="-26" rx="20" ry="11" fill="#fff" opacity=".55" transform="rotate(-32 -20 -26)" />
        </g>
      </defs>
    </svg>
  );
}

/** `transform` places the flower, 470 units in radius, in a box from -500 to 500. */
export function Bloom({ transform, className }: { transform?: string; className?: string }) {
  return (
    <svg viewBox="-500 -500 1000 1000" className={className} aria-hidden="true">
      <use href="#bloom" transform={transform} />
    </svg>
  );
}
