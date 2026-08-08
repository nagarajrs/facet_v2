"use client";

/**
 * src/components/layout/Header.tsx
 *
 * Top bar for the dashboard layout.
 * Shows the current page title on the left and the logged-in user's name
 * on the right. Below the `lg` breakpoint, also renders a hamburger button
 * that opens the sidebar drawer (see Sidebar.tsx).
 */

import { Menu } from "lucide-react";
import { getStoredUser } from "@/lib/auth";

interface HeaderProps {
  title: string;
  /** Opens the mobile sidebar drawer. Omit to hide the hamburger button. */
  onMenuClick?: () => void;
}

export default function Header({ title, onMenuClick }: HeaderProps) {
  const user = getStoredUser();

  return (
    <header className="h-14 bg-white border-b border-gray-200 flex items-center justify-between px-4 sm:px-6 shrink-0">
      <div className="flex items-center gap-3">
        {onMenuClick && (
          <button
            onClick={onMenuClick}
            className="lg:hidden text-gray-500 hover:text-gray-700 -ml-1 p-1"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <h1 className="text-base font-semibold text-gray-800">{title}</h1>
      </div>

      {user && (
        <div className="flex items-center gap-2">
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-semibold"
            style={{ backgroundColor: "var(--color-primary)" }}
          >
            {user.name.charAt(0).toUpperCase()}
          </div>
          <span className="text-sm text-gray-700 font-medium">
            {user.name}
          </span>
        </div>
      )}
    </header>
  );
}
