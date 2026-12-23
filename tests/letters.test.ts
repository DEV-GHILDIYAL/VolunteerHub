import { expect, test } from "vitest";
import { kinds, letter, paths, safe } from "../lib/letters";

const when = "Saturday, 26 December 2026, 8:00 am";
const about = { when, title: "Clean Miramar beach", ngo: "Mandovi River Trust" };
const silent = ["hidden", "report", "urgent_report", "answer", "suspended", "unsuspended"];

test("every kind has a whole letter that leads to a page", () => {
  for (const kind of ["kept", "ended", "left", "moving", "contact", "cleared", "no_answer", "confirmed", "promoted", "pending", "waitlisted", "rejected", "changed", "cancelled",
    "shown", "reminder", "hours", "no_show", "revoked", "attendance", "reopened", "applied", ...silent]) {
    const news = letter(kind, about)!;
    expect(kinds).toContain(kind);
    expect(news.subject && news.text && news.button).toBeTruthy();
    expect(paths[news.page]("x")).toMatch(/^\//);
    expect(news.text).not.toMatch(/undefined|null/);
  }
  expect(letter("something new", about)).toBeUndefined();
});

test("an email says which event it is about", () => {
  expect(letter("confirmed", about)).toMatchObject({
    subject: "Your place is confirmed: Clean Miramar beach",
    text: `You have a place at “Clean Miramar beach” by Mandovi River Trust on ${when} (India time). Its page shows where to go and whom to call.`,
  });
  expect(letter("applied", about)!.text).toContain("join your event “Clean Miramar beach” on");
  for (const kind of kinds.filter((kind) => !silent.includes(kind))) {
    expect(letter(kind, about)!.subject).toMatch(/: Clean Miramar beach$/);
    expect(letter(kind, about)!.text).toContain("“Clean Miramar beach”");
    expect(letter(kind, about)!.text).toContain(`${when} (India time)`);
  }
});

test("no title where it may be the reason, or where the email is not about one event", () => {
  for (const kind of silent) expect(JSON.stringify(letter(kind, about))).not.toMatch(/Miramar|Mandovi/);
});

test("without a title the words stay as they were", () => {
  for (const title of [undefined, null]) {
    expect(letter("confirmed", { when, title })).toMatchObject({
      subject: "Your place is confirmed",
      text: `You have a place at the event on ${when} (India time). Its page shows where to go and whom to call.`,
    });
    expect(letter("changed", { when, title })!.text).toMatch(/^An event you joined has a new time or place\./);
    expect(letter("cancelled", { when, title })!.text).toMatch(/^The event on /);
  }
});

test("typed text cannot become code in an email", () => {
  expect(safe(`<b>&"'`)).toBe("&lt;b&gt;&amp;&quot;&#39;");
  expect(safe("Clean Miramar beach")).toBe("Clean Miramar beach");
});
