// @vitest-environment node
import { NextRequest } from "next/server";
import { expect, it } from "vitest";
import { proxy } from "./proxy";

const origin = "https://oat.example";

it("serves the public homepage at the root for visitors", () => {
  const response = proxy(new NextRequest(origin + "/?source=test"));
  expect(response.headers.get("x-middleware-rewrite")).toBe(
    origin + "/welcome?source=test",
  );
});

it("keeps the boards index at the root for a session cookie", () => {
  const request = new NextRequest(origin);
  request.cookies.set("better-auth.session_token", "fixture");
  expect(proxy(request).headers.get("x-middleware-next")).toBe("1");
});

it("still redirects visitors opening a board to login", () => {
  const response = proxy(new NextRequest(origin + "/example-board"));
  expect(response.headers.get("location")).toBe(origin + "/login");
});
