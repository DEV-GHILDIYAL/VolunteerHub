import type { Metadata } from "next";
import Link from "next/link";
import { FormPage } from "@/components/form-page";
import { safeNext, withNext } from "@/lib/report";
import { ConfirmForm } from "./confirm-form";

export const metadata: Metadata = { title: "Confirm your email" };

const link = "inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4";

export default async function ConfirmEmailPage({ searchParams }: PageProps<"/confirm-email">) {
  const { token, next: wanted } = await searchParams;
  const next = safeNext(wanted);
  return (
    <FormPage welcome title="Confirm your email" intro="Enter the password you chose when you signed up.">
      {typeof token === "string" && <ConfirmForm token={token} next={next} />}
      <div className="flex flex-wrap gap-x-6">
        <Link href="/forgot-password" className={link}>
          Choose a new password
        </Link>
        <Link href={withNext("/login", next)} className={link}>
          Log in
        </Link>
      </div>
    </FormPage>
  );
}
