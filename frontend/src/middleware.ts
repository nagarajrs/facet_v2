/**
 * src/middleware.ts
 *
 * Next.js Edge Middleware for route protection.
 *
 * Runs before every matched request:
 *  - Unauthenticated users accessing /dashboard/* are redirected to /login.
 *  - Authenticated users accessing /login are redirected to /dashboard.
 *
 * The middleware only checks for the presence of the token cookie — it does
 * NOT verify the JWT signature (that happens server-side in the backend).
 * A valid-looking cookie with an actually-expired JWT will be caught by the
 * API's 401 response, which triggers clearSession() + redirect in api.ts.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/** Name of the cookie set by src/lib/auth.ts after a successful login. */
const TOKEN_COOKIE = "archline_admin_token";

/**
 * Next.js middleware function.
 *
 * @param request - The incoming Next.js request object (edge-compatible).
 * @returns       A redirect Response, or NextResponse.next() to continue.
 */
export function middleware(request: NextRequest): NextResponse {
  /** Whether the auth cookie is present in this request. */
  const hasToken = request.cookies.has(TOKEN_COOKIE);

  /** The path of the incoming request (e.g. "/dashboard/tenants"). */
  const { pathname } = request.nextUrl;

  // Redirect unauthenticated users away from protected areas
  if (!hasToken && pathname.startsWith("/dashboard")) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  // Redirect authenticated users away from the login page
  if (hasToken && pathname === "/login") {
    const dashboardUrl = new URL("/dashboard", request.url);
    return NextResponse.redirect(dashboardUrl);
  }

  return NextResponse.next();
}

/**
 * Matcher config — controls which paths this middleware intercepts.
 * Excludes Next.js internals (_next/*), static files, and the favicon
 * to avoid unnecessary middleware overhead on asset requests.
 */
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|public/).*)"],
};
