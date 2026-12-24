import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice } from "@/components/form";
import { FormPage } from "@/components/form-page";
import { safeNext, withNext } from "@/lib/report";
import { getSession } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { reset, next: wanted } = await searchParams;
  const next = safeNext(wanted);
  if (await getSession()) redirect(next);
  return (
    <FormPage welcome title="Log in" intro={next === "/account" ? undefined : "Log in to go on. Then you come back to the page you wanted."}>
      {reset && <Notice kind="success">Your new password is saved. Log in with it.</Notice>}
      <LoginForm next={next} />
      <p>
        New here?{" "}
        <Link href={withNext("/sign-up", next)} className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
          Create your account
        </Link>
      </p>
    </FormPage>
  );
}
