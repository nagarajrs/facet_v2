"use client";

/**
 * src/app/dashboard/layout.tsx
 *
 * Protected layout for all dashboard pages.
 * Renders the sidebar + header shell. Child pages fill the main content area.
 * Sign-out clears auth cookies and redirects to /login.
 */

import { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import SignOutModal from "@/components/layout/SignOutModal";
import { clearAuth } from "@/lib/auth";

const PAGE_TITLES: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/dashboard/projects": "Projects",
  "/dashboard/documents": "Documents",
  "/dashboard/tasks": "Tasks",
  "/dashboard/employees": "Employee Masters",
  "/dashboard/roles": "Role Masters",
  "/dashboard/timeline": "Timeline",
  "/dashboard/projects/": "Documents",
};

function resolveTitle(pathname: string): string {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname];
  if (pathname.includes("/documents/files/")) return "File Detail";
  if (pathname.includes("/documents")) return "Documents";
  if (pathname.includes("/projects/")) return "Project";
  return "Archline";
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [showSignOut, setShowSignOut] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  function handleSignOut() {
    clearAuth();
    router.push("/login");
  }

  const title = resolveTitle(pathname);

  return (
    <div className="flex min-h-screen">
      <Sidebar
        onSignOut={() => setShowSignOut(true)}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex flex-col flex-1 min-w-0">
        <Header title={title} onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 overflow-auto p-6">{children}</main>
      </div>

      {showSignOut && (
        <SignOutModal
          onConfirm={handleSignOut}
          onCancel={() => setShowSignOut(false)}
        />
      )}
    </div>
  );
}
