/**
 * src/app/dashboard/layout.tsx
 *
 * Dashboard layout — wraps all /dashboard/* pages with:
 *   - Sidebar navigation
 *   - Header bar with page title
 *   - Watermark (fixed, bottom-right)
 *   - Scrollable main content area
 *
 * Child pages pass their title via a data attribute convention; for simplicity
 * the title is derived from the segment name at this level.
 */

import Sidebar from "@/components/layout/Sidebar";
import Watermark from "@/components/layout/Watermark";
import { SidebarProvider } from "@/context/SidebarContext";

/**
 * DashboardLayout wraps every page under /dashboard/* with the
 * consistent sidebar + header + watermark shell.
 *
 * @param children - The active sub-page component rendered in the main area.
 */
export default function DashboardLayout({
  children,
}: {
  /** The currently active dashboard page. */
  children: React.ReactNode;
}) {
  return (
    <SidebarProvider>
      <div className="flex h-screen overflow-hidden bg-surface-100">

        {/* Left-side navigation */}
        <Sidebar />

        {/* Main content area — scrollable independently of the sidebar */}
        <main className="flex-1 flex flex-col overflow-y-auto min-w-0">
          {children}
        </main>

        {/* Fixed bottom-right Xovo Systems watermark */}
        <Watermark />

      </div>
    </SidebarProvider>
  );
}
