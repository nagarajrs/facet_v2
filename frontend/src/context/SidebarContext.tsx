"use client";

/**
 * src/context/SidebarContext.tsx
 *
 * Shares mobile sidebar-drawer open/closed state between Sidebar.tsx (renders
 * the drawer) and Header.tsx (renders the hamburger toggle). A context is
 * needed because Header is mounted independently on every dashboard page
 * rather than inside the shared dashboard layout — see dashboard/layout.tsx.
 */

import { createContext, useContext, useState } from "react";

interface SidebarContextValue {
  isOpen: boolean;
  toggle: () => void;
  close: () => void;
}

const SidebarContext = createContext<SidebarContextValue | null>(null);

export function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <SidebarContext.Provider
      value={{
        isOpen,
        toggle: () => setIsOpen((v) => !v),
        close: () => setIsOpen(false),
      }}
    >
      {children}
    </SidebarContext.Provider>
  );
}

export function useSidebar(): SidebarContextValue {
  const ctx = useContext(SidebarContext);
  if (!ctx) throw new Error("useSidebar must be used inside SidebarProvider");
  return ctx;
}
