import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Field, Notice } from "@/components/form";
import { FormPage } from "@/components/form-page";
import { readCode } from "@/lib/hours";

export const metadata: Metadata = { title: "Check a certificate" };

export default async function CheckPage({ searchParams }: PageProps<"/certificates">) {
  const { code } = await searchParams;
  const typed = typeof code === "string" ? code.trim().slice(0, 40) : "";
  const read = readCode(typed);
  if (read) redirect(`/certificates/${read}`);
  return (
    <FormPage title="Check a certificate" intro="Every VolunteerHub certificate has a code. Type it here to see if it is real.">
      <form action="/certificates" className="space-y-5">
        <Field label="Code" hint="16 characters, the digits 0 to 9 and the letters A to F, like 3F2A-91BC-07DE-55A1." name="code" autoComplete="off" maxLength={40} defaultValue={typed} />
        {typed && <Notice kind="error">A code has 16 characters: the digits 0 to 9 and the letters A to F.</Notice>}
        <button className="min-h-12 w-full cursor-pointer rounded-lg bg-primary px-6 text-lg font-medium text-on-primary hover:bg-primary-hover active:bg-primary-active">
          Check
        </button>
      </form>
    </FormPage>
  );
}
