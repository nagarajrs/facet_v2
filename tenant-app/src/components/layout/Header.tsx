"use client";

/**
 * src/components/layout/Header.tsx
 *
 * Top bar for the dashboard layout.
 * Shows the current page title on the left and the logged-in user's name
 * on the right.
 */

import { getStoredUser } from "@/lib/auth";

interface HeaderProps {
  title: string;
}

export default function Header({ title }: HeaderProps) {
  const user = getStoredUser();

  return (
    <header className="h-14 bg-white border-b border-gray-200 flex items-center justify-between px-6 shrink-0">
      <h1 className="text-base font-semibold text-gray-800">{title}</h1>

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
