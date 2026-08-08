/**
 * src/components/layout/Header.tsx
 *
 * Top header bar rendered inside the dashboard layout.
 * Displays the current page title and the authenticated admin's name.
 * Below the `lg` breakpoint, also renders a hamburger button (and the
 * drawer's backdrop) since this component is mounted independently on
 * every page rather than inside the shared dashboard layout — see
 * SidebarContext for how state is shared with Sidebar.tsx.
 */

"use client";

import { useEffect, useState } from "react";
import { getAdminProfile } from "@/lib/auth";
import { useSidebar } from "@/context/SidebarContext";
import { Admin } from "@/types";

/**
 * Props for the Header component.
 */
interface HeaderProps {
  /** Title of the current page, displayed prominently on the left. */
  title: string;
}

/**
 * Header component.
 *
 * Reads the cached admin profile from the cookie to display the admin's
 * name without needing an additional API call on every page.
 *
 * @param title - The page title to display.
 */
export default function Header({ title }: HeaderProps) {
  /**
   * The authenticated admin's profile.
   * Initialised from the cookie cache; null until the component mounts
   * (avoids server/client hydration mismatch).
   */
  const [admin, setAdmin] = useState<Admin | null>(null);

  /** Mobile drawer open/closed state, shared with Sidebar.tsx. */
  const { isOpen, toggle, close } = useSidebar();

  // Read from cookie on mount (client-side only)
  useEffect(() => {
    setAdmin(getAdminProfile());
  }, []);

  /**
   * Returns the admin's initials for the avatar placeholder.
   * Uses up to 2 characters from the name's words.
   *
   * @param name - The admin's display name.
   * @returns    Initials string (e.g. "XA" for "Xovo Admin").
   */
  function getInitials(name: string): string {
    return name
      .split(" ")
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase() ?? "")
      .join("");
  }

  return (
    <>
      {/* Drawer backdrop — only meaningful below `lg`, where Sidebar is off-canvas */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={close}
        />
      )}

      <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-4 sm:px-6 flex-shrink-0">

        {/* Hamburger toggle + page title */}
        <div className="flex items-center gap-3">
          <button
            onClick={toggle}
            className="lg:hidden text-gray-500 hover:text-gray-700 -ml-1 p-1"
            aria-label="Open navigation menu"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
        </div>

      {/* Admin info */}
      {admin && (
        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <p className="text-sm font-medium text-gray-900">{admin.name}</p>
            <p className="text-xs text-gray-500">{admin.email}</p>
          </div>
          {/* Avatar circle with initials */}
          <div
            className="w-9 h-9 rounded-full bg-brand-500 flex items-center justify-center
                        text-white text-sm font-semibold flex-shrink-0"
            aria-label={`Logged in as ${admin.name}`}
          >
            {getInitials(admin.name)}
          </div>
        </div>
      )}

      </header>
    </>
  );
}
