"use client";

/**
 * src/components/layout/SignOutModal.tsx
 *
 * Confirmation modal shown when the user clicks "Sign Out" in the sidebar.
 */

interface SignOutModalProps {
  onConfirm: () => void;
  onCancel: () => void;
}

export default function SignOutModal({ onConfirm, onCancel }: SignOutModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40"
        onClick={onCancel}
      />

      {/* Modal */}
      <div className="relative bg-white rounded-2xl shadow-xl px-8 py-6 w-full max-w-sm mx-4">
        <h2 className="text-lg font-semibold text-gray-900 mb-2">
          Sign out?
        </h2>
        <p className="text-sm text-gray-500 mb-6">
          You will be returned to the login screen.
        </p>

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 rounded-lg px-4 py-2 text-sm font-semibold text-white transition"
            style={{ backgroundColor: "var(--color-primary)" }}
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
