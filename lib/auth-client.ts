const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password do not match.",
  INVALID_EMAIL: "Enter a valid email address.",
  INVALID_PASSWORD: "That password is not right.",
  PASSWORD_TOO_SHORT: "Use at least 10 characters for your password.",
  PASSWORD_TOO_LONG: "Use at most 128 characters for your password.",
  EMAIL_NOT_VERIFIED: "Confirm your email first. Open the link we sent you.",
  INVALID_TOKEN: "This link has expired or was already used. Ask for a new one.",
  TOKEN_EXPIRED: "This link has expired. Log in and we can send you a new one.",
  INVALID_CODE: "That code is not right. Codes change every 30 seconds, so try the newest one.",
  INVALID_BACKUP_CODE: "That backup code is not right, or it was already used.",
  INVALID_TWO_FACTOR_COOKIE: "This took too long. Log in again.",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Too many wrong codes. Log in again.",
  ACCOUNT_TEMPORARILY_LOCKED: "Too many wrong codes. Wait 15 minutes, then try again.",
  BAD_NAME: "Enter your name, up to 80 characters.",
  BAD_BIRTH_DATE: "Enter your real date of birth.",
  UNDER_18: "You must be 18 or older to create an account. We have not saved your details.",
  ACCOUNT_SUSPENDED: "This account is suspended after a report. The email we sent you says more.",
  PAUSED: "We cannot take new accounts right now. Try again tomorrow.",
  TERMS_REQUIRED: "Tick the box to accept the terms and privacy notice.",
};

type Result<T> = { data: T; error?: undefined; code?: undefined } | { data?: undefined; error: string; code?: string };

export async function post<T = unknown>(path: string, body: object = {}): Promise<Result<T>> {
  try {
    const response = await fetch(`/api/auth${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (response.ok) return { data };
    const known = data?.code && messages[data.code];
    if (known) return { error: known, code: data.code };
    if (response.status === 429) {
      const seconds = Number(data?.retryAfter ?? response.headers.get("X-Retry-After")) || 60;
      const wait = seconds > 90 ? `${Math.ceil(seconds / 60)} minutes` : "a minute";
      return { error: `Too many tries. Wait ${wait}, then try again.` };
    }
    return { error: "Something went wrong on our side. Try again in a minute." };
  } catch {
    return { error: "We could not reach VolunteerHub. Check your internet and try again." };
  }
}

/** A full page load, so the header and every page see the new login state. */
export const leaveTo = (path: string) => window.location.assign(path);

/** Runs an action, then opens the next page if nothing went wrong. */
export const then = (path: string, action: (data: FormData) => Promise<string | undefined>) => async (data: FormData) => {
  const problem = await action(data);
  if (problem) return problem;
  leaveTo(path);
};
