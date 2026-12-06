import assert from "node:assert/strict";
import { test } from "node:test";
import { loginRedirect, safeNext, type GateRequest } from "./rules.ts";

const visit = (pathname: string, over: Partial<GateRequest> = {}): string | null =>
  loginRedirect({ method: "GET", pathname, search: "", isAction: false, isMember: false, ...over });

test("a visitor who is not a member goes from a member page straight to login, with the page to come back to", () => {
  assert.equal(visit("/income"), "/login?next=/income");
  assert.equal(visit("/homework"), "/login?next=/homework");
  assert.equal(visit("/me"), "/login?next=/me");
  assert.equal(visit("/me/keys"), "/login?next=/me/keys", "pages under /me as well");
  assert.equal(visit("/me", { method: "HEAD" }), "/login?next=/me");
});

test("the query comes along, encoded so it stays inside next", () => {
  const target = visit("/me", { search: "?tab=key&x=1" })!;
  assert.equal(target, "/login?next=/me%3Ftab%3Dkey%26x%3D1");
  const next = new URL(target, "http://self.invalid").searchParams.get("next");
  assert.equal(next, "/me?tab=key&x=1");
  assert.equal(safeNext(next), next, "the login page keeps it as it is");
});

test("members, Server Actions and other methods pass through", () => {
  assert.equal(visit("/income", { isMember: true }), null);
  assert.equal(visit("/me", { isAction: true, method: "POST" }), null, "the action redirects on its own");
  assert.equal(visit("/homework", { method: "POST" }), null);
});

test("admin, login, the callback, API routes and public pages are never sent to login", () => {
  for (const path of ["/admin", "/login", "/auth/callback", "/api/cron/sunday", "/api/sunday/ml", "/", "/revenue", "/enhance", "/meow", "/incomes"]) {
    assert.equal(visit(path), null, path);
  }
});

test("next is always a same-site path: anything odd falls back to the home page", () => {
  // The proxy only sees paths, but the rule holds on its own too.
  for (const [pathname, search] of [
    ["/me", "?a=\\evil"],
    ["/me/", "\t/evil.com"],
  ]) {
    const target = visit(pathname, { search })!;
    assert.ok(target.startsWith("/login?next="), target);
    const next = new URL(target, "http://self.invalid").searchParams.get("next")!;
    assert.equal(safeNext(next), next, target);
    assert.equal(new URL(next, "http://self.invalid").origin, "http://self.invalid", target);
  }
  assert.equal(visit("/me", { search: "?a=\\evil" }), "/login?next=/");
  // The target itself is always our own /login: the next value cannot turn it into another host.
  for (const search of ["?//evil.com", "?@evil.com", "?x=https://evil.com"]) {
    const target = visit("/income", { search })!;
    assert.equal(new URL(target, "http://self.invalid").origin, "http://self.invalid", search);
    assert.equal(new URL(target, "http://self.invalid").pathname, "/login", search);
  }
});
