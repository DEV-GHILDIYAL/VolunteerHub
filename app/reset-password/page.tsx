import type { Metadata } from "next";
import Link from "next/link";
import { FormPage } from "@/components/form-page";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  return (
    <FormPage welcome title="Choose a new password" intro="This logs you out on every device.">
      {typeof token === "string" && <ResetForm token={token} />}
      <Link href="/forgot-password" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
        Ask for a new link
      </Link>
    </FormPage>
  );
}
