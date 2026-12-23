"use server";

import { headers } from "next/headers";
import { deleteAccount } from "@/lib/auth";
import { requireUser } from "@/lib/session";

/** Returns what went wrong, or nothing. */
export async function deleteMine(data: FormData) {
  const user = await requireUser();
  if (data.get("sure") !== "on") return "Tick the box first.";
  const password = data.get("password");
  if (typeof password !== "string") return "Enter your password.";
  return deleteAccount(user, password, await headers());
}
