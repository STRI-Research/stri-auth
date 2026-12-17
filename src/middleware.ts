import { NextResponse, type NextRequest } from "next/server";
import { verifyToken, config } from "./core";

function redirectToSuite(request: NextRequest): NextResponse {
  const loginUrl = new URL("/api/auth/app-login", config.suiteUrl());
  loginUrl.searchParams.set("app", config.appName());
  loginUrl.searchParams.set("returnUrl", request.url);
  return NextResponse.redirect(loginUrl.toString());
}

/**
 * Data routes must fail with a status code, never a redirect. fetch() follows
 * redirects transparently, so redirecting an expired XHR to Suite either costs a
 * multi-hop round trip per call or returns the sign-in HTML, which the caller
 * then parses as JSON — hanging the UI on a loading state forever.
 */
function unauthorized(): NextResponse {
  const response = NextResponse.json(
    { error: "Unauthorized", reason: "stri-session missing or expired" },
    { status: 401 }
  );
  response.cookies.delete(config.cookieName);
  return response;
}

function isDataRequest(request: NextRequest): boolean {
  return (
    request.nextUrl.pathname.startsWith("/api/") ||
    request.headers.get("accept")?.includes("application/json") === true
  );
}

/**
 * The sign-in callback and sign-out routes live under `/api/auth/` and must run
 * without a session. Match the slash-terminated prefix only:
 * `startsWith("/api/auth")` also let `/api/authorize` or `/api/auth-admin`
 * through without a session (audit 2026-12-16).
 */
export function isAuthRoute(pathname: string): boolean {
  return pathname === "/api/auth" || pathname.startsWith("/api/auth/");
}

/**
 * STRI Suite auth gate. Re-export from the app's `src/middleware.ts`:
 *
 *   export { middleware } from "@stri/auth/middleware";
 *   export { defaultConfig as config } from "@stri/auth/middleware";
 *
 * Apps with routes that must stay public (mobile, cron, webhooks) define their
 * own `config` with the extra matcher exclusions instead of re-exporting
 * `defaultConfig`.
 */
export async function middleware(request: NextRequest) {
  if (isAuthRoute(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  const reject = () =>
    isDataRequest(request) ? unauthorized() : redirectToSuite(request);

  const session = request.cookies.get(config.cookieName);
  if (!session?.value) return reject();

  const payload = await verifyToken(session.value);
  if (!payload) {
    const response = reject();
    response.cookies.delete(config.cookieName);
    return response;
  }

  return NextResponse.next();
}

/**
 * Every request goes through the gate except Next's own build assets, the image
 * optimiser and the two auth routes.
 *
 * Do not exclude by file extension. Until v2.1.1 this matcher skipped any path
 * ending .png/.svg/.jpg/.jpeg/.gif/.webp/.ico, so `/api/anything/x.png` reached
 * route handlers with no session check (live on 20 production hosts, audit
 * 2026-12-15). It also excluded `api/auth` without a trailing slash, so
 * `/api/authorize` or `/api/auth-anything` skipped the gate too.
 *
 * Public files in `public/` now need a session like everything else; an app that
 * must serve something anonymously (a manifest, a phone-capture page) lists that
 * exact path in its own matcher, never a pattern.
 */
export const defaultConfig = {
  matcher: ["/((?!api/auth/|_next/static/|_next/image|favicon\\.ico$).*)"],
};
