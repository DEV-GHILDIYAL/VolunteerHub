import { expect, test } from "vitest";
import { homeOf } from "../lib/report";

test("one home counts once, whatever IPv6 address it uses", () => {
  expect(homeOf("2405:201:b4:b4::1")).toBe(homeOf("2405:0201:00b4:b4:0:0:0:2"));
  expect(homeOf("2405:201::1")).toBe("2405:201:0:0");
  expect(homeOf("2405:201:b4:b5::1")).not.toBe(homeOf("2405:201:b4:b4::1"));
  expect(homeOf("49.36.1.2")).toBe("49.36.1.2");
});
