/**
 * src/middleware.ts
 *
 * Next.js Edge Middleware — runs on every request before rendering.
 *
 * Rules:
 *   - /login with a valid token  → redirect to /dashboard
 *   - /dashboard/* without token → redirect to /login
 *   - All other routes           → pass through
 */

import { NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get("tenant_token")?.value;

  const isProtected = pathname.startsWith("/dashboard");
  const isAuth = pathname.startsWith("/login");

  if (isProtected && !token) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  if (isAuth && token) {
    const dashboardUrl = new URL("/dashboard", request.url);
    return NextResponse.redirect(dashboardUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/login"],
};
