/**
 * src/middleware.ts
 *
 * Next.js Edge Middleware — runs on every request before rendering.
 *
 * Rules:
 *   - /dashboard/* without token         → redirect to /login
 *   - /login, /forgot-password, /reset-password/* with a valid token → redirect to /dashboard (or /change-password)
 *   - /change-password without token     → redirect to /login
 *   - /dashboard/* when mustChangePassword → redirect to /change-password
 *   - /change-password when !mustChangePassword + has token → redirect to /dashboard
 */

import { NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get("tenant_token")?.value;

  // Parse mustChangePassword from the stored user cookie (JSON blob)
  let mustChangePassword = false;
  const userRaw = request.cookies.get("tenant_user")?.value;
  if (userRaw) {
    try {
      const user = JSON.parse(userRaw);
      mustChangePassword = !!user?.mustChangePassword;
    } catch {
      // ignore
    }
  }

  const isProtected = pathname.startsWith("/dashboard");
  const isAuth =
    pathname.startsWith("/login") ||
    pathname.startsWith("/forgot-password") ||
    pathname.startsWith("/reset-password");
  const isChangePassword = pathname.startsWith("/change-password");

  if (isAuth && token) {
    const dest = mustChangePassword ? "/change-password" : "/dashboard";
    return NextResponse.redirect(new URL(dest, request.url));
  }

  if ((isProtected || isChangePassword) && !token) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (isProtected && mustChangePassword) {
    return NextResponse.redirect(new URL("/change-password", request.url));
  }

  if (isChangePassword && token && !mustChangePassword) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/login",
    "/change-password",
    "/forgot-password",
    "/reset-password/:path*",
  ],
};
