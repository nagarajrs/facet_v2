/**
 * src/app/layout.tsx
 *
 * Root layout — Server Component.
 *
 * Branding (logo, primary colour) is now resolved client-side by TenantProvider,
 * which reads the stored auth cookie on mount and applies --color-primary to
 * the document root. No server-side tenant fetch needed — the single tenant-app
 * deployment serves all tenants identified by email domain at login time.
 */

import type { Metadata, Viewport } from "next";
import "./globals.css";
import { TenantProvider } from "@/context/TenantContext";

export const metadata: Metadata = {
  title: "Archline",
  description: "Project management portal.",
};

/** Ensures mobile browsers render at the true device width instead of a scaled-down desktop layout. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-gray-50 text-gray-900 antialiased">
        <TenantProvider>{children}</TenantProvider>
      </body>
    </html>
  );
}
