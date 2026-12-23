import type { Metadata } from "next";
import Link from "next/link";
import { FormPage } from "@/components/form-page";
import { ConfirmForm } from "./confirm-form";

export const metadata: Metadata = { title: "Confirm your email" };

const link = "inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4";

export default async function ConfirmEmailPage({ searchParams }: PageProps<"/confirm-email">) {
  const { token } = await searchParams;
  return (
    <FormPage title="Confirm your email" intro="Enter the password you chose when you signed up.">
      {typeof token === "string" && <ConfirmForm token={token} />}
      <div className="flex flex-wrap gap-x-6">
        <Link href="/forgot-password" className={link}>
          Choose a new password
        </Link>
        <Link href="/login" className={link}>
          Log in
        </Link>
      </div>
    </FormPage>
  );
}
