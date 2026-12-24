import { auth } from "@/lib/auth";
import { readBody } from "@/lib/transfer";

// The library has many more endpoints. Only the ones the site uses are open.
const open = new Set([
  "POST /sign-up/email",
  "POST /confirm-email",
  "POST /sign-in/email",
  "POST /sign-out",
  "POST /request-password-reset",
  "POST /reset-password",
  "POST /send-verification-email",
  "POST /change-password",
  "POST /two-factor/enable",
  "POST /two-factor/verify-totp",
  "POST /two-factor/verify-backup-code",
  "POST /two-factor/disable",
]);

/**
 * Confirms an email and logs in. It asks for the password, so nobody can sign up with
 * someone else's address and wait for them, or their mail scanner, to open the link.
 */
async function confirmEmail(request: Request) {
  const { token, password } = (await request.json().catch(() => null)) ?? {};
  let email: unknown;
  try {
    // Only says which account to try. The library checks the signature below.
    email = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).email;
  } catch {
    return Response.json({ code: "INVALID_TOKEN" }, { status: 400 });
  }
  const logIn = () =>
    auth().handler(
      new Request(new URL("/api/auth/sign-in/email", request.url), {
        method: "POST",
        headers: request.headers,
        body: JSON.stringify({ email, password }),
      }),
    );
  const first = await logIn();
  const { code } = (await first.clone().json().catch(() => null)) ?? {};
  if (code !== "EMAIL_NOT_VERIFIED") return first;
  const confirmed = await auth().api.verifyEmail({ query: { token }, asResponse: true });
  return confirmed.ok ? logIn() : confirmed;
}

async function handle(request: Request) {
  const path = new URL(request.url).pathname.replace(/^\/api\/auth/, "");
  if (!open.has(`${request.method} ${path}`)) return Response.json({ code: "NOT_FOUND" }, { status: 404 });
  try {
    const body = await readBody(request, 32 * 1024);
    if (!body) return Response.json({ code: "TOO_LARGE" }, { status: 413 });
    request = new Request(request.url, { method: request.method, headers: request.headers, body });
    return await (path === "/confirm-email" ? confirmEmail(request) : auth().handler(request));
  } catch (error) {
    // The full error can hold personal data.
    console.error("Login failed:", (error as { code?: string }).code ?? (error as Error).name);
    return Response.json({ code: "SERVER_ERROR" }, { status: 500 });
  }
}

export { handle as GET, handle as POST };
