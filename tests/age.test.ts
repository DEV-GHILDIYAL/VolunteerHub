import { expect, test } from "vitest";
import { checkBirthDate } from "../lib/age";

// 23 December 2026, 01:00 in India, while it is still the 22nd in London.
const now = new Date("2026-12-22T19:30:00Z");

test.each([
  ["2008-12-23", "ok"],
  ["2008-12-24", "under-18"],
  ["2026-12-23", "under-18"],
  ["2026-12-24", "invalid"],
  ["1899-12-31", "invalid"],
  ["2001-02-29", "invalid"],
  ["23-12-2000", "invalid"],
  [undefined, "invalid"],
  [["2000-01-01"], "invalid"],
])("%s is %s", (date, result) => {
  expect(checkBirthDate(date, now)).toBe(result);
});

test("someone born on 29 February turns 18 by 1 March", () => {
  expect(checkBirthDate("2008-02-29", new Date("2026-02-28T12:00:00Z"))).toBe("under-18");
  expect(checkBirthDate("2008-02-29", new Date("2026-03-01T12:00:00Z"))).toBe("ok");
});
