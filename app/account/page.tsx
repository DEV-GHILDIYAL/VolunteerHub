import { CircleCheck, Clock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FormPage } from "@/components/form-page";
import { NgoStatus } from "@/components/ngo-status";
import { myWork } from "@/lib/event-server";
import { isAdmin, requireUser, runsNgo } from "@/lib/session";
import { LogOut, TwoFactor } from "./two-factor";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUser();
  const ngo = await runsNgo(user.id);
  const work = ngo ? [...(await myWork(user.id)).values()] : [];
  const waiting = work.reduce((sum, { asking, unrecorded }) => sum + asking + unrecorded, 0);
  const enabled = Boolean(user.twoFactorEnabled);
  return (
    <FormPage title="My account">
      {waiting > 0 && (
        <Link href="/ngo/events" className="flex min-h-14 items-center rounded-3xl bg-warning-tint px-6 py-4 text-lg font-semibold text-warning underline underline-offset-4">
          {waiting === 1 ? "1 volunteer waits" : `${waiting} volunteers wait`} for your NGO: open your events
        </Link>
      )}
      <dl className="divide-y divide-line border-y border-line">
        <div className="py-3">
          <dt className="text-sm text-muted">Name</dt>
          <dd className="text-lg font-medium break-words">{user.name}</dd>
        </div>
        <div className="py-3">
          <dt className="text-sm text-muted">Email</dt>
          <dd className="text-lg font-medium break-all">{user.email}</dd>
        </div>
      </dl>
      {(await isAdmin(user.id)) && (
        <Link href="/admin" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
          Go to the admin area
        </Link>
      )}
      <section className="space-y-2 pt-6">
        <h2 className="text-2xl">Volunteering</h2>
        <p className="text-muted">Tell us your city and the causes you like, and we pick events for you.</p>
        <div className="flex flex-wrap gap-x-6">
          <Link href="/account/volunteer" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
            What you like, and your contacts
          </Link>
          <Link href="/my-events" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
            See your events
          </Link>
          <Link href="/my-hours" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
            Your hours and certificates
          </Link>
        </div>
      </section>
      <section className="space-y-2 pt-6">
        <h2 className="text-2xl">Your NGO</h2>
        {ngo ? (
          <>
            <p className="text-lg font-medium break-words">{ngo.legal_name}</p>
            <p>
              <NgoStatus status={ngo.status} canPublish={ngo.can_publish} />
            </p>
          </>
        ) : (
          <p className="text-muted">Do you work with an NGO? Apply here. We check every NGO before it can post events.</p>
        )}
        <div className="flex flex-wrap gap-x-6">
          {ngo && (
            <Link href="/ngo/events" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
              Your events
            </Link>
          )}
          <Link href="/ngo" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
            Open your NGO page
          </Link>
        </div>
      </section>
      <section className="space-y-5 pt-6">
        <h2 className="text-2xl">Two-factor login</h2>
        {enabled ? (
          <p className="inline-flex items-center gap-1.5 rounded-sm bg-success-tint px-2 py-0.5 font-medium text-success">
            <CircleCheck className="size-4" aria-hidden="true" /> On
          </p>
        ) : (
          <p className="inline-flex items-center gap-1.5 rounded-sm bg-warning-tint px-2 py-0.5 font-medium text-warning">
            <Clock className="size-4" aria-hidden="true" /> Not set up
          </p>
        )}
        <p className="text-muted">
          With this on, logging in also needs a code from your phone, so a stolen password is not enough. An admin
          who turns it off stops being an admin.
        </p>
        <TwoFactor enabled={enabled} />
      </section>
      <section className="space-y-2 pt-6">
        <h2 className="text-2xl">Your data</h2>
        <p className="text-muted">Take a copy of what we hold about you, or delete your account.</p>
        <div className="flex flex-wrap gap-x-6">
          <a href="/api/my-data" download className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
            Download a copy
          </a>
          <Link href="/account/delete" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
            Delete your account
          </Link>
        </div>
      </section>
      <section className="border-t border-line pt-8">
        <LogOut />
      </section>
    </FormPage>
  );
}
