import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FormPage } from "@/components/form-page";
import { documents, type DocumentKind } from "@/lib/ngo";
import { isOpen, myNgo } from "@/lib/ngo-server";
import { requireUser } from "@/lib/session";
import { DocumentUpload } from "./document-upload";

export const metadata: Metadata = { title: "Documents" };

export default async function DocumentsPage() {
  const mine = await myNgo((await requireUser()).id);
  if (!mine || !isOpen(mine.ngo.status)) redirect("/ngo");
  return (
    <FormPage title="Documents" intro="Part 3 of 3">
      <p>PDF, JPG or PNG, up to 5 MB each. Only you and our admins can open them.</p>
      <p className="font-medium">Never upload an Aadhaar card. We do not need it.</p>
      <ul className="divide-y divide-line border-y border-line">
        {(Object.keys(documents) as DocumentKind[]).map((kind) => (
          <DocumentUpload key={kind} kind={kind} file={mine.files.find((file) => file.kind === kind)} />
        ))}
      </ul>
      <Link
        href="/ngo"
        className="flex min-h-14 items-center justify-center rounded-full bg-primary px-6 text-lg font-semibold text-on-primary hover:bg-primary-hover active:bg-primary-active"
      >
        Continue
      </Link>
    </FormPage>
  );
}
