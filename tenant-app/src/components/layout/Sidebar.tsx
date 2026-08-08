"use client";

/**
 * src/components/layout/Sidebar.tsx
 *
 * Left navigation sidebar for the tenant portal.
 * Shows tenant logo, nav links with icons, and a sign-out button at the bottom.
 * Active route is highlighted with the tenant's primary colour accent.
 *
 * Below the `lg` breakpoint this renders as an off-canvas drawer (controlled
 * by `isOpen`/`onClose`, owned by dashboard/layout.tsx) instead of a
 * permanently-visible column — at `lg:` and up it behaves exactly as before.
 */

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FolderKanban,
  FolderOpen,
  ClipboardList,
  Users,
  ShieldCheck,
  CalendarDays,
  LogOut,
} from "lucide-react";
import { useTenant } from "@/context/TenantContext";

interface SidebarProps {
  onSignOut: () => void;
  /** Whether the mobile drawer is open. Ignored at `lg:` and up. */
  isOpen?: boolean;
  /** Called when the drawer should close (nav link clicked, backdrop clicked). */
  onClose?: () => void;
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard, exact: true },
  { href: "/dashboard/projects", label: "Projects", Icon: FolderKanban },
  { href: "/dashboard/documents", label: "Documents", Icon: FolderOpen },
  { href: "/dashboard/tasks", label: "Tasks", Icon: ClipboardList },
  { href: "/dashboard/employees", label: "Employee Masters", Icon: Users },
  { href: "/dashboard/roles", label: "Role Masters", Icon: ShieldCheck },
  { href: "/dashboard/timeline", label: "Timeline", Icon: CalendarDays },
];

export default function Sidebar({ onSignOut, isOpen = false, onClose }: SidebarProps) {
  const pathname = usePathname();
  const { config } = useTenant();

  function isActive(href: string, exact = false) {
    return exact ? pathname === href : pathname.startsWith(href);
  }

  return (
    <aside
      className={`flex flex-col w-60 h-screen bg-slate-900 text-slate-300 shrink-0
        fixed inset-y-0 left-0 z-50 transform transition-transform duration-200 ease-in-out
        ${isOpen ? "translate-x-0" : "-translate-x-full"} lg:static lg:translate-x-0`}
    >
      {/* Logo / Tenant name */}
      <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-800">
        {config.logo ? (
          <Image
            src={config.logo}
            alt={config.name}
            width={32}
            height={32}
            className="rounded object-contain"
          />
        ) : (
          <div
            className="w-8 h-8 rounded flex items-center justify-center text-white text-sm font-bold shrink-0"
            style={{ backgroundColor: "var(--color-primary)" }}
          >
            {config.name.charAt(0).toUpperCase()}
          </div>
        )}
        <span className="font-semibold text-white text-sm truncate">
          {config.name}
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-0.5">
        {NAV_ITEMS.map(({ href, label, Icon, exact }) => {
          const active = isActive(href, exact);
          return (
            <Link
              key={href}
              href={href}
              onClick={onClose}
              className={`relative flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors group ${
                active
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:bg-slate-800 hover:text-white"
              }`}
            >
              {/* Left accent bar for active state */}
              <span
                className={`absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 rounded-r transition-opacity ${
                  active ? "opacity-100" : "opacity-0"
                }`}
                style={{ backgroundColor: "var(--color-primary)" }}
              />
              <Icon
                className={`w-5 h-5 shrink-0 transition-colors ${
                  active
                    ? "text-white"
                    : "text-slate-400 group-hover:text-white"
                }`}
                style={active ? { color: "var(--color-primary)" } : undefined}
              />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Sign out */}
      <div className="px-3 py-4 border-t border-slate-800">
        <button
          onClick={onSignOut}
          className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm font-medium text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <LogOut className="w-5 h-5 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
}
