import type { Metadata } from "next";
import Link from "next/link";
import { FormPage } from "@/components/form-page";

export const metadata: Metadata = { title: "Your account is deleted", robots: { index: false } };

export default function GoodbyePage() {
  return (
    <FormPage title="Your account is deleted" intro="We sent you one last email to confirm it. Thank you for the time you gave.">
      <Link href="/" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
        Go to the home page
      </Link>
    </FormPage>
  );
}
