import type { Metadata } from "next";
import Link from "next/link";
import { NgoCards } from "@/components/ngo-cards";
import { publicNgos } from "@/lib/public-server";

export const metadata: Metadata = { title: "NGOs", description: "The NGOs that VolunteerHub has checked." };

const link = "inline-flex min-h-11 items-center font-medium underline underline-offset-4";

export default async function NgosPage({ searchParams }: PageProps<"/ngos">) {
  const { page: wanted } = await searchParams;
  const page = typeof wanted === "string" && /^[1-9]\d?$/.test(wanted) ? Number(wanted) : 1;
  const { ngos, more } = await publicNgos(page);
  return (
    <>
      <section className="-mt-56 bg-steel pt-56 sm:-mt-20 sm:pt-20">
        <div className="mx-auto max-w-6xl px-4 pt-10 pb-10 sm:px-6 sm:pt-14">
          <h1 className="text-5xl leading-none tracking-tighter sm:text-7xl">NGOs</h1>
          <p className="mt-4 max-w-prose text-lg">We checked the registration of each one, and that the person who posts here speaks for it.</p>
          <Link href="/#ngos" className={link}>
            How we check NGOs
          </Link>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
        {ngos.length ? (
          <NgoCards ngos={ngos} />
        ) : (
          <div className="rounded-3xl bg-surface px-6 py-14">
            <h2 className="text-2xl tracking-tight">{page > 1 ? "There are no more" : "No NGO is here yet"}</h2>
            <p className="mt-2 max-w-prose text-muted">{page > 1 ? "You have seen all of them." : "They appear here as soon as we have checked them."}</p>
          </div>
        )}
        {(more || page > 1) && (
          <nav aria-label="Pages" className="mt-6 flex justify-between">
            {page > 1 ? <Link href={`/ngos?page=${page - 1}`} className={link}>Back</Link> : <span />}
            {more && <Link href={`/ngos?page=${page + 1}`} className={link}>More NGOs</Link>}
          </nav>
        )}
        <p className="mt-10">
          Do you run an NGO?{" "}
          <Link href="/ngo" className={link}>
            Register it here
          </Link>
        </p>
      </div>
    </>
  );
}
