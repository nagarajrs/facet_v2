/**
 * src/lib/utils.ts
 *
 * General-purpose utility functions shared across frontend components.
 */

/**
 * Formats a price value into a localised currency string.
 *
 * @param price    - The numeric or string price (Prisma returns Decimals as strings).
 * @param currency - ISO 4217 currency code (default "USD").
 * @returns        A formatted string like "$149.00" or "€99.00".
 *
 * @example
 *   formatPrice("149.00", "USD")  // → "$149.00"
 *   formatPrice(49, "EUR")        // → "€49.00"
 */
export function formatPrice(price: string | number, currency = "USD"): string {
  const numeric = typeof price === "string" ? parseFloat(price) : price;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(numeric);
}

/**
 * Formats an ISO 8601 date string into a human-readable date.
 *
 * @param isoString - ISO 8601 date string (e.g. "2024-01-15T10:30:00.000Z").
 * @returns         A localised date string like "Jan 15, 2024".
 */
export function formatDate(isoString: string): string {
  return new Date(isoString).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/**
 * Returns a Tailwind CSS colour class based on a tenant's lifecycle status.
 *
 * @param status - The TenantStatus value from the API.
 * @returns      A Tailwind class string for use in badge components.
 */
export function getTenantStatusColor(status: string): string {
  const colors: Record<string, string> = {
    ACTIVE: "bg-green-100 text-green-800",
    TRIAL: "bg-blue-100 text-blue-800",
    SUSPENDED: "bg-red-100 text-red-800",
    INACTIVE: "bg-gray-100 text-gray-600", // deprecated, kept for legacy/in-flight rows
    PENDING_DELETION: "bg-amber-100 text-amber-800",
    DELETED: "bg-gray-200 text-gray-500",
  };
  return colors[status] ?? "bg-gray-100 text-gray-600";
}

/**
 * Truncates a string to a given maximum length, appending "..." if cut.
 *
 * @param str    - The string to truncate.
 * @param maxLen - Maximum number of characters before truncation.
 * @returns      The original string (if short enough) or a truncated version.
 */
export function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen - 3)}...`;
}
