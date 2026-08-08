/**
 * src/app/layout.tsx
 *
 * Root layout component — wraps the entire Next.js application.
 * Sets document-level metadata (title, charset, viewport) and imports
 * global CSS (Tailwind base styles).
 */

import type { Metadata } from "next";
import "./globals.css";

/**
 * Document-level metadata applied to every page.
 * Individual pages can override title and description via their own `metadata` export.
 */
export const metadata: Metadata = {
  title: {
    default: "Archline Admin — Xovo Systems",
    template: "%s | Archline Admin",
  },
  description: "Archline admin console — manage tenants and pricing",
};

/**
 * RootLayout wraps every page with the HTML skeleton.
 *
 * @param children - The active page or nested layout rendered inside this shell.
 */
export default function RootLayout({
  children,
}: {
  /** The currently active page component or nested layout. */
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-surface-50 text-gray-900 antialiased">
        {children}
      </body>
    </html>
  );
}
