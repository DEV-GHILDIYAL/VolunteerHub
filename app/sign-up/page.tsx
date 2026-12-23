import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FormPage } from "@/components/form-page";
import { getSession } from "@/lib/session";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Create your account" };

export default async function SignUpPage() {
  if (await getSession()) redirect("/account");
  return (
    <FormPage title="Create your account" intro="It is free. One account is all you need.">
      <SignUpForm />
      <p>
        Already have an account?{" "}
        <Link href="/login" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
          Log in
        </Link>
      </p>
    </FormPage>
  );
}
