import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice } from "@/components/form";
import { FormPage } from "@/components/form-page";
import { isId } from "@/lib/event-server";
import { getSession } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { reset, event } = await searchParams;
  // Only an event of ours, never an address from the link itself.
  const next = typeof event === "string" && isId(event) ? `/events/${event}` : "/account";
  if (await getSession()) redirect(next);
  return (
    <FormPage title="Log in">
      {reset && <Notice kind="success">Your new password is saved. Log in with it.</Notice>}
      <LoginForm next={next} />
      <p>
        New here?{" "}
        <Link href="/sign-up" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
          Create your account
        </Link>
      </p>
    </FormPage>
  );
}
