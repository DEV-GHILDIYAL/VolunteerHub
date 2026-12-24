// Shared by the pages, the server actions and the tests. The database repeats the rules that matter.

export const kinds = { trust: "Trust", society: "Society", section8: "Section 8 company" } as const;

export const skills = [
  "Accounting", "Carpentry and repairs", "Computers", "Cooking", "Design", "Driving", "Event planning", "First aid",
  "Medical", "Photography", "Sign language", "Social media", "Teaching", "Translation", "Writing",
] as const;
export const causes = [
  "Animals", "Arts and culture", "Children", "Disability", "Disaster relief", "Education", "Elderly care",
  "Environment", "Food and hunger", "Health", "Livelihoods", "Women",
] as const;

export const states = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh",
  "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra",
  "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim",
  "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
] as const;

export const documents = {
  registration: {
    label: "Registration certificate",
    hint: "Society: the registration certificate. Trust: the trust deed or public trust certificate. Section 8 company: the certificate of incorporation.",
    required: true,
  },
  authorisation: {
    label: "Letter that lets you represent the NGO",
    hint: "On the NGO’s letterhead, naming you, and signed by a different office bearer.",
    required: true,
  },
  pan: { label: "PAN card of the NGO", hint: "The NGO’s own card, never a person’s.", required: false },
  tax_12a: { label: "12A or 12AB certificate", hint: "Section 332 in the new numbering.", required: false },
  tax_80g: { label: "80G certificate", hint: "Section 354 in the new numbering.", required: false },
} as const;
export type DocumentKind = keyof typeof documents;

// The keys match the list in review_ngo().
export const checks = {
  certificate: "The certificate is readable, and its name, number, date and state match the form.",
  record: "I found the public record. If there is none, I saw other proof and spoke on a video call.",
  expiry: "The registration has not expired.",
  duplicate: "No other NGO here uses this registration number or Darpan ID.",
  callback: "I contacted the NGO on a number or email from Darpan or its official website, not from this form, and it confirmed this person.",
  website: "Its website and social pages match the work it describes.",
  privacy: "No file contains an Aadhaar or other personal data we do not need.",
} as const;

export const decisions = {
  verified: "Approve",
  changes_requested: "Ask for changes",
  rejected: "Reject",
  suspended: "Suspend",
  reinstated: "End the suspension",
} as const;
export type Decision = keyof typeof decisions;

export type Status = "draft" | "submitted" | "changes_requested" | "verified" | "rejected" | "suspended";

/** Its message is written for the person filling in the form. */
export class InputError extends Error {}

export function text(data: FormData, name: string, label: string, max: number, { lines = false, optional = false } = {}) {
  const raw = data.get(name);
  const value = (typeof raw === "string" ? raw : "").replace(/\r\n?/g, "\n").trim();
  if (!value) {
    if (optional) return null;
    throw new InputError(`${label} is missing.`);
  }
  if (value.length > max) throw new InputError(`${label} can be ${max} characters at most.`);
  // Hidden characters can make text look different from what it is. Indian scripts need the two joiners.
  // The last five look like empty space.
  if (/\p{Cc}|(?![\u200C\u200D])\p{Cf}|[\u115F\u1160\u2800\u3164\uFFA0]/u.test(lines ? value.replaceAll("\n", "") : value)) {
    throw new InputError(`${label} contains a character we cannot accept. Type it again instead of pasting.`);
  }
  if (!/[\p{L}\p{N}]/u.test(value)) throw new InputError(`${label} needs letters or numbers.`);
  return value;
}
export const needed = (...args: Parameters<typeof text>) => text(...args) as string;

export function choice<T extends string>(value: unknown, allowed: readonly T[], message: string): T {
  if (!allowed.includes(value as T)) throw new InputError(message);
  return value as T;
}

/** Lookalike letters from other alphabets would hide that two NGOs use one number. */
function plain(value: string, label: string) {
  if (!/^[\x20-\x7E]*$/.test(value)) throw new InputError(`${label} can only have English letters, digits and signs like / and -.`);
  return value;
}

function date(value: string, label: string) {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : undefined;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new InputError(`${label} is not a real date.`);
  }
  return value;
}

export const todayInIndia = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

function website(value: string | null) {
  if (!value) return null;
  const url = URL.parse(value.includes("://") ? value : `https://${value}`);
  if (url?.protocol !== "https:" || !url.hostname.includes(".") || url.username || url.href.length > 300) {
    throw new InputError("Enter a website address that starts with https://.");
  }
  return url.href;
}

export function parseDetails(data: FormData, today = todayInIndia()) {
  const registeredOn = date(needed(data, "registered_on", "Registration date", 10), "Registration date");
  if (registeredOn > today || registeredOn < "1800-01-01") throw new InputError("Registration date must be in the past.");
  const expires = text(data, "expires_on", "Expiry date", 10, { optional: true });
  if (expires && date(expires, "Expiry date") <= today) {
    throw new InputError("This registration has expired. Renew it first, then apply.");
  }
  const picked = [...new Set(data.getAll("causes"))].map((cause) => choice(cause, causes, "Choose causes from the list."));
  if (picked.length < 1 || picked.length > 5) throw new InputError("Choose 1 to 5 causes.");
  const number = plain(needed(data, "registration_number", "Registration number", 60), "Registration number");
  if (!/[A-Za-z0-9]/.test(number)) throw new InputError("Enter the registration number as it is on the certificate.");
  return {
    legal_name: needed(data, "legal_name", "Legal name", 200),
    kind: choice(data.get("kind"), Object.keys(kinds) as (keyof typeof kinds)[], "Choose the type of NGO."),
    registration_number: number,
    state: choice(data.get("state"), states, "Choose the state."),
    registered_on: registeredOn,
    expires_on: expires,
    darpan_id: plain(text(data, "darpan_id", "Darpan ID", 30, { optional: true }) ?? "", "Darpan ID").toUpperCase() || null,
    address: needed(data, "address", "Address", 400, { lines: true }),
    website: website(text(data, "website", "Website", 300, { optional: true })),
    causes: picked,
    description: needed(data, "description", "Description", 600, { lines: true }),
  };
}

export function phone(data: FormData, name: string, label = "Phone number") {
  const value = needed(data, name, label, 30).replace(/\(0\)|[\s().\p{Pd}]/gu, "");
  // 98765 43210, a landline like 0832 222 3333, or a foreign number with +. A missing digit matters in an emergency.
  const indian = /^(?:\+|00)?910?([1-9]\d{9})$/.exec(value);
  if (indian) return `+91${indian[1]}`;
  if (/^[6-9]\d{9}$|^0[1-9]\d{9}$/.test(value) || (/^\+[1-9]\d{7,14}$/.test(value) && !value.startsWith("+91"))) return value;
  throw new InputError(`${label} is not right. A mobile number has 10 digits, a landline starts with 0, and a number from another country starts with +.`);
}

export function parseContact(data: FormData) {
  const email = needed(data, "complaints_email", "Email for complaints", 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InputError("Enter a valid email for complaints.");
  return {
    contact_name: needed(data, "contact_name", "Your full name", 80),
    contact_role: needed(data, "contact_role", "Your role", 80),
    contact_phone: phone(data, "contact_phone"),
    complaints_name: needed(data, "complaints_name", "Name of the person for complaints", 80),
    complaints_email: email,
  };
}

export function parseReview(data: FormData) {
  return {
    decision: choice(data.get("decision"), Object.keys(decisions) as Decision[], "Choose a decision."),
    checks: Object.keys(checks).filter((key) => data.getAll("checks").includes(key)),
    reason: text(data, "reason", "The reason", 1000, { lines: true, optional: true }),
    notes: text(data, "notes", "Private notes", 2000, { lines: true, optional: true }),
  };
}

export const formatDate = (value: string | Date) =>
  new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
