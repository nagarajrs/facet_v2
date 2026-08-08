"use client";

/**
 * src/components/projects/BudgetValue.tsx
 *
 * Masked budget display shared by ProjectTable and ProjectCard.
 * Starts masked; clicking the eye icon reveals it for viewers who have
 * access (server already sent the real value) or shows an inline
 * "Access Denied" notice for everyone else (server already sent null).
 */

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import type { Project } from "@/types";

export default function BudgetValue({
  project,
  formatted,
}: {
  project: Project;
  formatted: string;
}) {
  const [revealed, setRevealed] = useState(false);
  const [denied, setDenied] = useState(false);

  function toggle() {
    if (!project.canViewBudget) {
      setDenied(true);
      setTimeout(() => setDenied(false), 2500);
      return;
    }
    setRevealed((r) => !r);
  }

  return (
    <span className="inline-flex items-center gap-1.5 relative">
      <span className="tabular-nums">{revealed ? formatted : "••••••"}</span>
      <button
        type="button"
        onClick={toggle}
        className="text-gray-400 hover:text-gray-600 transition-colors"
        title={revealed ? "Hide budget" : "Show budget"}
      >
        {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      </button>
      {denied && (
        <span className="absolute left-0 top-full mt-1 z-10 whitespace-nowrap rounded-md bg-red-600 text-white text-xs px-2 py-1 shadow-lg">
          Access Denied
        </span>
      )}
    </span>
  );
}
