export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5 text-xl font-bold">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true">
        <rect width="32" height="32" rx="7" className="fill-primary" />
        <path d="M16 26V14" className="stroke-on-primary" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M16 19C8 19 6 14 6 8c7 0 10 4 10 11Z" className="fill-on-primary" />
        <path d="M16 16c0-6 3-9 10-9 0 6-3 9-10 9Z" className="fill-accent" />
      </svg>
      VolunteerHub
    </span>
  );
}
