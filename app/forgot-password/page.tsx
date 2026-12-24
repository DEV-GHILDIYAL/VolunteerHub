import type { Metadata } from "next";
import { FormPage } from "@/components/form-page";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <FormPage welcome title="Reset your password" intro="We will email you a link to choose a new one.">
      <ForgotForm />
    </FormPage>
  );
}
