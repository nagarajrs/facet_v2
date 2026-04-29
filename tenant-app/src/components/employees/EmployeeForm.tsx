"use client";

/**
 * src/components/employees/EmployeeForm.tsx
 *
 * Modal form for creating or editing an employee.
 *
 * Fields:
 *   Name, Work Email, Password (required on create / optional on edit),
 *   Role (dropdown from platform roles), Admin Access (checkbox — admin only).
 *
 * Password field behaviour:
 *   - On create: required, min 8 characters.
 *   - On edit:   optional — leave blank to keep the current password.
 */

import { useState, useEffect, FormEvent } from "react";
import { X, Loader2, Eye, EyeOff } from "lucide-react";
import { rolesApi } from "@/lib/api";
import type { Employee, EmployeeFormData, RoleOption } from "@/types";

interface EmployeeFormProps {
  /** When provided, the form is in edit mode and pre-fills with this data. */
  employee?: Employee;
  /** True when the calling user is an admin — enables the Admin Access toggle. */
  callerIsAdmin: boolean;
  onSubmit: (data: EmployeeFormData) => Promise<void>;
  onClose: () => void;
}

const EMPTY: EmployeeFormData = {
  name: "",
  email: "",
  password: "",
  roleId: "",
  isAdmin: false,
};

function employeeToForm(e: Employee): EmployeeFormData {
  return {
    name: e.name,
    email: e.email,
    password: "",
    roleId: e.roleId ?? "",
    isAdmin: e.isAdmin,
  };
}

export default function EmployeeForm({
  employee,
  callerIsAdmin,
  onSubmit,
  onClose,
}: EmployeeFormProps) {
  const isEdit = !!employee;
  const [form, setForm] = useState<EmployeeFormData>(
    employee ? employeeToForm(employee) : EMPTY
  );
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load platform roles for the dropdown
  useEffect(() => {
    rolesApi.list().then((res) => {
      if (res.success) setRoles(res.data);
    });
  }, []);

  function set<K extends keyof EmployeeFormData>(
    field: K,
    value: EmployeeFormData[K]
  ) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (!form.name.trim()) {
      setError("Employee name is required.");
      return;
    }
    if (!form.email.trim()) {
      setError("Work email is required.");
      return;
    }
    if (!isEdit && form.password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (isEdit && form.password && form.password.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(form);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "An error occurred.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-lg mx-4 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 shrink-0">
          <h2 className="text-base font-semibold text-gray-900">
            {isEdit ? "Edit Employee" : "Add Employee"}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-4"
        >
          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* Name */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Full Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent"
              placeholder="e.g. Priya Sharma"
            />
          </div>

          {/* Email */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Work Email <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent"
              placeholder="e.g. priya@argofacade.com"
            />
          </div>

          {/* Password */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Password{" "}
              {!isEdit && <span className="text-red-500">*</span>}
              {isEdit && (
                <span className="text-gray-400 font-normal">
                  {" "}— leave blank to keep current
                </span>
              )}
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={form.password}
                onChange={(e) => set("password", e.target.value)}
                required={!isEdit}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 pr-10 text-sm focus:outline-none focus:ring-2 focus:border-transparent"
                placeholder={
                  isEdit ? "Leave blank to keep current password" : "Min. 8 characters"
                }
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {/* Role */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Role
            </label>
            <select
              value={form.roleId}
              onChange={(e) => set("roleId", e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent bg-white"
            >
              <option value="">— No role assigned —</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          {/* Admin Access — only shown to admin users */}
          {callerIsAdmin && (
            <div className="flex items-center justify-between rounded-lg border border-gray-200 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-gray-900">Admin Access</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  Grants full management access to the tenant portal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => set("isAdmin", !form.isAdmin)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
                  form.isAdmin ? "bg-purple-600" : "bg-gray-200"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out mt-0.5 ${
                    form.isAdmin ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </button>
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-200 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            onClick={handleSubmit}
            disabled={submitting}
            className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition disabled:opacity-60"
            style={{ backgroundColor: "var(--color-primary)" }}
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {isEdit ? "Save Changes" : "Add Employee"}
          </button>
        </div>
      </div>
    </div>
  );
}
