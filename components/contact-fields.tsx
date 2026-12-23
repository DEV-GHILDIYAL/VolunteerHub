import type { Contacts } from "@/lib/volunteer";
import { Field } from "./form";

export function ContactFields({ contacts, required = true }: { contacts?: Contacts; required?: boolean }) {
  return (
    <>
      <Field label="Your phone number" name="phone" type="tel" autoComplete="tel" required={required} maxLength={30} defaultValue={contacts?.phone} />
      <Field label="Emergency contact’s name" hint="Someone we or the NGO can call if you are hurt. Tell them you gave us their number." name="emergency_name" autoComplete="off" required={required} maxLength={80} defaultValue={contacts?.emergency_name} />
      <Field label="Emergency contact’s phone number" name="emergency_phone" type="tel" autoComplete="off" required={required} maxLength={30} defaultValue={contacts?.emergency_phone} />
    </>
  );
}
