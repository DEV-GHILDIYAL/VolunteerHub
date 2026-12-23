import "server-only";
import { getSession } from "./session";

/** For server actions: no redirect, because leaving the page would throw away what was typed. Pages use requireUser(). */
export const actionUser = async () => (await getSession())?.user;
