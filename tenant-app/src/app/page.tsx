/**
 * src/app/page.tsx
 *
 * Root page (GET /).
 * Immediately redirects to /login.
 * Middleware further redirects to /dashboard if the user already has a valid session.
 */

import { redirect } from "next/navigation";

export default function RootPage() {
  redirect("/login");
}
