"use client";

/**
 * Public magic link review page — no authentication required.
 * Route: /review/[token]
 *
 * Consultants and clients use this page to approve or reject a document.
 * The token is validated on the server; this page is completely public.
 */

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { reviewApi } from "@/lib/api";
import type { MagicLinkReviewData } from "@/types";

export default function ReviewPage() {
  const { token } = useParams<{ token: string }>();

  const [data, setData] = useState<MagicLinkReviewData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [decision, setDecision] = useState<"APPROVE" | "REJECT">("APPROVE");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    reviewApi.get(token).then((res) => {
      if (res.success) setData(res.data);
      else setLoadError((res as any).error?.message ?? "This review link is invalid or has expired.");
      setLoading(false);
    });
  }, [token]);

  async function handleSubmit() {
    if (decision === "REJECT" && !comment.trim()) {
      setSubmitError("A comment is required when rejecting.");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    const res = await reviewApi.submit(token, decision, comment);
    if (res.success) {
      setDone(true);
    } else {
      setSubmitError((res as any).error?.message ?? "Submission failed. Please try again.");
    }
    setSubmitting(false);
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-4 border-slate-300 border-t-slate-700 rounded-full animate-spin" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 max-w-md w-full p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-lg font-semibold text-slate-900 mb-2">Link Unavailable</h1>
          <p className="text-sm text-slate-500">{loadError}</p>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 max-w-md w-full p-8 text-center">
          <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4 ${
            decision === "APPROVE" ? "bg-green-100" : "bg-red-100"
          }`}>
            <svg className={`w-6 h-6 ${decision === "APPROVE" ? "text-green-600" : "text-red-500"}`}
              fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              {decision === "APPROVE"
                ? <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                : <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />}
            </svg>
          </div>
          <h1 className="text-lg font-semibold text-slate-900 mb-2">
            {decision === "APPROVE" ? "Document Approved" : "Document Rejected"}
          </h1>
          <p className="text-sm text-slate-500">
            Thank you. Your response has been recorded and the project team has been notified.
          </p>
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-10">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 max-w-lg w-full overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 px-6 py-5">
          <p className="text-xs text-slate-400 uppercase tracking-widest mb-1">Archline by Xovo Systems</p>
          <h1 className="text-lg font-semibold text-white">Document Review</h1>
        </div>

        {/* File info */}
        <div className="px-6 py-5 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center flex-shrink-0">
              <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
              </svg>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">{data.fileName}</p>
              <p className="text-xs text-slate-500 mt-0.5">
                You are reviewing this document as <strong>{data.stage === "CLIENT" ? "Client" : "Consultant"}</strong>.
              </p>
              {data.version && (
                <p className="text-xs text-slate-400 mt-0.5">
                  Version {data.version.versionNumber} · {
                    data.version.sizeBytes
                      ? data.version.sizeBytes < 1048576
                        ? `${(data.version.sizeBytes / 1024).toFixed(1)} KB`
                        : `${(data.version.sizeBytes / 1048576).toFixed(1)} MB`
                      : "—"
                  }
                </p>
              )}
            </div>
          </div>

          {data.viewUrl ? (
            <a
              href={data.viewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 flex items-center justify-center gap-2 w-full py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
              Preview Document
            </a>
          ) : (
            <p className="mt-4 text-xs text-slate-400 text-center">
              Preview isn&apos;t available for this file yet.
            </p>
          )}
        </div>

        {/* Review form */}
        <div className="px-6 py-5 space-y-4">
          <p className="text-sm font-medium text-slate-700">Please review the document and record your decision below.</p>

          <div className="flex gap-4">
            <label className={`flex-1 flex items-center gap-3 border-2 rounded-xl px-4 py-3 cursor-pointer transition ${
              decision === "APPROVE" ? "border-green-500 bg-green-50" : "border-slate-200 hover:border-slate-300"
            }`}>
              <input type="radio" name="decision" value="APPROVE" checked={decision === "APPROVE"}
                onChange={() => setDecision("APPROVE")} className="hidden" />
              <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                decision === "APPROVE" ? "border-green-500" : "border-slate-300"
              }`}>
                {decision === "APPROVE" && <div className="w-2.5 h-2.5 rounded-full bg-green-500" />}
              </div>
              <span className="text-sm font-medium text-slate-700">Approve</span>
            </label>

            <label className={`flex-1 flex items-center gap-3 border-2 rounded-xl px-4 py-3 cursor-pointer transition ${
              decision === "REJECT" ? "border-red-500 bg-red-50" : "border-slate-200 hover:border-slate-300"
            }`}>
              <input type="radio" name="decision" value="REJECT" checked={decision === "REJECT"}
                onChange={() => setDecision("REJECT")} className="hidden" />
              <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                decision === "REJECT" ? "border-red-500" : "border-slate-300"
              }`}>
                {decision === "REJECT" && <div className="w-2.5 h-2.5 rounded-full bg-red-500" />}
              </div>
              <span className="text-sm font-medium text-slate-700">Reject</span>
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Comment {decision === "REJECT" && <span className="text-red-500">*</span>}
            </label>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={4}
              placeholder={decision === "REJECT" ? "Please explain the reason for rejection…" : "Optional feedback or notes…"}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-400 resize-none"
            />
          </div>

          {submitError && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {submitError}
            </div>
          )}

          <button
            onClick={handleSubmit}
            disabled={submitting || (decision === "REJECT" && !comment.trim())}
            className={`w-full py-3 rounded-xl text-sm font-semibold text-white transition disabled:opacity-50 ${
              decision === "APPROVE"
                ? "bg-green-600 hover:bg-green-700"
                : "bg-red-500 hover:bg-red-600"
            }`}
          >
            {submitting ? "Submitting…" : decision === "APPROVE" ? "Submit Approval" : "Submit Rejection"}
          </button>
        </div>

        <div className="px-6 pb-5 text-center">
          <p className="text-[11px] text-slate-400">
            This is a one-time review link. It expires 1 hour from when it was sent.
          </p>
        </div>
      </div>
    </div>
  );
}
