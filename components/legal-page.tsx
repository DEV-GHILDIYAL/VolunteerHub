type Section = { title: string; points: string[] };

export function LegalPage({ title, sections }: { title: string; sections: Section[] }) {
  return (
    <article className="mx-auto max-w-2xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl sm:text-4xl">{title}</h1>
      <p className="mt-4 rounded-2xl bg-warning-tint px-5 py-4 font-medium text-warning">
        Draft of 23 December 2026. A lawyer will review it before VolunteerHub opens to the public.
      </p>
      {sections.map((section) => (
        <section key={section.title} className="mt-10">
          <h2 className="text-2xl">{section.title}</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            {section.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
