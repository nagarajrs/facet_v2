"use client";

/**
 * File detail page — shows full lifecycle, version history, and approval actions.
 * Route: /dashboard/projects/[id]/documents/files/[fileId]
 */

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { getStoredUser } from "@/lib/auth";
import { documentsApi, approvalApi } from "@/lib/api";
import type {
  FileDetail, ProjectFileVersion, ApprovalRequest, ApprovalStep,
  WorkflowStatus, TenantUser,
} from "@/types";

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatBytes(b: number | null): string {
  if (!b) return "—";
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1048576).toFixed(1)} MB`;
}

function fmt(d: string | null) {
  return d ? new Date(d).toLocaleString() : "—";
}

const WF_BADGE: Record<WorkflowStatus, string> = {
  DRAFT:               "bg-slate-100 text-slate-600",
  PENDING_PM:          "bg-amber-100 text-amber-700",
  PENDING_SA:          "bg-amber-100 text-amber-700",
  PENDING_FM:          "bg-amber-100 text-amber-700",
  AWAITING_PM_ACTION:  "bg-purple-100 text-purple-700",
  PENDING_CONSULTANT:  "bg-blue-100 text-blue-700",
  CONSULTANT_APPROVED: "bg-sky-100 text-sky-700",
  PENDING_CLIENT:      "bg-indigo-100 text-indigo-700",
  APPROVED:            "bg-green-100 text-green-700",
  REJECTED:            "bg-red-100 text-red-700",
};

const WF_LABEL: Record<WorkflowStatus, string> = {
  DRAFT:               "Draft",
  PENDING_PM:          "Pending PM",
  PENDING_SA:          "Pending SA",
  PENDING_FM:          "Pending FM",
  AWAITING_PM_ACTION:  "Awaiting PM Action",
  PENDING_CONSULTANT:  "With Consultant",
  CONSULTANT_APPROVED: "Consultant Approved",
  PENDING_CLIENT:      "With Client",
  APPROVED:            "Approved",
  REJECTED:            "Rejected",
};

function isPM(u: TenantUser | null) {
  return !!u && (u.isAdmin || u.roleName === "Project Manager");
}

function isSA(u: TenantUser | null) {
  return !!u && (u.isAdmin || u.roleName === "Senior Architect");
}

function isFM(u: TenantUser | null) {
  return !!u && (u.isAdmin || u.roleName === "Finance Manager");
}

// ── Step badge ────────────────────────────────────────────────────────────────

function StepBadge({ status }: { status: string }) {
  const cls =
    status === "APPROVED" ? "bg-green-100 text-green-700" :
    status === "REJECTED" ? "bg-red-100 text-red-700" :
    status === "CANCELLED" ? "bg-slate-100 text-slate-400" :
    "bg-amber-100 text-amber-700";
  return <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${cls}`}>{status}</span>;
}

// ── Approval decision form ────────────────────────────────────────────────────

function DecisionForm({ onSubmit, loading }: {
  onSubmit: (decision: "APPROVE" | "REJECT", comment: string) => Promise<void>;
  loading: boolean;
}) {
  const [comment, setComment] = useState("");
  const [decision, setDecision] = useState<"APPROVE" | "REJECT">("APPROVE");

  return (
    <div className="border border-slate-200 rounded-xl p-4 space-y-3">
      <p className="text-sm font-semibold text-slate-700">Your Decision</p>
      <div className="flex gap-3">
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="radio" name="decision" value="APPROVE" checked={decision === "APPROVE"}
            onChange={() => setDecision("APPROVE")} className="accent-green-600" />
          <span className="text-sm text-slate-700">Approve</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="radio" name="decision" value="REJECT" checked={decision === "REJECT"}
            onChange={() => setDecision("REJECT")} className="accent-red-500" />
          <span className="text-sm text-slate-700">Reject</span>
        </label>
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        rows={3}
        placeholder={decision === "REJECT" ? "Comment is required when rejecting…" : "Optional comment…"}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent resize-none"
      />
      <button
        onClick={() => onSubmit(decision, comment)}
        disabled={loading || (decision === "REJECT" && !comment.trim())}
        className={`px-4 py-2 rounded-lg text-sm font-medium text-white transition disabled:opacity-50 ${
          decision === "APPROVE" ? "bg-green-600 hover:bg-green-700" : "bg-red-500 hover:bg-red-600"
        }`}
      >
        {loading ? "Submitting…" : decision === "APPROVE" ? "Approve Document" : "Reject Document"}
      </button>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function FileDetailPage() {
  const { id: projectId, fileId } = useParams<{ id: string; fileId: string }>();
  const router = useRouter();
  const user = getStoredUser();

  const [detail, setDetail] = useState<FileDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await documentsApi.getFileDetail(projectId, fileId);
    if (res.success) setDetail(res.data);
    else setError("Failed to load file detail.");
    setLoading(false);
  }, [projectId, fileId]);

  useEffect(() => { load(); }, [load]);

  async function action(fn: () => Promise<unknown>, successMsg: string) {
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await fn();
      setSuccess(successMsg);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Action failed.");
    }
    setActionLoading(false);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!detail) return <div className="text-red-500 p-6">File not found.</div>;

  const { file, versions, requests, stepsByRequest } = detail;
  const currentVersion = versions.find((v) => v.id === file.currentVersionId) ?? versions[0] ?? null;
  const ws = currentVersion?.workflowStatus as WorkflowStatus | undefined;

  const userIsAdmin = user?.isAdmin ?? false;
  const userIsPM = isPM(user);
  const userIsSA = isSA(user);
  const userIsFM = isFM(user);

  // Find the active approval request + pending step to determine who can act
  const activeReq = requests.find((r) => r.status === "ACTIVE");
  const pendingStep = activeReq
    ? stepsByRequest[activeReq.id]?.find((s) => s.status === "PENDING")
    : undefined;
  const isMyStep = pendingStep && (
    pendingStep.approverId === user?.id ||
    (!pendingStep.approverId && pendingStep.approverEmail === user?.email)
  );

  const midApprovalStates: WorkflowStatus[] = [
    "PENDING_PM", "PENDING_SA", "PENDING_FM",
    "AWAITING_PM_ACTION", "PENDING_CONSULTANT", "CONSULTANT_APPROVED", "PENDING_CLIENT",
  ];
  const inApproval = ws && midApprovalStates.includes(ws);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-start gap-4">
        <button onClick={() => router.back()} className="mt-1 text-slate-400 hover:text-slate-700">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-semibold text-slate-900 truncate">{file.name}</h1>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            {file.documentType && (
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                file.documentType === "DESIGN" ? "bg-violet-100 text-violet-700" : "bg-cyan-100 text-cyan-700"
              }`}>{file.documentType}</span>
            )}
            {ws && (
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${WF_BADGE[ws]}`}>
                {WF_LABEL[ws]}
              </span>
            )}
            {currentVersion && (
              <span className="text-xs font-mono text-slate-500">v{currentVersion.versionNumber}</span>
            )}
            {(file.tags ?? []).map((tag) => (
              <span key={tag} className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-500">{tag}</span>
            ))}
          </div>
        </div>

        {/* Primary actions */}
        <div className="flex items-center gap-2 flex-shrink-0">
          {currentVersion?.uploadStatus === "AVAILABLE" && (
            <>
              <button
                onClick={() => action(() => documentsApi.getViewUrl(projectId, fileId).then((r) => {
                  if (r.success) window.open(r.data.viewUrl, "_blank");
                }), "Opened in new tab.")}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Preview
              </button>
              <button
                onClick={() => action(() => documentsApi.getDownloadUrl(projectId, fileId).then((r) => {
                  if (r.success) window.open(r.data.downloadUrl, "_blank");
                }), "Download started.")}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Download
              </button>
            </>
          )}
          {(ws === "DRAFT" || ws === "REJECTED") && (
            <button
              onClick={() => action(() => approvalApi.requestApproval(projectId, fileId), "Approval requested.")}
              disabled={actionLoading}
              className="px-3 py-1.5 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
            >
              Request Approval
            </button>
          )}
        </div>
      </div>

      {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}
      {success && <div className="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-700">{success}</div>}

      <div className="grid grid-cols-3 gap-6">
        {/* Left: versions + lifecycle */}
        <div className="col-span-2 space-y-6">

          {/* My approval action */}
          {isMyStep && (
            <div>
              <p className="text-sm font-semibold text-slate-700 mb-3">Action Required</p>
              <DecisionForm
                loading={actionLoading}
                onSubmit={(decision, comment) =>
                  action(() => approvalApi.respond(projectId, fileId, decision, comment), `${decision === "APPROVE" ? "Approved" : "Rejected"} successfully.`)
                }
              />
            </div>
          )}

          {/* PM actions after AWAITING_PM_ACTION */}
          {userIsPM && (ws === "AWAITING_PM_ACTION" || ws === "CONSULTANT_APPROVED") && (
            <div className="border border-slate-200 rounded-xl p-4 space-y-3">
              <p className="text-sm font-semibold text-slate-700">Next Step</p>
              <div className="flex gap-3">
                <button
                  onClick={() => action(() => approvalApi.shareWithConsultant(projectId, fileId), "Shared with consultant.")}
                  disabled={actionLoading || ws === "CONSULTANT_APPROVED"}
                  className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
                >
                  Share with Consultant
                </button>
                <button
                  onClick={() => action(() => approvalApi.shareWithClient(projectId, fileId), "Shared with client.")}
                  disabled={actionLoading}
                  className="px-3 py-1.5 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
                >
                  Share with Client
                </button>
              </div>
            </div>
          )}

          {/* PM: resend magic link */}
          {userIsPM && (ws === "PENDING_CONSULTANT" || ws === "PENDING_CLIENT") && (
            <div className="border border-amber-100 bg-amber-50 rounded-xl px-4 py-3 flex items-center justify-between">
              <p className="text-sm text-amber-700">Magic link sent — waiting for response.</p>
              <button
                onClick={() => action(() => approvalApi.resendLink(projectId, fileId), "Link resent.")}
                disabled={actionLoading}
                className="text-sm text-amber-700 font-medium hover:underline"
              >
                Resend Link
              </button>
            </div>
          )}

          {/* Cancel approval */}
          {inApproval && (userIsAdmin || userIsPM) && (
            <div className="flex justify-end">
              <button
                onClick={() => {
                  if (!confirm("Cancel this approval? The document will return to DRAFT.")) return;
                  action(() => approvalApi.cancel(projectId, fileId), "Approval cancelled.");
                }}
                disabled={actionLoading}
                className="text-sm text-red-500 hover:underline"
              >
                Cancel Approval
              </button>
            </div>
          )}

          {/* Approval history */}
          <div>
            <p className="text-sm font-semibold text-slate-700 mb-3">Approval History</p>
            {requests.length === 0 ? (
              <p className="text-sm text-slate-400">No approval requests yet.</p>
            ) : (
              <div className="space-y-4">
                {requests.map((req) => (
                  <div key={req.id} className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">{new Date(req.createdAt).toLocaleDateString()}</span>
                        <span className="text-xs text-slate-400">|</span>
                        <span className="text-xs font-medium text-slate-600">{req.workflowType} workflow</span>
                      </div>
                      <StepBadge status={req.status} />
                    </div>
                    <div className="divide-y divide-slate-100">
                      {(stepsByRequest[req.id] ?? []).map((step) => (
                        <div key={step.id} className="flex items-start gap-3 px-4 py-3">
                          <div className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                            step.status === "APPROVED" ? "bg-green-100 text-green-700" :
                            step.status === "REJECTED" ? "bg-red-100 text-red-700" :
                            step.status === "CANCELLED" ? "bg-slate-100 text-slate-400" :
                            "bg-amber-100 text-amber-600"
                          }`}>{step.stepOrder}</div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-medium text-slate-700">{step.stage}</span>
                              {step.approverName && <span className="text-xs text-slate-400">— {step.approverName}</span>}
                              <StepBadge status={step.status} />
                            </div>
                            {step.comment && (
                              <p className="mt-1 text-sm text-slate-600 bg-slate-50 rounded px-2 py-1">{step.comment}</p>
                            )}
                            {step.respondedAt && (
                              <p className="mt-0.5 text-xs text-slate-400">{fmt(step.respondedAt)}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: version list */}
        <div>
          <p className="text-sm font-semibold text-slate-700 mb-3">Versions</p>
          <div className="space-y-2">
            {versions.map((v) => {
              const isCurrent = v.id === file.currentVersionId;
              return (
                <div key={v.id} className={`border rounded-xl p-3 ${isCurrent ? "border-brand-300 bg-brand-50" : "border-slate-200"}`}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-semibold text-slate-700">v{v.versionNumber}</span>
                    {isCurrent && <span className="text-[10px] bg-brand-100 text-brand-700 px-1.5 py-0.5 rounded font-medium">Current</span>}
                  </div>
                  <div className="flex items-center gap-1 text-xs text-slate-400">
                    <span className={`px-1.5 py-0.5 rounded-full text-xs font-medium ${WF_BADGE[v.workflowStatus as WorkflowStatus] ?? "bg-slate-100 text-slate-500"}`}>
                      {WF_LABEL[v.workflowStatus as WorkflowStatus] ?? v.workflowStatus}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{formatBytes(v.sizeBytes)} · {fmt(v.uploadedAt)}</p>
                  {!isCurrent && v.uploadStatus === "AVAILABLE" && userIsPM && (
                    <button
                      onClick={() => {
                        if (!confirm(`Restore v${v.versionNumber}? This creates a new version from a copy of v${v.versionNumber}.`)) return;
                        action(() => documentsApi.restoreVersion(projectId, fileId, v.id), `Restored from v${v.versionNumber}.`);
                      }}
                      disabled={actionLoading}
                      className="mt-2 text-xs text-brand-600 hover:underline disabled:opacity-50"
                    >
                      Restore this version
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
