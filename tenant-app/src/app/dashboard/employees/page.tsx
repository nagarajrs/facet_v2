"use client";

/**
 * src/app/dashboard/employees/page.tsx
 *
 * Employee Masters — Phase 2.
 *
 * Features:
 *   - Table of all tenant employees (active + inactive)
 *   - Search by name or email (debounced)
 *   - Add employee (admin or HR Manager only)
 *   - Edit employee (admin or HR Manager only)
 *   - Activate / Deactivate employee (admin or HR Manager only)
 *   - Self-protection: the logged-in user cannot deactivate themselves
 */

import { useState, useEffect, useCallback, useMemo } from "react";
import { Search, Plus, Loader2, UserX, UserCheck } from "lucide-react";
import { employeesApi } from "@/lib/api";
import { getStoredUser } from "@/lib/auth";
import { canManageEmployees } from "@/types";
import EmployeeTable from "@/components/employees/EmployeeTable";
import EmployeeForm from "@/components/employees/EmployeeForm";
import type { Employee, EmployeeFormData } from "@/types";

export default function EmployeesPage() {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Employee | null>(null);

  // Status toggle confirm state
  const [toggleTarget, setToggleTarget] = useState<Employee | null>(null);
  const [toggling, setToggling] = useState(false);

  // Current user — used for RBAC and self-protection
  const currentUser = useMemo(() => getStoredUser(), []);
  const canManage = canManageEmployees(currentUser);
  const currentUserId = currentUser?.id ?? "";

  // Debounce search input (300ms) — filtering is client-side since all employees load at once
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await employeesApi.list();
      if (res.success) {
        setEmployees(res.data);
      } else {
        setError(res.error.message);
      }
    } catch {
      setError("Failed to load employees.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  // Client-side search filter
  const filtered = debouncedSearch
    ? employees.filter((e) => {
        const q = debouncedSearch.toLowerCase();
        return (
          e.name.toLowerCase().includes(q) || e.email.toLowerCase().includes(q)
        );
      })
    : employees;

  // ── Handlers ─────────────────────────────────────────────────────────────

  function openCreate() {
    setEditTarget(null);
    setFormOpen(true);
  }

  function openEdit(employee: Employee) {
    setEditTarget(employee);
    setFormOpen(true);
  }

  async function handleFormSubmit(data: EmployeeFormData) {
    if (editTarget) {
      const res = await employeesApi.update(editTarget.id, data);
      if (!res.success) throw new Error(res.error.message);
    } else {
      const res = await employeesApi.create(data);
      if (!res.success) throw new Error(res.error.message);
    }
    setFormOpen(false);
    setEditTarget(null);
    loadEmployees();
  }

  async function handleToggleStatus() {
    if (!toggleTarget) return;
    setToggling(true);
    try {
      const res = await employeesApi.toggleStatus(
        toggleTarget.id,
        !toggleTarget.isActive
      );
      if (!res.success) throw new Error(res.error.message);
      setToggleTarget(null);
      loadEmployees();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to update employee status."
      );
    } finally {
      setToggling(false);
    }
  }

  return (
    <>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search employees…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:border-transparent"
          />
        </div>

        {/* Count */}
        {!loading && (
          <span className="text-sm text-gray-500">
            {filtered.length} employee{filtered.length !== 1 ? "s" : ""}
          </span>
        )}

        {/* Add Employee — admin or HR Manager only */}
        {canManage && (
          <button
            onClick={openCreate}
            className="ml-auto flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition"
            style={{ backgroundColor: "var(--color-primary)" }}
          >
            <Plus className="w-4 h-4" />
            Add Employee
          </button>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      )}

      {/* Table */}
      {!loading && (
        <EmployeeTable
          employees={filtered}
          canManage={canManage}
          currentUserId={currentUserId}
          onEdit={openEdit}
          onToggleStatus={(emp) => setToggleTarget(emp)}
          offset={0}
        />
      )}

      {/* Create / Edit modal */}
      {formOpen && canManage && (
        <EmployeeForm
          employee={editTarget ?? undefined}
          callerIsAdmin={currentUser?.isAdmin ?? false}
          onSubmit={handleFormSubmit}
          onClose={() => {
            setFormOpen(false);
            setEditTarget(null);
          }}
        />
      )}

      {/* Status toggle confirmation modal */}
      {toggleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setToggleTarget(null)}
          />
          <div className="relative bg-white rounded-2xl shadow-xl px-8 py-6 w-full max-w-sm mx-4">
            <div className="mb-1 flex items-center gap-3">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center ${
                  toggleTarget.isActive
                    ? "bg-red-100"
                    : "bg-green-100"
                }`}
              >
                {toggleTarget.isActive ? (
                  <UserX className="w-4 h-4 text-red-600" />
                ) : (
                  <UserCheck className="w-4 h-4 text-green-600" />
                )}
              </div>
              <h2 className="text-base font-semibold text-gray-900">
                {toggleTarget.isActive ? "Deactivate Employee" : "Activate Employee"}
              </h2>
            </div>
            <p className="text-sm text-gray-500 mb-5 ml-12">
              {toggleTarget.isActive ? (
                <>
                  Deactivating{" "}
                  <span className="font-medium text-gray-700">
                    {toggleTarget.name}
                  </span>{" "}
                  will prevent them from logging into the portal.
                </>
              ) : (
                <>
                  Reactivating{" "}
                  <span className="font-medium text-gray-700">
                    {toggleTarget.name}
                  </span>{" "}
                  will restore their access to the portal.
                </>
              )}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setToggleTarget(null)}
                className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleToggleStatus}
                disabled={toggling}
                className={`flex-1 flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition disabled:opacity-60 ${
                  toggleTarget.isActive
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-green-600 hover:bg-green-700"
                }`}
              >
                {toggling && <Loader2 className="w-4 h-4 animate-spin" />}
                {toggleTarget.isActive ? "Deactivate" : "Activate"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
