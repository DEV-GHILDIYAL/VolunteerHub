/** Needs <BloomDefs> on the same page. */
export function CertificatePicture() {
  return (
    <svg
      viewBox="0 0 600 612"
      className="block w-full rounded-4xl bg-steel"
      role="img"
      aria-label="Illustration of a sample registration certificate with a coral seal"
    >
      <rect x="128" y="72" width="344" height="470" rx="14" opacity=".24" transform="translate(18 24) rotate(-8 300 306)" className="fill-primary" />
      <g transform="rotate(-8 300 306)">
        <rect x="128" y="72" width="344" height="470" rx="14" className="fill-surface" />
        <path d="M472 86v442a14 14 0 0 1-14 14H142Z" opacity=".5" className="fill-line" />
        <rect x="148" y="92" width="304" height="430" rx="6" fill="none" strokeWidth="2" className="stroke-steel" />
        <text x="300" y="150" textAnchor="middle" fontSize="25" fontWeight="700" className="fill-ink">
          Registration certificate
        </text>
        <text x="300" y="178" textAnchor="middle" fontSize="16" className="fill-muted">
          Sample
        </text>
        <g className="fill-line">
          <rect x="184" y="214" width="232" height="10" rx="5" />
          <rect x="184" y="240" width="196" height="10" rx="5" />
          <rect x="184" y="266" width="216" height="10" rx="5" />
          <rect x="184" y="292" width="140" height="10" rx="5" />
        </g>
        <path d="M186 462c18-34 26-34 24-8s14 4 24-8 12 16 30 2" fill="none" strokeWidth="3" strokeLinecap="round" className="stroke-ink" />
        <path d="M184 478h100" strokeWidth="2" className="stroke-steel" />
      </g>
      <use href="#bloom" transform="translate(430 424) scale(.31)" />
      <circle cx="430" cy="424" r="46" className="fill-primary" />
      <path d="m410 425 14 14 27-29" fill="none" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" className="stroke-on-primary" />
    </svg>
  );
}
