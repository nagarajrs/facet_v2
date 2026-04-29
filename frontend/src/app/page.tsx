/**
 * src/app/page.tsx
 *
 * Root page (GET /).
 * Immediately redirects to /dashboard.
 * The middleware will further redirect to /login if the user is not authenticated.
 */

import { redirect } from "next/navigation";

/**
 * Root page component.
 * Performs a server-side redirect so the browser never renders a blank root page.
 */
export default function RootPage() {
  redirect("/dashboard");
}
