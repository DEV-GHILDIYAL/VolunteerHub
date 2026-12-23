// "ok", "under-18" or "invalid" for a yyyy-mm-dd date of birth, by today's date in India.
export function checkBirthDate(value: unknown, now = new Date()): "ok" | "under-18" | "invalid" {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "invalid";
  const date = new Date(`${value}T00:00:00Z`);
  // JavaScript turns 30 February into 2 March, so compare it back.
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return "invalid";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
  if (value < "1900-01-01" || value > today) return "invalid";
  const eighteenYearsAgo = `${Number(today.slice(0, 4)) - 18}${today.slice(4)}`;
  return value <= eighteenYearsAgo ? "ok" : "under-18";
}
