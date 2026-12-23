import { expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { readBody, transfer } = await import("../lib/transfer");

const post = (body: BodyInit) => new Request("http://localhost", { method: "POST", body });

test("a body is read up to its limit", async () => {
  expect((await readBody(post("12345"), 5))?.toString()).toBe("12345");
  expect(await readBody(post("123456"), 5)).toBeUndefined();
});

test("one file per person and three downloads in total move at a time", async () => {
  let finish = () => {};
  const wait = new Promise<void>((resolve) => (finish = resolve));
  const slow = async () => {
    await wait;
    return new Response("ok");
  };
  const first = ["a", "b"].map((user) => transfer("download", user, slow));
  expect((await transfer("download", "a", slow)).status).toBe(503);
  first.push(transfer("download", "c", slow));
  expect((await transfer("download", "d", slow)).status).toBe(503);
  expect((await transfer("upload", "a", async () => new Response("ok"))).status).toBe(200);
  finish();
  for (const response of await Promise.all(first)) expect(response.status).toBe(200);
  expect((await transfer("download", "a", slow)).status).toBe(200);
  await expect(transfer("download", "a", () => Promise.reject(new Error("x")))).rejects.toThrow("x");
  expect((await transfer("download", "a", slow)).status).toBe(200);
});
