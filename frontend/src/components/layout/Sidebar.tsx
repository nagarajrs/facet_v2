/**
 * src/components/layout/Sidebar.tsx
 *
 * Left-side navigation sidebar for the admin console dashboard.
 * Displays the Archline logo, navigation links, and a sign-out button.
 * Active route is highlighted using Next.js `usePathname`.
 *
 * Below the `lg` breakpoint this renders as an off-canvas drawer (state
 * shared via SidebarContext with the per-page Header's hamburger toggle)
 * instead of a permanently-visible column — at `lg:` and up it behaves
 * exactly as before.
 */

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clearSession } from "@/lib/auth";
import api from "@/lib/api";
import { useSidebar } from "@/context/SidebarContext";

/**
 * Shape of a single navigation item in the sidebar.
 */
interface NavItem {
  /** Display label shown in the sidebar. */
  label: string;
  /** Target route path. */
  href: string;
  /** SVG icon path string (Heroicons-style path data). */
  iconPath: string;
}

/**
 * Navigation items displayed in the sidebar.
 * Add new top-level pages here as the product grows.
 */
const NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    iconPath:
      "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6",
  },
  {
    label: "Tenants",
    href: "/dashboard/tenants",
    iconPath:
      "M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4",
  },
  {
    label: "Pricing",
    href: "/dashboard/pricing",
    iconPath:
      "M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  },
  {
    label: "Roles",
    href: "/dashboard/roles",
    iconPath:
      "M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z",
  },
  {
    label: "Templates",
    href: "/dashboard/templates",
    iconPath:
      "M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z",
  },
  {
    label: "Monitoring",
    href: "/dashboard/monitoring",
    iconPath:
      "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
  },
];

/**
 * Sidebar component.
 *
 * Highlights the active navigation item by comparing `href` to the current
 * pathname. Exact match for /dashboard; prefix match for sub-routes.
 */
export default function Sidebar() {
  /** Current pathname from Next.js router — used to highlight active link. */
  const pathname = usePathname();

  /** Next.js router used for post-logout redirect. */
  const router = useRouter();

  /** Mobile drawer open/closed state, shared with Header's hamburger toggle. */
  const { isOpen, close } = useSidebar();

  /**
   * Determines whether a nav item is the currently active route.
   *
   * @param href - The nav item's target route.
   * @returns    True if this route is active.
   */
  function isActive(href: string): boolean {
    if (href === "/dashboard") return pathname === "/dashboard";
    return pathname.startsWith(href);
  }

  /**
   * Handles admin sign-out.
   * Calls the backend logout endpoint (best-effort), then clears local
   * auth state and redirects to the login page.
   */
  async function handleSignOut(): Promise<void> {
    try {
      await api.post("/auth/logout");
    } catch {
      // Ignore errors — we clear local state regardless
    }
    clearSession();
    router.push("/login");
  }

  return (
    <aside
      className={`w-60 bg-surface-900 flex flex-col h-screen
        fixed inset-y-0 left-0 z-50 transform transition-transform duration-200 ease-in-out
        ${isOpen ? "translate-x-0" : "-translate-x-full"} lg:static lg:translate-x-0`}
    >

      {/* Logo / product name */}
      <div className="px-6 py-5 border-b border-surface-800">
        <h1 className="text-white font-bold text-lg tracking-tight">Archline</h1>
        <p className="text-surface-200 text-xs mt-0.5">Admin Console</p>
      </div>

      {/* Navigation links */}
      <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={close}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition
              ${
                isActive(item.href)
                  ? "bg-brand-600 text-white"
                  : "text-surface-200 hover:bg-surface-800 hover:text-white"
              }`}
          >
            {/* Icon */}
            <svg
              className="w-5 h-5 flex-shrink-0"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.8}
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d={item.iconPath} />
            </svg>
            {item.label}
          </Link>
        ))}
      </nav>

      {/* Sign out button */}
      <div className="px-3 py-4 border-t border-surface-800">
        <button
          onClick={handleSignOut}
          className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm
                     font-medium text-surface-200 hover:bg-surface-800 hover:text-white transition"
        >
          {/* Sign-out icon */}
          <svg
            className="w-5 h-5 flex-shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.8}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
            />
          </svg>
          Sign out
        </button>
      </div>

    </aside>
  );
}
