"use server";

import { actionUser } from "@/lib/action-user";
import { consume } from "@/lib/auth";
import { loggedOut } from "@/lib/logged-out";
import { InputError, parseContact, parseDetails } from "@/lib/ngo";
import { change } from "@/lib/ngo-server";
import { tellAdmins } from "@/lib/tell-admins";

// Every action returns what went wrong, or nothing.

export async function saveDetails(data: FormData) {
  const user = await actionUser();
  if (!user) return loggedOut;
  return change(user.id, (client) => {
    const details = parseDetails(data);
    const names = Object.keys(details);
    return client.query(
      `insert into public.ngos (owner_id, ${names.join(", ")}) values ($1, ${names.map((_, i) => `$${i + 2}`).join(", ")})
       on conflict (owner_id) do update set ${names.map((name) => `${name} = excluded.${name}`).join(", ")}`,
      [user.id, ...Object.values(details)],
    );
  });
}

export async function saveContact(data: FormData) {
  const user = await actionUser();
  if (!user) return loggedOut;
  return change(user.id, async (client) => {
    const contact = parseContact(data);
    const { rowCount } = await client.query(
      `update public.ngos set ${Object.keys(contact).map((name, i) => `${name} = $${i + 2}`).join(", ")} where owner_id = $1`,
      [user.id, ...Object.values(contact)],
    );
    if (!rowCount) throw new InputError("This application cannot be changed right now. Fill in the NGO details first.");
  });
}

export async function removeDocument(id: string) {
  const user = await actionUser();
  if (!user) return loggedOut;
  return change(user.id, (client) => client.query("select public.remove_document($1)", [id]));
}

export async function removePicture(id: string) {
  const user = await actionUser();
  if (!user) return loggedOut;
  return change(user.id, (client) => client.query("select public.remove_picture($1)", [id]));
}

export async function sendApplication(data: FormData) {
  const user = await actionUser();
  if (!user) return loggedOut;
  if (data.get("accept") !== "on") return "Tick the box to accept the rules for NGOs.";
  if (!(await consume(`submit:${user.id}`, { window: 24 * 3600, max: 10 })).allowed) {
    return "You have sent this many times today. Try again tomorrow.";
  }
  let admins: string[] = [];
  const problem = await change(user.id, async (client) => {
    admins = (await client.query<{ ids: string[] }>("select public.submit_ngo() as ids")).rows[0]!.ids;
  });
  if (!problem) void tellAdmins(admins, "NGO").catch(() => console.error("Admins were not told about an application"));
  return problem;
}

export async function reopen() {
  const user = await actionUser();
  if (!user) return loggedOut;
  return change(user.id, (client) => client.query("select public.reopen_ngo()"));
}
