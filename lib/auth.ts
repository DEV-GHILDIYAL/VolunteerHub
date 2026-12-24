import "server-only";
import { createHash } from "node:crypto";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";
import { checkBirthDate } from "./age";
import { authDb } from "./db";
import { sendEmail } from "./email";
import { safeNext, withNext } from "./report";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type Rule = { window: number; max: number; perAddress?: boolean };

// One atomic statement, so tries sent at the same moment cannot slip past the limit.
export async function consume(key: string, { window, max }: Rule) {
  if (Math.random() < 0.01) await authDb().query("delete from auth.limits where resets_at < now()");
  const { rows } = await authDb().query<{ count: number; wait: number }>(
    `insert into auth.limits as l (key, count, resets_at) values ($1, 1, now() + make_interval(secs => $2))
     on conflict (key) do update set
       count = case when l.resets_at <= now() then 1 else l.count + 1 end,
       resets_at = case when l.resets_at <= now() then excluded.resets_at else l.resets_at end
     returning count, ceil(extract(epoch from resets_at - now()))::int as wait`,
    [key, window],
  );
  const row = rows[0]!;
  return row.count <= max ? { allowed: true, retryAfter: null } : { allowed: false, retryAfter: row.wait };
}

// Hashed, so the table never holds the address of someone who has no account.
const accountKey = (action: string, email: string) =>
  `${action}:${createHash("sha256").update(email.trim().toLowerCase()).digest("hex")}`;

const accountRules: Record<string, { action: string; rules: Rule[] }> = {
  "/sign-in/email": {
    action: "login",
    // Tight per internet address, so a stranger's wrong passwords do not lock the owner out.
    rules: [{ window: 15 * MINUTE, max: 10, perAddress: true }, { window: 15 * MINUTE, max: 100 }],
  },
  "/sign-up/email": { action: "sign-up", rules: [{ window: HOUR, max: 5 }] },
  "/request-password-reset": { action: "reset", rules: [{ window: MINUTE, max: 1 }, { window: HOUR, max: 5 }] },
  "/send-verification-email": { action: "verify", rules: [{ window: MINUTE, max: 1 }, { window: HOUR, max: 5 }] },
};

const limitKey = (action: string, email: string, index: number, address = "") => `${accountKey(action, email)}:${index}:${address}`;
const addressOf = (headers?: Headers) => headers?.get("cf-connecting-ip") ?? "";

async function enforce(key: string, rule: Rule) {
  const { allowed, retryAfter } = await consume(key, rule);
  if (!allowed) throw new APIError("TOO_MANY_REQUESTS", { code: "TOO_MANY_TRIES", message: "Too many tries.", retryAfter });
}

/** One line, without signs that turn the text around it. */
const isName = (name: unknown): name is string => typeof name === "string" && /^[^\p{Cc}\u202A-\u202E\u2066-\u2069]{1,80}$/u.test(name) && /\p{L}/u.test(name.replace(/\p{Default_Ignorable_Code_Point}/gu, ""));

const refuse = (code: string, message: string) => new APIError("BAD_REQUEST", { code, message });

function create() {
  const siteUrl = process.env.SITE_URL;
  const secret = process.env.AUTH_SECRET;
  if (!siteUrl || !secret) throw new Error("SITE_URL and AUTH_SECRET are required");
  // Over plain http the login cookie could be read on the way.
  if (!/^(https:\/\/|http:\/\/localhost(:|\/|$))/.test(siteUrl)) throw new Error("SITE_URL must start with https://");

  return betterAuth({
    appName: "VolunteerHub",
    baseURL: siteUrl,
    secret,
    database: authDb(),
    telemetry: { enabled: false },
    // Details of an error can hold personal data, so only its code is logged.
    logger: {
      level: "error",
      log: (_level, message, ...details) =>
        // Messages can repeat what a visitor sent, so they are kept to one short line.
        console.error("Login:", message.replace(/\p{C}+/gu, " ").slice(0, 200), details.map((d) => (d as { code?: string } | null)?.code).filter(Boolean).join(" ")),
    },
    // The route logs unexpected errors by code only.
    onAPIError: { throw: true },
    user: { additionalFields: { dateOfBirth: { type: "string", required: true, returned: false } } },
    databaseHooks: {
      session: {
        create: {
          // After the password and the second step, so a stranger does not learn it.
          before: async ({ userId }) => {
            const { rowCount } = await authDb().query('select from auth."user" where id = $1 and "suspendedAt" is not null', [userId]);
            if (rowCount) throw new APIError("FORBIDDEN", { code: "ACCOUNT_SUSPENDED", message: "This account is suspended." });
          },
        },
      },
    },
    session: { expiresIn: 7 * DAY, disableSessionRefresh: true },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 10,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: HOUR,
      // Emails are not awaited: a slower answer would show that the account exists.
      sendResetPassword: async ({ user, token }) => {
        void sendEmail({
          to: user.email,
          subject: "Choose a new password",
          text: "Someone asked to reset the password for this email. The link works once, for one hour. If it was not you, ignore this email and your password stays the same.",
          button: "Choose a new password",
          url: `${siteUrl}/reset-password?token=${token}`,
        });
      },
      onPasswordReset: async ({ user }) => {
        // The link was opened from their inbox, so the address is theirs.
        await authDb().query('update auth."user" set "emailVerified" = true where id = $1', [user.id]);
        await authDb().query("delete from auth.limits where starts_with(key, $1)", [accountKey("login", user.email)]);
      },
      // The sign-up page says the same thing either way; only the inbox owner learns the truth.
      onExistingUserSignUp: async ({ user }) => {
        void sendEmail({
          to: user.email,
          subject: "You already have an account",
          text: "Someone tried to sign up with this email, but it already has an account. If it was you, log in, or choose a new password if you have forgotten it. If it was not you, ignore this email.",
          button: "Choose a new password",
          url: `${siteUrl}/forgot-password`,
        });
      },
    },
    emailVerification: {
      expiresIn: DAY,
      sendVerificationEmail: async ({ user, token, url }) => {
        // Travels inside the email, so it also works in another browser.
        const next = safeNext(new URL(url).searchParams.get("callbackURL"));
        void sendEmail({
          to: user.email,
          subject: "Confirm your email",
          text: "Confirm this email address to finish creating your account. The link works for one day. You will need the password you chose. If you did not sign up, ignore this email.",
          button: "Confirm my email",
          url: withNext(`${siteUrl}/confirm-email?token=${token}`, next),
        });
      },
    },
    rateLimit: {
      enabled: true,
      window: 5 * MINUTE,
      max: 300,
      // A shared Wi-Fi has one address for hundreds of people, so these are high.
      // The tight limits are per account, below. The library's own rules allow 3 in 10 seconds.
      customRules: { "/**": { window: 5 * MINUTE, max: 300 } },
      customStorage: { consume },
    },
    // Only the Cloudflare tunnel can reach the app, and Cloudflare always replaces this header.
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    plugins: [twoFactor()],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Before the email is looked up, so the answer is the same for a registered address.
        if (ctx.path === "/sign-up/email") {
          const { rows } = await authDb().query<{ paused: boolean }>("select auth.is_paused('sign_up') as paused");
          if (rows[0]!.paused) throw refuse("PAUSED", "New accounts are paused.");
          const { name, dateOfBirth, acceptTerms } = ctx.body ?? {};
          if (!isName(name)) {
            throw refuse("BAD_NAME", "Enter your name, up to 80 characters.");
          }
          const age = checkBirthDate(dateOfBirth);
          if (age === "invalid") throw refuse("BAD_BIRTH_DATE", "Enter your real date of birth.");
          if (age === "under-18") throw refuse("UNDER_18", "You must be 18 or older to create an account.");
          if (acceptTerms !== true) throw refuse("TERMS_REQUIRED", "Accept the terms and privacy notice.");
        }
        // Remembering a device would let it skip the second factor for a month.
        if (ctx.body?.trustDevice) throw refuse("NOT_ALLOWED", "Devices cannot be remembered.");

        // Someone using a stolen login must not be able to guess the password here.
        if (ctx.path === "/two-factor/enable" || ctx.path === "/two-factor/disable" || ctx.path === "/change-password") {
          const session = await getSessionFromCtx(ctx);
          if (session) await enforce(`password:${session.user.id}`, { window: 15 * MINUTE, max: 10 });
        }

        // Whoever else is logged in may be the reason for the new password.
        if (ctx.path === "/change-password" && ctx.body?.revokeOtherSessions !== true) throw refuse("NOT_ALLOWED", "Other devices must be logged out.");

        const limit = accountRules[ctx.path];
        if (!limit) return;
        const email: unknown = ctx.body?.email;
        if (typeof email !== "string") throw refuse("INVALID_EMAIL", "Enter a valid email.");
        for (const [index, rule] of limit.rules.entries()) {
          await enforce(limitKey(limit.action, email, index, rule.perAddress ? addressOf(ctx.headers) : ""), rule);
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/email" && !(ctx.context.returned instanceof Error)) {
          await authDb().query("delete from auth.limits where key = $1", [
            limitKey("login", ctx.body.email, 0, addressOf(ctx.headers)),
          ]);
        }
        if (ctx.path === "/change-password" && !(ctx.context.returned instanceof Error)) {
          const { user } = ctx.context.returned as { user: { email: string } };
          void sendEmail({
            to: user.email,
            subject: "Your password was changed",
            text: "The password of your VolunteerHub account was just changed, and every other device was logged out. If it was not you, choose a new password now.",
            button: "Choose a new password",
            url: `${siteUrl}/forgot-password`,
          });
        }
      }),
    },
  });
}

let instance: ReturnType<typeof create> | undefined;

// Created on first use, because the build has no secrets.
export const auth = () => (instance ??= create());

const refusals: Record<string, string> = {
  ADMIN_ACCOUNT: "An admin’s account cannot be deleted here. Another admin has to take your admin rights away first.",
  EVENTS_COMING: "Your NGO has coming events, and people count on them. Cancel them first, then delete your account.",
  PHOTO_HIDDEN: "Someone asked us to look at a photo of your NGO. You can delete your account as soon as an admin has decided about it.",
  LIST_OPEN: "An event of your NGO ended less than 72 hours ago, and some volunteers have no attendance yet. Submit the list first, so they get their hours.",
};

/** Returns what went wrong, or nothing. */
export async function changeName(userId: string, name: unknown): Promise<string | undefined> {
  if (!isName(name)) return "Enter your name, up to 80 characters.";
  // An NGO knows people by their name, so it cannot change all the time.
  if (!(await consume(`name:${userId}`, { window: 30 * DAY, max: 3 })).allowed) return "You have changed your name three times this month. Try again later.";
  await authDb().query('update auth."user" set name = $2, "updatedAt" = now() where id = $1', [userId, name.trim()]);
}

/** Deletes the account for good. Returns what went wrong, or nothing. */
export async function deleteAccount(user: { id: string; email: string }, password: string, headers: Headers): Promise<string | undefined> {
  // The same count as for other password checks, so a stolen login cannot guess here either.
  if (!(await consume(`password:${user.id}`, { window: 15 * MINUTE, max: 10 })).allowed) return "Too many tries. Wait 15 minutes, then try again.";
  try {
    await auth().api.verifyPassword({ body: { password }, headers });
  } catch (error) {
    if (error instanceof APIError) return "That password is not right.";
    throw error;
  }
  try {
    await authDb().query("select auth.delete_account($1)", [user.id]);
  } catch (error) {
    const known = refusals[(error as Error).message];
    if (known) return known;
    throw error;
  }
  void sendEmail({
    to: user.email,
    subject: "Your account is deleted",
    text: "We deleted your VolunteerHub account, as you asked. If it was not you, someone knows your password: change it wherever else you use it.",
    button: "Open VolunteerHub",
    url: process.env.SITE_URL!,
  });
}

/** The only way out of the login data for the rest of the site: addresses to write to, by account id. */
export async function emailsOf(userIds: string[]) {
  const { rows } = await authDb().query<{ id: string; email: string }>('select id, email from auth."user" where id = any($1)', [userIds]);
  return new Map(rows.map((row) => [row.id, row.email]));
}
