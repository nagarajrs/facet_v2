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

import type { Metadata } from "next";
import "./globals.css";
import { TenantProvider } from "@/context/TenantContext";

export const metadata: Metadata = {
  title: "Archline",
  description: "Project management portal.",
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
