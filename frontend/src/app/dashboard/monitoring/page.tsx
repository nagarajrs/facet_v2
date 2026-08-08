/**
 * src/app/dashboard/monitoring/page.tsx
 *
 * API health monitoring page for the Archline admin console.
 * Polls GET /api/health every 30 seconds and displays:
 *   - Overall system status banner
 *   - Database latency indicator
 *   - Per-category API cards with endpoint registry
 */

"use client";

import { useEffect, useState, useCallback } from "react";
import Header from "@/components/layout/Header";
import api from "@/lib/api";

// ── Types ─────────────────────────────────────────────────────────────────────

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type AuthLevel = "public" | "admin" | "tenant" | "tenant-admin" | "tenant-pm" | "tenant-hr";
type HealthStatus = "up" | "degraded" | "down";

interface EndpointDef {
  method: HttpMethod;
  path: string;
  auth: AuthLevel;
  description: string;
}

interface CategoryHealth {
  id: string;
  name: string;
  description: string;
  status: HealthStatus;
  latencyMs: number;
  endpoints: EndpointDef[];
}

interface HealthReport {
  overall: HealthStatus;
  checkedAt: string;
  database: { status: HealthStatus; latencyMs: number };
  categories: CategoryHealth[];
}

// ── Style maps ────────────────────────────────────────────────────────────────

const STATUS_DOT: Record<HealthStatus, string> = {
  up:       "bg-green-500",
  degraded: "bg-amber-400",
  down:     "bg-red-500",
};

const STATUS_BADGE: Record<HealthStatus, string> = {
  up:       "bg-green-100 text-green-700",
  degraded: "bg-amber-100 text-amber-700",
  down:     "bg-red-100 text-red-700",
};

const STATUS_LABEL: Record<HealthStatus, string> = {
  up:       "UP",
  degraded: "DEGRADED",
  down:     "DOWN",
};

const BANNER_STYLE: Record<HealthStatus, string> = {
  up:       "bg-green-50 border-green-200 text-green-800",
  degraded: "bg-amber-50 border-amber-200 text-amber-800",
  down:     "bg-red-50 border-red-200 text-red-800",
};

const BANNER_TITLE: Record<HealthStatus, string> = {
  up:       "All Systems Operational",
  degraded: "Partial Service Degradation",
  down:     "Major Outage Detected",
};

const METHOD_STYLE: Record<HttpMethod, string> = {
  GET:    "bg-blue-100 text-blue-700",
  POST:   "bg-green-100 text-green-700",
  PUT:    "bg-amber-100 text-amber-700",
  PATCH:  "bg-purple-100 text-purple-700",
  DELETE: "bg-red-100 text-red-700",
};

const AUTH_STYLE: Record<AuthLevel, string> = {
  "public":       "bg-gray-100 text-gray-500",
  "admin":        "bg-slate-100 text-slate-600",
  "tenant":       "bg-blue-50 text-blue-600",
  "tenant-admin": "bg-indigo-50 text-indigo-600",
  "tenant-pm":    "bg-violet-50 text-violet-600",
  "tenant-hr":    "bg-teal-50 text-teal-600",
};

const AUTH_LABEL: Record<AuthLevel, string> = {
  "public":       "Public",
  "admin":        "Admin JWT",
  "tenant":       "Tenant JWT",
  "tenant-admin": "Tenant Admin",
  "tenant-pm":    "PM / Admin",
  "tenant-hr":    "HR / Admin",
};

// ── Sub-components ────────────────────────────────────────────────────────────

function StatusDot({ status, pulse = false }: { status: HealthStatus; pulse?: boolean }) {
  return (
    <span className="relative flex items-center justify-center w-2.5 h-2.5">
      {pulse && status === "up" && (
        <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${STATUS_DOT[status]} opacity-50`} />
      )}
      <span className={`relative inline-flex rounded-full w-2.5 h-2.5 ${STATUS_DOT[status]}`} />
    </span>
  );
}

function CategoryCard({ cat }: { cat: CategoryHealth }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      {/* Card header */}
      <div className="px-5 py-4 border-b border-gray-100 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <StatusDot status={cat.status} />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-gray-900 truncate">{cat.name}</h3>
            <p className="text-xs text-gray-400 mt-0.5 leading-snug">{cat.description}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-mono text-gray-400">{cat.latencyMs}ms</span>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide ${STATUS_BADGE[cat.status]}`}>
            {STATUS_LABEL[cat.status]}
          </span>
        </div>
      </div>

      {/* Endpoint list */}
      <div className="divide-y divide-gray-50">
        {cat.endpoints.map((ep) => (
          <div key={`${ep.method}-${ep.path}`} className="px-5 py-2.5 flex items-center gap-2 flex-wrap">
            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded font-mono ${METHOD_STYLE[ep.method]}`}>
              {ep.method}
            </span>
            <span className="text-xs font-mono text-gray-700 truncate flex-1 min-w-0">
              {ep.path}
            </span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full shrink-0 ${AUTH_STYLE[ep.auth]}`}>
              {AUTH_LABEL[ep.auth]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

const REFRESH_INTERVAL_MS = 30_000;

export default function MonitoringPage() {
  const [report, setReport] = useState<HealthReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [countdown, setCountdown] = useState(REFRESH_INTERVAL_MS / 1000);

  const fetchHealth = useCallback(async () => {
    try {
      const res = await api.get<{ success: boolean; data: HealthReport }>("/health");
      setReport(res.data.data);
      setError(null);
      setLastChecked(new Date());
      setCountdown(REFRESH_INTERVAL_MS / 1000);
    } catch {
      setError("Unable to reach the health endpoint. The backend may be down.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load + auto-refresh every 30 s
  useEffect(() => {
    fetchHealth();
    const interval = setInterval(fetchHealth, REFRESH_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [fetchHealth]);

  // Countdown timer — ticks down 1s at a time between refreshes
  useEffect(() => {
    const tick = setInterval(() => {
      setCountdown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(tick);
  }, []);

  return (
    <>
      <Header title="Monitoring" />

      <div className="p-6 space-y-5">

        {/* Toolbar */}
        <div className="flex items-center justify-between flex-wrap gap-y-2">
          <div className="text-sm text-gray-500">
            {lastChecked
              ? `Last checked: ${lastChecked.toLocaleTimeString("en-IN")}`
              : "Checking…"}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-400">
              Next refresh in {countdown}s
            </span>
            <button
              onClick={() => { setLoading(true); fetchHealth(); }}
              disabled={loading}
              className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 text-gray-700
                         hover:bg-gray-50 transition disabled:opacity-50"
            >
              {loading ? "Checking…" : "Refresh now"}
            </button>
          </div>
        </div>

        {/* Error state */}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-5 py-4 text-sm">
            {error}
          </div>
        )}

        {/* Loading skeleton */}
        {loading && !report && (
          <div className="flex items-center gap-3 text-sm text-gray-400 py-8">
            <span className="inline-block w-4 h-4 border-2 border-gray-300 border-t-gray-600 rounded-full animate-spin" />
            Running health checks…
          </div>
        )}

        {report && (
          <>
            {/* Overall status banner */}
            <div className={`rounded-xl border px-5 py-4 flex items-center justify-between gap-4 ${BANNER_STYLE[report.overall]}`}>
              <div className="flex items-center gap-3">
                <StatusDot status={report.overall} pulse />
                <div>
                  <p className="font-semibold text-sm">{BANNER_TITLE[report.overall]}</p>
                  <p className="text-xs opacity-70 mt-0.5">
                    {report.categories.filter((c) => c.status === "up").length} of{" "}
                    {report.categories.length} API categories operational
                  </p>
                </div>
              </div>

              {/* DB latency pill */}
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs opacity-70">Database</span>
                <span
                  className={`text-[10px] font-bold px-2 py-1 rounded-full uppercase tracking-wide ${STATUS_BADGE[report.database.status]}`}
                >
                  {report.database.latencyMs}ms
                </span>
              </div>
            </div>

            {/* Category grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {report.categories.map((cat) => (
                <CategoryCard key={cat.id} cat={cat} />
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
