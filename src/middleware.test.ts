import { describe, expect, it } from "vitest";
import { defaultConfig, isAuthRoute } from "./middleware";

// Next compiles each matcher source to an anchored regular expression over the
// pathname. This mirrors that closely enough to pin down which paths the gate
// sees; the audit probe (2026-12-15) is the live check.
const gated = (path: string) =>
  defaultConfig.matcher.some((m) => new RegExp(`^${m}$`).test(path));

describe("defaultConfig matcher", () => {
  it.each([
    "/",
    "/jobs/5",
    "/api/jobs",
    "/api/jobs/5.png", // the bypass: image extension on an API path
    "/api/locations/x.svg",
    "/api/zz/x.ico",
    "/reports/9.jpg",
    "/logo.png", // public files need a session too
    "/api/authorize", // the prefix bypass: api/auth without a slash
    "/api/auth-admin/users",
    "/_next/data/build/page.json", // only static/ and image are exempt
    "/favicon.ico.json",
  ])("gates %s", (path) => {
    expect(gated(path)).toBe(true);
  });

  it.each([
    "/api/auth/callback",
    "/api/auth/signout",
    "/_next/static/chunks/main.js",
    "/_next/image",
    "/favicon.ico",
  ])("leaves %s to Next", (path) => {
    expect(gated(path)).toBe(false);
  });
});

describe("isAuthRoute", () => {
  it.each(["/api/auth", "/api/auth/callback", "/api/auth/signout"])(
    "lets %s run without a session",
    (path) => {
      expect(isAuthRoute(path)).toBe(true);
    }
  );

  it.each([
    "/api/authorize",
    "/api/auth-admin/users",
    "/api/authx",
    "/api/jobs",
    "/",
  ])("requires a session for %s", (path) => {
    expect(isAuthRoute(path)).toBe(false);
  });
});
