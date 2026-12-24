import { CalendarDays, CircleCheck, Clock, Heart, HandHeart, Landmark, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { NgoStatus } from "@/components/ngo-status";
import { Card, PageHead, Tile, Tiles } from "@/components/page-head";
import { workLeft } from "@/lib/event";
import { myWork } from "@/lib/event-server";
import { formatHours } from "@/lib/hours";
import { myMinutes } from "@/lib/hours-server";
import { isAdmin, requireUser, runsNgo } from "@/lib/session";
import { NameForm, PasswordForm } from "./details";
import { LogOut, TwoFactor } from "./two-factor";

export const metadata: Metadata = { title: "My account" };

const link = "inline-flex min-h-11 items-center font-medium underline underline-offset-4";

export default async function AccountPage() {
  const user = await requireUser();
  const [ngo, admin, minutes] = await Promise.all([runsNgo(user.id), isAdmin(user.id), myMinutes(user.id)]);
  const work = ngo ? [...(await myWork(user.id)).values()] : [];
  const todo = workLeft(work);
  const enabled = Boolean(user.twoFactorEnabled);
  return (
    <PageHead title="My account" intro={<span className="break-words">{user.name}</span>}>
      <Tiles>
        {ngo && todo && (
          <Tile href="/ngo/events" Icon={Landmark} title={todo} busy wide>
            {ngo.legal_name}
          </Tile>
        )}
        <Tile href="/my-events" Icon={CalendarDays} title="Your events">
          Places you have, and what is over
        </Tile>
        <Tile href="/my-hours" Icon={HandHeart} title="Your hours and certificates">
          {minutes ? `${formatHours(minutes)} so far` : "They appear after your first event"}
        </Tile>
        <Tile href="/account/volunteer" Icon={Heart} title="What you like, and your contacts">
          Your city, causes and skills, so we can pick events
        </Tile>
        {ngo ? (
          !todo && (
            <Tile href="/ngo/events" Icon={Landmark} title="Events of your NGO">
              {ngo.legal_name}
            </Tile>
          )
        ) : (
          <Tile href="/ngo" Icon={Landmark} title="Register your NGO">
            We check every NGO before it can post events
          </Tile>
        )}
        {admin && (
          <Tile href="/admin" Icon={ShieldCheck} title="Go to the admin area">
            Checks, reports and the log
          </Tile>
        )}
      </Tiles>
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <Card title="Name and email">
          <p>
            <span className="text-muted">Email</span>
            <span className="block text-lg font-medium break-all">{user.email}</span>
          </p>
          <NameForm name={user.name} />
        </Card>
        <Card title="Password">
          <PasswordForm />
        </Card>
        <Card title="Two-factor login">
          {enabled ? (
            <p className="inline-flex items-center gap-1.5 rounded-full bg-success-tint px-3 py-0.5 font-medium text-success">
              <CircleCheck className="size-4" aria-hidden="true" /> On
            </p>
          ) : (
            <p className="inline-flex items-center gap-1.5 rounded-full bg-warning-tint px-3 py-0.5 font-medium text-warning">
              <Clock className="size-4" aria-hidden="true" /> Not set up
            </p>
          )}
          <p className="text-muted">
            With this on, logging in also needs a code from your phone, so a stolen password is not enough. An admin who turns it off stops being an admin.
          </p>
          <TwoFactor enabled={enabled} />
        </Card>
        <div className="grid gap-5">
          {ngo && (
            <Card title="Your NGO">
              <p className="text-lg font-medium break-words">{ngo.legal_name}</p>
              <p>
                <NgoStatus status={ngo.status} canPublish={ngo.can_publish} />
              </p>
              <Link href="/ngo" className={link}>
                Open your NGO page
              </Link>
            </Card>
          )}
          <Card title="Your data">
            <p className="text-muted">Take a copy of what we hold about you, or delete your account.</p>
            <div className="flex flex-wrap gap-x-6">
              <a href="/api/my-data" download className={link}>
                Download a copy
              </a>
              <Link href="/account/delete" className={link}>
                Delete your account
              </Link>
            </div>
          </Card>
          <Card title="Leave this device">
            <LogOut />
          </Card>
        </div>
      </div>
    </PageHead>
  );
}
