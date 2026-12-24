import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FormPage } from "@/components/form-page";
import { safeNext, withNext } from "@/lib/report";
import { getSession } from "@/lib/session";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Create your account" };

const intros = (next: string) =>
  next.startsWith("/ngo")
    ? "First your own account. After that you continue with your NGO."
    : next.startsWith("/events/")
      ? "It is free. After that you come back to the event."
      : "It is free. One account is all you need.";

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  const next = safeNext((await searchParams).next);
  if (await getSession()) redirect(next);
  return (
    <FormPage welcome title="Create your account" intro={intros(next)}>
      <SignUpForm next={next} />
      <p>
        Already have an account?{" "}
        <Link href={withNext("/login", next)} className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
          Log in
        </Link>
      </p>
    </FormPage>
  );
}
