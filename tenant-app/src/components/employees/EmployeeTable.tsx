"use client";

/**
 * src/components/employees/EmployeeTable.tsx
 *
 * Table view for the Employee Masters page.
 * Columns: S.NO, EMPLOYEE, ROLE, ADMIN, STATUS, ACTIONS
 *
 * Action visibility:
 *   - Edit and Deactivate/Activate buttons shown only when canManage = true.
 *   - Status toggle is disabled for the currently logged-in user (self-protection).
 */

import { Pencil, UserCheck, UserX } from "lucide-react";
import type { Employee } from "@/types";

interface EmployeeTableProps {
  employees: Employee[];
  /** True when the current user is admin or HR Manager. */
  canManage: boolean;
  /** The current user's own ID — prevents self-deactivation. */
  currentUserId: string;
  onEdit: (employee: Employee) => void;
  onToggleStatus: (employee: Employee) => void;
  offset: number;
}

export default function EmployeeTable({
  employees,
  canManage,
  currentUserId,
  onEdit,
  onToggleStatus,
  offset,
}: EmployeeTableProps) {
  if (employees.length === 0) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl flex items-center justify-center py-20">
        <p className="text-sm text-gray-400">No employees found.</p>
      </div>
    );
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 bg-gray-50">
            {["S.NO", "EMPLOYEE", "ROLE", "ADMIN", "STATUS", ...(canManage ? ["ACTIONS"] : [])].map(
              (h) => (
                <th
                  key={h}
                  className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap"
                >
                  {h}
                </th>
              )
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {employees.map((emp, idx) => {
            const isSelf = emp.id === currentUserId;

            return (
              <tr
                key={emp.id}
                className={`hover:bg-gray-50 transition-colors ${!emp.isActive ? "opacity-60" : ""}`}
              >
                {/* S.NO */}
                <td className="px-4 py-3 text-gray-500 tabular-nums">
                  {offset + idx + 1}
                </td>

                {/* EMPLOYEE */}
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    {/* Avatar */}
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                      style={{ backgroundColor: "var(--color-primary)" }}
                    >
                      {emp.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="font-medium text-gray-900">{emp.name}</div>
                      <div className="text-xs text-gray-400">{emp.email}</div>
                    </div>
                  </div>
                </td>

                {/* ROLE */}
                <td className="px-4 py-3">
                  {emp.roleName ? (
                    <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                      {emp.roleName}
                    </span>
                  ) : (
                    <span className="text-gray-400">—</span>
                  )}
                </td>

                {/* ADMIN */}
                <td className="px-4 py-3">
                  {emp.isAdmin ? (
                    <span className="inline-flex items-center rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-medium text-purple-700">
                      Admin
                    </span>
                  ) : (
                    <span className="text-gray-400">—</span>
                  )}
                </td>

                {/* STATUS */}
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      emp.isActive
                        ? "bg-green-50 text-green-700"
                        : "bg-red-50 text-red-600"
                    }`}
                  >
                    {emp.isActive ? "Active" : "Inactive"}
                  </span>
                </td>

                {/* ACTIONS */}
                {canManage && (
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onEdit(emp)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                        title="Edit employee"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onToggleStatus(emp)}
                        disabled={isSelf && emp.isActive}
                        className={`p-1.5 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                          emp.isActive
                            ? "text-gray-400 hover:text-red-600 hover:bg-red-50"
                            : "text-gray-400 hover:text-green-600 hover:bg-green-50"
                        }`}
                        title={
                          isSelf && emp.isActive
                            ? "You cannot deactivate your own account"
                            : emp.isActive
                            ? "Deactivate employee"
                            : "Activate employee"
                        }
                      >
                        {emp.isActive ? (
                          <UserX className="w-4 h-4" />
                        ) : (
                          <UserCheck className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
