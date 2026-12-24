"use server";

import { actionUser } from "@/lib/action-user";
import { changeName } from "@/lib/auth";
import { loggedOut } from "@/lib/logged-out";

/** Returns what went wrong, or nothing. */
export async function saveName(data: FormData) {
  const user = await actionUser();
  return user ? changeName(user.id, data.get("name")) : loggedOut;
}
