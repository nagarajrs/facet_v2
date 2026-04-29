# SSO Migration Guide — Admin Console

**Document type:** Technical decision / Migration runbook  
**Applies to:** Facet v2 Admin Console  
**Current auth:** Local email + password (JWT)  
**Target auth:** SSO via Xovo Systems corporate identity provider (IdP)

---

## Overview

The admin console currently authenticates Xovo Systems staff using a local email/password stored in PostgreSQL and signed with a JWT. This document describes the exact steps required to migrate to SSO when the Xovo Systems identity provider is ready.

The architecture is designed so that **this migration touches only 3 files** without breaking the rest of the application.

---

## Recommended SSO Protocol: OAuth 2.0 / OIDC with PKCE

For a Next.js frontend + Node.js backend architecture, the recommended approach is:

| Layer     | Approach                                                                 |
|-----------|--------------------------------------------------------------------------|
| Protocol  | OAuth 2.0 Authorization Code Flow with PKCE                             |
| Standard  | OpenID Connect (OIDC) — built on top of OAuth 2.0                       |
| Library   | [`next-auth`](https://next-auth.js.org/) (frontend) + OIDC token verify (backend) |
| IdP       | Xovo Systems Microsoft Entra ID (Azure AD) — most common for corporate SSO |

---

## Migration Steps

### Step 1 — Configure the Identity Provider

Work with the Xovo Systems IT/DevOps team to:

1. Register a new **OAuth 2.0 application** in Xovo Systems' identity provider (e.g. Microsoft Entra ID / Azure AD).
2. Set the **Redirect URI** (callback URL) to:
   - Development: `http://localhost:3000/api/auth/callback/azure-ad`
   - Production: `https://admin.facet.xovosystems.com/api/auth/callback/azure-ad`
3. Restrict sign-in to the **`@xovosystems.com` domain** (tenant restriction in Azure AD).
4. Collect the following values:
   - `AZURE_AD_CLIENT_ID`
   - `AZURE_AD_CLIENT_SECRET`
   - `AZURE_AD_TENANT_ID`

---

### Step 2 — Install `next-auth` in the frontend

```bash
cd frontend
npm install next-auth
```

---

### Step 3 — Replace the login page

**File to modify:** `frontend/src/app/login/page.tsx`

Replace the current email/password form with a single "Sign in with Xovo Systems" button that triggers `next-auth`'s `signIn('azure-ad')` flow.

```tsx
// frontend/src/app/login/page.tsx  (SSO version)
"use client";
import { signIn } from "next-auth/react";

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-surface-900 flex items-center justify-center">
      <div className="bg-white rounded-2xl p-8 w-full max-w-md text-center">
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Facet Admin</h1>
        <p className="text-gray-500 mb-6 text-sm">Sign in with your Xovo Systems account</p>
        <button
          onClick={() => signIn("azure-ad", { callbackUrl: "/dashboard" })}
          className="w-full bg-brand-500 text-white font-semibold py-2.5 rounded-lg hover:bg-brand-600"
        >
          Sign in with Xovo Systems
        </button>
      </div>
    </div>
  );
}
```

---

### Step 4 — Add NextAuth API route

**New file:** `frontend/src/app/api/auth/[...nextauth]/route.ts`

```ts
// frontend/src/app/api/auth/[...nextauth]/route.ts
import NextAuth from "next-auth";
import AzureADProvider from "next-auth/providers/azure-ad";

const handler = NextAuth({
  providers: [
    AzureADProvider({
      clientId: process.env.AZURE_AD_CLIENT_ID!,
      clientSecret: process.env.AZURE_AD_CLIENT_SECRET!,
      tenantId: process.env.AZURE_AD_TENANT_ID!,
    }),
  ],
  callbacks: {
    async jwt({ token, account }) {
      // Forward the OIDC access token so the backend can verify it
      if (account) token.accessToken = account.access_token;
      return token;
    },
    async session({ session, token }) {
      session.accessToken = token.accessToken as string;
      return session;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
});

export { handler as GET, handler as POST };
```

---

### Step 5 — Update the backend auth middleware

**File to modify:** `backend/src/middleware/auth.ts`

Replace the current `jwt.verify(token, env.JWT_SECRET)` with OIDC token validation against the Xovo Systems JWKS endpoint.

Install the JWKS client:

```bash
cd backend
npm install jwks-rsa
```

Update `requireAuth`:

```ts
// backend/src/middleware/auth.ts  (SSO version)
import jwksClient from "jwks-rsa";
import jwt from "jsonwebtoken";

const JWKS_URI = `https://login.microsoftonline.com/${process.env.AZURE_AD_TENANT_ID}/discovery/v2.0/keys`;

const client = jwksClient({ jwksUri: JWKS_URI, cache: true, cacheMaxAge: 600_000 });

function getKey(header: jwt.JwtHeader, callback: jwt.SigningKeyCallback) {
  client.getSigningKey(header.kid!, (err, key) => {
    callback(err, key?.getPublicKey());
  });
}

export function requireAuth(req, res, next) {
  const token = req.headers.authorization?.slice(7);
  if (!token) return next(new AppError(401, "MISSING_TOKEN", "Token required."));

  jwt.verify(token, getKey, { algorithms: ["RS256"] }, (err, decoded) => {
    if (err) return next(new AppError(401, "INVALID_TOKEN", "Invalid or expired token."));

    // Map OIDC claims to the existing JwtPayload shape
    const payload = decoded as Record<string, string>;
    req.admin = {
      adminId: payload.oid,           // Azure Object ID
      email: payload.preferred_username,
      role: "ADMIN",
    };
    next();
  });
}
```

---

### Step 6 — Update environment variables

Add to `backend/.env` and the backend container's environment:

```env
AZURE_AD_TENANT_ID=your-tenant-id
```

Add to `frontend/.env.local` and the frontend container's environment:

```env
NEXTAUTH_SECRET=generate-a-long-random-string
NEXTAUTH_URL=https://admin.facet.xovosystems.com
AZURE_AD_CLIENT_ID=your-client-id
AZURE_AD_CLIENT_SECRET=your-client-secret
AZURE_AD_TENANT_ID=your-tenant-id
```

---

### Step 7 — Update Next.js middleware

**File to modify:** `frontend/src/middleware.ts`

Replace the cookie-based check with `next-auth`'s `getToken` helper:

```ts
import { withAuth } from "next-auth/middleware";

export default withAuth({
  pages: { signIn: "/login" },
});

export const config = {
  matcher: ["/dashboard/:path*"],
};
```

---

### Step 8 — Remove local admin from database

Once SSO is live and verified:

1. Delete the seeded admin record: `DELETE FROM admins WHERE email = 'admin@xovosystems.com';`
2. Remove the `password` column from the `admins` table (or drop the table entirely if only SSO is used).
3. Remove `bcryptjs` from `backend/package.json`.
4. Remove the local login route from `backend/src/routes/auth.ts`.

---

## Security Notes

- **Domain restriction:** Configure the Azure AD app to allow only `@xovosystems.com` accounts. This prevents external users from signing in even if they have an Azure AD account.
- **Token expiry:** OIDC access tokens typically expire in 1 hour. `next-auth` handles silent refresh automatically.
- **Audit trail:** Azure AD provides sign-in logs for all admin sessions — no additional audit logging needed.
- **PKCE:** The Authorization Code + PKCE flow (used by `next-auth`) prevents authorization code interception attacks.

---

## Files Changed Summary

| File | Change |
|------|--------|
| `frontend/src/app/login/page.tsx` | Replace form with SSO button |
| `frontend/src/app/api/auth/[...nextauth]/route.ts` | New — NextAuth handler |
| `frontend/src/middleware.ts` | Use `next-auth/middleware` instead of cookie check |
| `backend/src/middleware/auth.ts` | Verify OIDC token via JWKS instead of local JWT |
| `backend/src/routes/auth.ts` | Remove `/login` and `/logout` routes |
| `backend/src/db/schema.ts` | Remove `password` field from `admins` table definition |
| Various `.env` files | Add Azure AD credentials |

---

*Last updated: 2026-04-28*  
*Author: Xovo Systems Engineering*
