import { CircleCheck, CircleX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BloomDefs } from "@/components/bloom";
import { FormPage } from "@/components/form-page";
import { Logo } from "@/components/logo";
import { QrCode } from "@/components/qr-code";
import { formatHours, readCode, showCode } from "@/lib/hours";
import { checkCertificate } from "@/lib/hours-server";
import { formatDate } from "@/lib/ngo";
import { PrintButton } from "./print-button";

// The address holds the code, so it stays out of search engines and out of the address other sites receive.
export const metadata: Metadata = { title: "Certificate", robots: { index: false, follow: false }, referrer: "no-referrer" };

const inText = "underline decoration-1 underline-offset-4 print:no-underline";

const again = (
  <Link href="/certificates" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
    Check another code
  </Link>
);

export default async function CertificatePage({ params }: PageProps<"/certificates/[code]">) {
  const code = readCode(decodeURIComponent((await params).code));
  const certificate = code ? await checkCertificate(code) : undefined;
  if (!code || !certificate) {
    return (
      <FormPage title="We do not know this code" intro="This code is not in our records. Check for a typing mistake. If you typed it correctly, do not trust the certificate.">
        {again}
      </FormPage>
    );
  }
  const { name, milestone, title, ngos, day, minutes, issued_at, valid, city, event_id, ngo_id } = certificate;
  if (!valid) {
    return (
      <FormPage title="Not valid any more" intro="This certificate was real once, but its hours were changed or taken back after a check.">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-error-tint px-3 py-1 font-semibold text-error">
          <CircleX className="size-4" aria-hidden="true" /> Not valid
        </p>
        <p>{again}</p>
      </FormPage>
    );
  }
  const list = new Intl.ListFormat("en-IN").format(ngos);
  return (
    <div className="mx-auto max-w-5xl px-4 pt-2 pb-16 sm:px-6 print:max-w-none print:p-0">
      <BloomDefs />
      <p className="mb-5 inline-flex items-center gap-1.5 rounded-full bg-success-tint px-3 py-1 font-semibold text-success print:hidden">
        <CircleCheck className="size-4" aria-hidden="true" /> Valid. We checked it just now.
      </p>
      <article className="certificate relative overflow-hidden rounded-4xl bg-surface px-6 py-8 sm:px-14 sm:py-14 print:rounded-none">
        <svg viewBox="0 0 1000 1000" className="pointer-events-none absolute -right-24 -bottom-24 size-64 sm:-right-28 sm:-bottom-28 sm:size-[26rem]" aria-hidden="true">
          <use href="#bloom" transform="translate(500 500) rotate(-16)" />
        </svg>
        <div className="relative grid gap-x-12 sm:grid-cols-[1fr_13rem]">
          <div className="min-w-0">
            <Logo />
            <h1 className="mt-10 text-2xl tracking-tight sm:mt-14">{milestone ? `${milestone} hours of volunteering` : "Certificate of volunteering"}</h1>
            <p className={`mt-4 leading-none font-bold tracking-tighter break-words ${name.length > 30 ? "text-3xl sm:text-4xl" : "text-5xl sm:text-7xl"}`}>{name}</p>
            <p className="mt-6 max-w-xl text-xl leading-normal break-words">
              {milestone ? (
                <>
                  has given at least <strong>{milestone} verified hours</strong> as a volunteer with {list}.
                </>
              ) : (
                <>
                  volunteered for <strong>{formatHours(minutes)}</strong> at “{event_id ? <Link href={`/events/${event_id}`} className={inText}>{title}</Link> : title}”
                  {city && ` in ${city}`} with {ngo_id ? <Link href={`/ngos/${ngo_id}`} className={inText}>{list}</Link> : list} on {formatDate(day!)}.
                </>
              )}
            </p>
            <p className="mt-4 max-w-md text-muted">
              {ngos.length > 1 ? "The NGOs" : "The NGO"} recorded the hours. VolunteerHub checked {ngos.length > 1 ? "their registrations" : "its registration"}.
            </p>
            {milestone === 50 && <p className="mt-16 w-64 border-t-2 border-ink pt-2">Name, signature and stamp of the NGO</p>}
          </div>
          <div className="mt-10 pb-32 sm:mt-0 sm:pb-64">
            <QrCode text={`${process.env.SITE_URL}/certificates/${code}`} label="QR code to check this certificate" className="-ml-3 w-40 sm:-mt-3 sm:w-52" />
            <dl className="mt-3 space-y-3">
              <div>
                <dt className="text-sm text-muted">Code, to check at {new URL(process.env.SITE_URL!).host}/certificates</dt>
                <dd className="font-semibold tabular-nums">{showCode(code)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Issued</dt>
                <dd className="font-semibold">{formatDate(issued_at)}</dd>
              </div>
            </dl>
          </div>
        </div>
      </article>
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 print:hidden">
        <PrintButton />
        {again}
      </div>
      <p className="mt-3 max-w-prose text-muted print:hidden">Anyone with this page’s address can see it, so share it only with people who should.</p>
    </div>
  );
}
