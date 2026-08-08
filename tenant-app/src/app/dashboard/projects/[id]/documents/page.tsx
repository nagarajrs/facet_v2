"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { getStoredUser } from "@/lib/auth";
import {
  documentsApi, membersApi, templatesApi, projectsApi, usersApi,
  tagsApi, rolesApi, permissionsApi, clientsApi,
} from "@/lib/api";
import type {
  ProjectFolder, ProjectFile, Template, TenantUser, WorkflowStatus,
  DocumentTag, UserMembership, FolderPermissionMatrix, PermissionLevel,
  ClientInvitation, RoleOption,
} from "@/types";
import { canManagePermissions } from "@/types";

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatBytes(bytes: number | null): string {
  if (bytes === null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

type FolderWithChildren = ProjectFolder & { children: FolderWithChildren[] };

function buildTree(folders: ProjectFolder[]): FolderWithChildren[] {
  const map = new Map<string, FolderWithChildren>();
  for (const f of folders) map.set(f.id, { ...f, children: [] });
  const roots: FolderWithChildren[] = [];
  const entries = Array.from(map.values());
  for (const f of entries) {
    if (f.parentId && map.has(f.parentId)) map.get(f.parentId)!.children.push(f);
    else roots.push(f);
  }
  return roots;
}

const WORKFLOW_BADGE: Record<WorkflowStatus, string> = {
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

const WORKFLOW_LABEL: Record<WorkflowStatus, string> = {
  DRAFT:               "Draft",
  PENDING_PM:          "Pending PM",
  PENDING_SA:          "Pending SA",
  PENDING_FM:          "Pending FM",
  AWAITING_PM_ACTION:  "PM Action",
  PENDING_CONSULTANT:  "With Consultant",
  CONSULTANT_APPROVED: "Consultant Approved",
  PENDING_CLIENT:      "With Client",
  APPROVED:            "Approved",
  REJECTED:            "Rejected",
};

const PERM_LEVELS: PermissionLevel[] = ["NOT_SET", "NONE", "VIEWER", "FULL"];
const PERM_LABEL: Record<PermissionLevel, string> = {
  NOT_SET: "Inherit",
  NONE:    "None",
  VIEWER:  "View",
  FULL:    "Full",
};

// ── DocType / Tag pickers ─────────────────────────────────────────────────────

function DocTypeRadio({
  value,
  onChange,
}: {
  value: "DESIGN" | "FINANCE" | "";
  onChange: (v: "DESIGN" | "FINANCE" | "") => void;
}) {
  return (
    <div>
      <p className="text-xs font-medium text-slate-600 mb-1.5">Document Type</p>
      <div className="flex gap-3">
        {(["DESIGN", "FINANCE", ""] as const).map((opt) => (
          <label key={opt} className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="docType"
              checked={value === opt}
              onChange={() => onChange(opt)}
              className="accent-brand-600"
            />
            <span className="text-sm text-slate-700">
              {opt === "DESIGN" ? "Design" : opt === "FINANCE" ? "Finance" : "None"}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

function TagCheckboxes({
  available,
  selected,
  onChange,
}: {
  available: DocumentTag[];
  selected: string[];
  onChange: (tags: string[]) => void;
}) {
  if (available.length === 0) return null;
  return (
    <div>
      <p className="text-xs font-medium text-slate-600 mb-1.5">Tags</p>
      <div className="flex flex-wrap gap-2">
        {available.map((tag) => {
          const checked = selected.includes(tag.name);
          return (
            <label
              key={tag.id}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border cursor-pointer text-xs transition ${
                checked
                  ? "border-brand-400 bg-brand-50 text-brand-700"
                  : "border-slate-200 text-slate-600 hover:border-slate-300"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() =>
                  onChange(
                    checked ? selected.filter((t) => t !== tag.name) : [...selected, tag.name]
                  )
                }
                className="hidden"
              />
              {checked && (
                <svg className="w-3 h-3 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              )}
              {tag.name}
            </label>
          );
        })}
      </div>
    </div>
  );
}

// ── Folder sidebar node ───────────────────────────────────────────────────────

function FolderNode({
  folder, depth, selected, onSelect, onAddChild, onDelete, canUploadTo,
}: {
  folder: FolderWithChildren; depth: number; selected: string | null;
  onSelect: (id: string) => void; onAddChild: (parentId: string) => void;
  onDelete: (id: string, name: string) => void; canUploadTo: (folderId: string | null) => boolean;
}) {
  const [open, setOpen] = useState(true);
  const isSelected = selected === folder.id;
  const canManageThisFolder = canUploadTo(folder.id);

  return (
    <div>
      <div
        style={{ paddingLeft: depth * 16 + 8 }}
        className={`flex items-center gap-1.5 py-1 pr-2 cursor-pointer rounded group text-sm ${
          isSelected ? "bg-brand-50 text-brand-700 font-medium" : "text-slate-700 hover:bg-slate-50"
        }`}
        onClick={() => { setOpen(!open); onSelect(folder.id); }}
      >
        <svg
          className={`w-3 h-3 text-slate-400 flex-shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
        </svg>
        <svg className="w-4 h-4 text-amber-400 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
          <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
        </svg>
        <span className="flex-1 truncate">{folder.name}</span>
        {folder.documentType && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">
            {folder.documentType}
          </span>
        )}
        {canManageThisFolder && (
          <div className="hidden group-hover:flex items-center gap-1 ml-1">
            <button
              onClick={(e) => { e.stopPropagation(); onAddChild(folder.id); }}
              title="Add subfolder"
              className="p-0.5 text-slate-400 hover:text-brand-600"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(folder.id, folder.name); }}
              title="Delete"
              className="p-0.5 text-slate-400 hover:text-red-500"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        )}
      </div>
      {open &&
        folder.children.map((c) => (
          <FolderNode
            key={c.id} folder={c} depth={depth + 1} selected={selected}
            onSelect={onSelect} onAddChild={onAddChild} onDelete={onDelete} canUploadTo={canUploadTo}
          />
        ))}
    </div>
  );
}

// ── Members panel (role-based) ────────────────────────────────────────────────

function MembersPanel({
  projectId,
  canManage,
}: {
  projectId: string;
  canManage: boolean;
}) {
  const [members, setMembers] = useState<UserMembership[]>([]);
  const [users, setUsers] = useState<{ id: string; name: string; email: string }[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [addUserId, setAddUserId] = useState("");
  const [addRoleId, setAddRoleId] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [mRes, uRes, rRes] = await Promise.all([
      membersApi.list(projectId),
      usersApi.list(),
      rolesApi.list(),
    ]);
    if (mRes.success) setMembers(mRes.data);
    if (uRes.success) setUsers(uRes.data);
    if (rRes.success) {
      // Exclude Client role — clients are added via the invite flow
      setRoles(rRes.data.filter((r) => r.name !== "Client"));
    }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  async function handleAdd() {
    if (!addUserId || !addRoleId) return;
    setBusy(true);
    await membersApi.add(projectId, addUserId, addRoleId);
    setAddUserId("");
    setAddRoleId("");
    await load();
    setBusy(false);
  }

  return (
    <div>
      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Team Members</p>
      <div className="space-y-1.5">
        {members.map((m) => (
          <div key={m.userId} className="text-xs bg-slate-50 rounded px-2 py-1.5">
            <div className="flex items-start justify-between gap-1">
              <div className="min-w-0">
                <p className="font-medium text-slate-700 truncate">{m.userName}</p>
                <p className="text-slate-400 truncate">{m.userEmail}</p>
              </div>
              {canManage && (
                <button
                  onClick={() => membersApi.removeAll(projectId, m.userId).then(load)}
                  className="text-slate-300 hover:text-red-400 flex-shrink-0 mt-0.5"
                  title="Remove all roles"
                >
                  ×
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1 mt-1">
              {m.roles.map((r) => (
                <span
                  key={r.memberId}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 text-[10px] font-medium"
                >
                  {r.roleName}
                  {canManage && (
                    <button
                      onClick={() => membersApi.remove(projectId, r.memberId).then(load)}
                      className="ml-0.5 text-brand-300 hover:text-red-400"
                      title={`Remove ${r.roleName} role`}
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {canManage && (
        <div className="mt-2 space-y-1">
          <select
            value={addUserId}
            onChange={(e) => setAddUserId(e.target.value)}
            className="w-full text-xs border border-slate-300 rounded px-1.5 py-1"
          >
            <option value="">Select user…</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
          <div className="flex gap-1">
            <select
              value={addRoleId}
              onChange={(e) => setAddRoleId(e.target.value)}
              className="flex-1 text-xs border border-slate-300 rounded px-1.5 py-1 min-w-0"
            >
              <option value="">Select role…</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
            <button
              onClick={handleAdd}
              disabled={!addUserId || !addRoleId || busy}
              className="px-2 py-1 text-xs text-white bg-brand-600 rounded hover:bg-brand-700 disabled:opacity-50"
            >
              Add
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Folder permissions panel ──────────────────────────────────────────────────

function FolderPermissionsPanel({
  projectId,
  folderId,
}: {
  projectId: string;
  folderId: string;
}) {
  const [matrix, setMatrix] = useState<FolderPermissionMatrix | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // roleId being saved
  const [pushingDown, setPushingDown] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await permissionsApi.getFolderMatrix(projectId, folderId);
    if (res.success) setMatrix(res.data);
  }, [projectId, folderId]);

  useEffect(() => { load(); }, [load]);

  async function handleSet(roleId: string, permission: PermissionLevel) {
    setBusy(roleId);
    await permissionsApi.setFolderPermission(projectId, folderId, roleId, permission);
    await load();
    setBusy(null);
  }

  async function handlePushDown(roleId: string, permission: PermissionLevel) {
    setPushingDown(roleId);
    await permissionsApi.pushDown(projectId, folderId, roleId, permission);
    setPushingDown(null);
  }

  async function handleToggleInheritance() {
    if (!matrix) return;
    await permissionsApi.toggleInheritance(projectId, folderId, !matrix.stopInheritance);
    await load();
  }

  if (!matrix) {
    return <p className="text-xs text-slate-400 animate-pulse">Loading permissions…</p>;
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Folder Permissions</p>
        <button
          onClick={handleToggleInheritance}
          className={`text-[10px] px-1.5 py-0.5 rounded border transition ${
            matrix.stopInheritance
              ? "border-orange-300 text-orange-600 bg-orange-50 hover:bg-orange-100"
              : "border-slate-200 text-slate-500 hover:bg-slate-50"
          }`}
          title={matrix.stopInheritance ? "Click to resume inheritance" : "Click to block inheritance from parent"}
        >
          {matrix.stopInheritance ? "Inheritance blocked" : "Inheriting"}
        </button>
      </div>

      <div className="space-y-1">
        {matrix.roles.map((r) => (
          <div key={r.roleId} className="text-[11px] bg-slate-50 rounded px-2 py-1.5">
            <div className="flex items-center justify-between mb-1">
              <span className="font-medium text-slate-700 truncate">{r.roleName}</span>
              <span className={`text-[10px] px-1 py-0.5 rounded ${
                r.resolvedPermission === "FULL"   ? "bg-green-100 text-green-700" :
                r.resolvedPermission === "VIEWER" ? "bg-blue-100 text-blue-700" :
                                                    "bg-slate-100 text-slate-500"
              }`}>
                {r.resolvedPermission}
              </span>
            </div>
            <div className="flex items-center gap-0.5">
              {PERM_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  disabled={busy === r.roleId}
                  onClick={() => handleSet(r.roleId, lvl)}
                  className={`flex-1 py-0.5 rounded text-[10px] text-center transition border ${
                    r.permission === lvl
                      ? "bg-brand-600 text-white border-brand-600"
                      : "border-slate-200 text-slate-500 hover:border-brand-300 hover:text-brand-600"
                  }`}
                >
                  {PERM_LABEL[lvl]}
                </button>
              ))}
              <button
                disabled={pushingDown === r.roleId}
                onClick={() => handlePushDown(r.roleId, r.permission)}
                title="Push this permission down to all child folders"
                className="ml-1 px-1 py-0.5 rounded border border-slate-200 text-[10px] text-slate-400 hover:text-brand-600 hover:border-brand-300 disabled:opacity-50"
              >
                ↓
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Clients panel ─────────────────────────────────────────────────────────────

function ClientsPanel({
  projectId,
}: {
  projectId: string;
}) {
  const [clients, setClients] = useState<ClientInvitation[]>([]);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await clientsApi.list(projectId);
    if (res.success) setClients(res.data);
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  async function handleInvite() {
    if (!inviteEmail.trim() || !inviteName.trim()) return;
    setBusy(true);
    const res = await clientsApi.invite(projectId, inviteEmail.trim(), inviteName.trim());
    if (res.success) {
      setShowInvite(false);
      setInviteEmail("");
      setInviteName("");
      await load();
    }
    setBusy(false);
  }

  async function handleRevoke(invitationId: string, name: string) {
    if (!confirm(`Revoke access for ${name}?`)) return;
    await clientsApi.revoke(projectId, invitationId);
    await load();
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Clients</p>
        <button
          onClick={() => setShowInvite(true)}
          className="text-[10px] px-1.5 py-0.5 rounded border border-brand-300 text-brand-600 hover:bg-brand-50"
        >
          + Invite
        </button>
      </div>

      {clients.length === 0 && (
        <p className="text-xs text-slate-400">No clients invited yet.</p>
      )}

      <div className="space-y-1">
        {clients.map((c) => (
          <div key={c.invitationId} className="text-[11px] bg-slate-50 rounded px-2 py-1.5">
            <div className="flex items-start justify-between gap-1">
              <div className="min-w-0">
                <p className="font-medium text-slate-700 truncate">{c.name}</p>
                <p className="text-slate-400 truncate">{c.email}</p>
              </div>
              <button
                onClick={() => handleRevoke(c.invitationId, c.name)}
                className="text-red-300 hover:text-red-500 flex-shrink-0"
                title="Revoke access"
              >
                ×
              </button>
            </div>
            <div className="flex items-center gap-1.5 mt-1">
              <span className={`px-1 py-0.5 rounded text-[10px] ${
                c.acceptedAt
                  ? "bg-green-100 text-green-700"
                  : c.isActive
                  ? "bg-amber-100 text-amber-700"
                  : "bg-slate-100 text-slate-500"
              }`}>
                {c.acceptedAt ? "Accepted" : c.isActive ? "Pending" : "Inactive"}
              </span>
              {!c.acceptedAt && (
                <span className="text-slate-300 text-[10px]">
                  Expires {new Date(c.expiresAt).toLocaleDateString()}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {showInvite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">Invite Client</h2>
            <p className="text-sm text-slate-500">
              The client will receive an email with a temporary password to access this project's documents.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
              <input
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Client name"
                autoFocus
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="client@example.com"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
              />
            </div>
            <div className="flex justify-end gap-3 pt-1">
              <button
                onClick={() => { setShowInvite(false); setInviteEmail(""); setInviteName(""); }}
                className="px-4 py-2 text-sm text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleInvite}
                disabled={busy || !inviteName.trim() || !inviteEmail.trim()}
                className="px-4 py-2 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
              >
                {busy ? "Sending…" : "Send Invite"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

type SidebarTab = "members" | "permissions" | "clients";

export default function DocumentsPage() {
  const { id: projectId } = useParams<{ id: string }>();
  const router = useRouter();
  const user = getStoredUser();

  const [projectName, setProjectName] = useState("");
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("members");
  // Below `lg`, the folder-tree panel is an off-canvas drawer instead of a
  // permanently-visible column — toggled by a button in the main toolbar.
  const [folderPanelOpen, setFolderPanelOpen] = useState(false);

  const [availableTags, setAvailableTags] = useState<DocumentTag[]>([]);

  // Templates
  const [templates, setTemplates] = useState<Template[]>([]);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [applyingTemplate, setApplyingTemplate] = useState(false);

  // Folder creation modal
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [newFolderParentId, setNewFolderParentId] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [folderDocType, setFolderDocType] = useState<"DESIGN" | "FINANCE" | "">("");
  const [folderTags, setFolderTags] = useState<string[]>([]);
  const [savingFolder, setSavingFolder] = useState(false);

  // Upload
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [versionConfirm, setVersionConfirm] = useState<{
    fileName: string; fileId: string; mimeType: string; file: File;
  } | null>(null);
  const [pendingUpload, setPendingUpload] = useState<{ file: File } | null>(null);
  const [pendingDocType, setPendingDocType] = useState<"DESIGN" | "FINANCE" | "">("");
  const [pendingTags, setPendingTags] = useState<string[]>([]);

  const canAdmin = canManagePermissions(user);

  /** Whether the current user can upload/manage a given folder — admin/PM bypass everything, others need FULL on that specific folder. Root (no folder selected) stays admin/PM-only. */
  const canUploadTo = useCallback(
    (folderId: string | null): boolean => {
      if (canManagePermissions(user)) return true;
      if (!folderId) return false;
      return folders.find((f) => f.id === folderId)?.myPermission === "FULL";
    },
    [user, folders]
  );

  const loadData = useCallback(async () => {
    const [fRes, filesRes] = await Promise.all([
      documentsApi.getFolders(projectId),
      documentsApi.getFiles(projectId, selectedFolderId ?? undefined),
    ]);
    if (fRes.success) setFolders(fRes.data);
    if (filesRes.success) setFiles(filesRes.data);
    setLoading(false);
  }, [projectId, selectedFolderId]);

  useEffect(() => {
    projectsApi.getById(projectId).then((r) => { if (r.success) setProjectName(r.data.name); });
    templatesApi.list().then((r) => { if (r.success) setTemplates(r.data); });
    tagsApi.list().then((r) => { if (r.success) setAvailableTags(r.data); });
  }, [projectId]);

  useEffect(() => { loadData(); }, [loadData]);

  // When changing folder, switch to permissions tab if admin/PM
  function handleSelectFolder(id: string) {
    setSelectedFolderId(id);
    if (canAdmin) setSidebarTab("permissions");
    setFolderPanelOpen(false);
  }

  async function handleApplyTemplate() {
    if (!selectedTemplate) return;
    setApplyingTemplate(true);
    const res = await documentsApi.applyTemplate(projectId, selectedTemplate);
    if (res.success) { setShowTemplateModal(false); setSelectedTemplate(""); await loadData(); }
    setApplyingTemplate(false);
  }

  function openAddFolder(parentId: string | null) {
    setNewFolderParentId(parentId);
    setNewFolderName("");
    setFolderDocType("");
    setFolderTags([]);
    setShowFolderModal(true);
  }

  async function handleCreateFolder() {
    if (!newFolderName.trim()) return;
    setSavingFolder(true);
    const res = await documentsApi.createFolder(
      projectId,
      newFolderName.trim(),
      newFolderParentId,
      folderTags.length > 0 ? folderTags : undefined,
      folderDocType || null
    );
    if (res.success) {
      setShowFolderModal(false);
      setNewFolderName("");
      await loadData();
    }
    setSavingFolder(false);
  }

  async function handleDeleteFolder(folderId: string, name: string) {
    if (!confirm(`Delete "${name}" and all its contents?`)) return;
    await documentsApi.deleteFolder(projectId, folderId);
    if (selectedFolderId === folderId) setSelectedFolderId(null);
    await loadData();
  }

  async function uploadFile(
    file: File,
    isNewVersion: boolean,
    existingFileId?: string,
    tags?: string[],
    documentType?: "DESIGN" | "FINANCE" | null
  ) {
    setUploading(true);
    setError(null);
    const mimeType = file.type || "application/octet-stream";
    let createdFileId: string | undefined;

    try {
      if (isNewVersion && existingFileId) {
        const urlRes = await documentsApi.requestNewVersionUpload(projectId, existingFileId, mimeType);
        if (!urlRes.success) throw new Error((urlRes as any).error?.message ?? "Failed to request version upload URL.");
        const s3Res = await fetch(urlRes.data.uploadUrl, {
          method: "PUT", body: file, headers: { "Content-Type": mimeType },
        });
        if (!s3Res.ok) throw new Error(`Upload to storage failed (${s3Res.status}). Please try again.`);
        await documentsApi.confirmNewVersionUpload(projectId, existingFileId, urlRes.data.versionId, file.size);
      } else {
        const urlRes = await documentsApi.requestUpload(
          projectId, selectedFolderId, file.name, mimeType,
          tags && tags.length > 0 ? tags : undefined,
          documentType ?? null
        );
        if (!urlRes.success) throw new Error((urlRes as any).error?.message ?? "Failed to request upload URL.");
        createdFileId = urlRes.data.fileId;
        const s3Res = await fetch(urlRes.data.uploadUrl, {
          method: "PUT", body: file, headers: { "Content-Type": mimeType },
        });
        if (!s3Res.ok) throw new Error(`Upload to storage failed (${s3Res.status}). Please try again.`);
        await documentsApi.confirmUpload(projectId, urlRes.data.fileId, urlRes.data.versionId, file.size);
      }
      await loadData();
    } catch (e: unknown) {
      if (createdFileId) {
        try { await documentsApi.deleteFile(projectId, createdFileId); } catch { /* ignore */ }
      }
      setError(e instanceof Error ? e.message : "Upload failed. Please try again.");
    }

    setUploading(false);
    setPendingUpload(null);
    setVersionConfirm(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileInputRef.current) fileInputRef.current.value = "";

    const checkRes = await documentsApi.checkExistingFile(
      projectId, file.name, selectedFolderId ?? undefined
    );
    if (checkRes.success && checkRes.data.exists && checkRes.data.fileId) {
      setVersionConfirm({
        fileName: file.name,
        fileId: checkRes.data.fileId,
        mimeType: file.type || "application/octet-stream",
        file,
      });
      return;
    }

    const selectedFolder = folders.find((f) => f.id === selectedFolderId);
    setPendingDocType((selectedFolder?.documentType as "DESIGN" | "FINANCE" | "") ?? "");
    setPendingTags(selectedFolder?.tags ?? []);
    setPendingUpload({ file });
  }

  async function handlePreview(file: ProjectFile) {
    const res = await documentsApi.getViewUrl(projectId, file.id);
    if (res.success) window.open(res.data.viewUrl, "_blank");
  }

  async function handleDownload(file: ProjectFile) {
    const res = await documentsApi.getDownloadUrl(projectId, file.id);
    if (res.success) window.open(res.data.downloadUrl, "_blank");
  }

  async function handleDeleteFile(file: ProjectFile) {
    if (!confirm(`Delete "${file.name}" and all its versions?`)) return;
    await documentsApi.deleteFile(projectId, file.id);
    await loadData();
  }

  const folderTree = buildTree(folders);

  // Tabs available depend on context
  const tabs: { id: SidebarTab; label: string }[] = [
    { id: "members", label: "Members" },
    ...(selectedFolderId && canAdmin ? [{ id: "permissions" as SidebarTab, label: "Permissions" }] : []),
    ...(canAdmin ? [{ id: "clients" as SidebarTab, label: "Clients" }] : []),
  ];

  return (
    <div className="-m-6 flex h-[calc(100vh-4rem)] relative">
      {/* Drawer backdrop — only meaningful below `lg`, where the folder panel is off-canvas */}
      {folderPanelOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-30 lg:hidden"
          onClick={() => setFolderPanelOpen(false)}
        />
      )}

      {/* ── Sidebar ─────────────────────────────────────────────────────────── */}
      <div
        className={`w-64 border-r border-slate-200 flex flex-col bg-white overflow-hidden
          fixed inset-y-0 left-0 z-40 transform transition-transform duration-200 ease-in-out
          ${folderPanelOpen ? "translate-x-0" : "-translate-x-full"} lg:static lg:translate-x-0`}
      >
        <div className="flex items-center gap-2 px-3 py-3 border-b border-slate-100">
          <button onClick={() => router.back()} className="text-slate-400 hover:text-slate-700">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-slate-400 truncate">{projectName}</p>
            <p className="text-sm font-semibold text-slate-800">Documents</p>
          </div>
          {canAdmin && (
            <button
              onClick={() => router.push(`/dashboard/projects/${projectId}/audit`)}
              title="Permission audit log"
              className="text-slate-400 hover:text-brand-600 flex-shrink-0"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto py-2">
          <div
            className={`flex items-center gap-2 px-3 py-1.5 mx-1 rounded cursor-pointer text-sm ${
              selectedFolderId === null
                ? "bg-brand-50 text-brand-700 font-medium"
                : "text-slate-600 hover:bg-slate-50"
            }`}
            onClick={() => { setSelectedFolderId(null); setSidebarTab("members"); setFolderPanelOpen(false); }}
          >
            <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
            </svg>
            All Files
          </div>

          <div className="mt-1 mx-1">
            {folderTree.map((f) => (
              <FolderNode
                key={f.id} folder={f} depth={0} selected={selectedFolderId}
                onSelect={handleSelectFolder} onAddChild={openAddFolder}
                onDelete={handleDeleteFolder} canUploadTo={canUploadTo}
              />
            ))}
          </div>
        </div>

        {/* Sidebar bottom: tabbed panel */}
        <div className="border-t border-slate-100 flex flex-col" style={{ maxHeight: "50%" }}>
          {/* Tab bar */}
          <div className="flex border-b border-slate-100">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSidebarTab(tab.id)}
                className={`flex-1 py-1.5 text-[11px] font-medium transition ${
                  sidebarTab === tab.id
                    ? "text-brand-700 border-b-2 border-brand-600"
                    : "text-slate-500 hover:text-slate-700"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <div className="flex-1 overflow-y-auto px-3 py-3">
            {sidebarTab === "members" && (
              <MembersPanel projectId={projectId} canManage={canAdmin} />
            )}
            {sidebarTab === "permissions" && selectedFolderId && (
              <FolderPermissionsPanel projectId={projectId} folderId={selectedFolderId} />
            )}
            {sidebarTab === "clients" && (
              <ClientsPanel projectId={projectId} />
            )}
          </div>
        </div>
      </div>

      {/* ── Main ─────────────────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Toolbar */}
        <div className="flex items-center gap-2 px-5 py-3 border-b border-slate-200 bg-white">
          <button
            onClick={() => setFolderPanelOpen(true)}
            className="lg:hidden text-slate-500 hover:text-slate-700 -ml-1 p-1"
            aria-label="Open folders panel"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <p className="text-sm text-slate-500 flex-1">
            {selectedFolderId
              ? (folders.find((f) => f.id === selectedFolderId)?.name ?? "Folder")
              : "All Files"}
            <span className="ml-2 text-slate-300">
              ({files.length} file{files.length !== 1 ? "s" : ""})
            </span>
          </p>
          {canUploadTo(selectedFolderId) && folders.length === 0 && templates.length > 0 && (
            <button
              onClick={() => setShowTemplateModal(true)}
              className="px-3 py-1.5 text-sm text-brand-700 border border-brand-300 rounded-lg hover:bg-brand-50"
            >
              Apply Template
            </button>
          )}
          {canUploadTo(selectedFolderId) && (
            <button
              onClick={() => openAddFolder(selectedFolderId)}
              className="flex items-center gap-1 px-3 py-1.5 text-sm text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 13h6m-3-3v6m-9 1V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
              </svg>
              Folder
            </button>
          )}
          {canUploadTo(selectedFolderId) && (
            <>
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
              >
                {uploading ? (
                  "Uploading…"
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                    </svg>
                    Upload
                  </>
                )}
              </button>
              <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileSelect} />
            </>
          )}
        </div>

        {error && (
          <div className="px-5 py-2 bg-red-50 border-b border-red-100 text-sm text-red-600 flex items-center justify-between">
            {error}
            <button onClick={() => setError(null)} className="text-red-400 hover:text-red-600 ml-4">×</button>
          </div>
        )}

        {/* File table */}
        <div className="flex-1 overflow-y-auto overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center h-32">
              <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : files.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full py-16 text-center">
              <svg className="w-10 h-10 text-slate-200 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
              </svg>
              <p className="text-sm text-slate-400">No files here</p>
              {canUploadTo(selectedFolderId) && <p className="text-xs text-slate-300 mt-1">Click Upload to add files</p>}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                <tr>
                  {["Name", "Type", "Tags", "Version", "Status", "Size", "Uploaded", ""].map((h) => (
                    <th
                      key={h}
                      className={`text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide ${
                        h === "" ? "w-40" : ""
                      }`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {files.map((file) => {
                  const ws = file.workflowStatus;
                  const badgeClass = ws
                    ? (WORKFLOW_BADGE[ws] ?? "bg-slate-100 text-slate-600")
                    : "bg-slate-100 text-slate-400";
                  const badgeLabel = ws ? (WORKFLOW_LABEL[ws] ?? ws) : "—";
                  return (
                    <tr key={file.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <button
                          onClick={() => router.push(`/dashboard/projects/${projectId}/documents/files/${file.id}`)}
                          className="flex items-center gap-2 text-left group"
                        >
                          <svg className="w-4 h-4 text-slate-300 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                          </svg>
                          <span className="font-medium text-slate-800 max-w-[200px] truncate group-hover:text-brand-600 group-hover:underline">
                            {file.name}
                          </span>
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        {file.documentType ? (
                          <span
                            className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                              file.documentType === "DESIGN"
                                ? "bg-violet-100 text-violet-700"
                                : "bg-cyan-100 text-cyan-700"
                            }`}
                          >
                            {file.documentType}
                          </span>
                        ) : (
                          <span className="text-slate-300 text-xs">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1 max-w-[160px]">
                          {(file.tags ?? []).map((tag) => (
                            <span key={tag} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                              {tag}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {file.versionNumber ? (
                          <span className="text-xs font-mono font-semibold text-slate-600">
                            v{file.versionNumber}
                          </span>
                        ) : (
                          <span className="text-slate-300 text-xs">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {ws ? (
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${badgeClass}`}>
                            {badgeLabel}
                          </span>
                        ) : (
                          <span className="text-slate-300 text-xs">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs">{formatBytes(file.sizeBytes)}</td>
                      <td className="px-4 py-3 text-slate-400 text-xs">
                        {file.uploadedAt ? new Date(file.uploadedAt).toLocaleDateString() : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3 justify-end">
                          {file.uploadStatus === "AVAILABLE" && (
                            <button
                              onClick={() => handlePreview(file)}
                              className="text-xs text-brand-600 hover:underline"
                            >
                              Preview
                            </button>
                          )}
                          <button
                            onClick={() => router.push(`/dashboard/projects/${projectId}/documents/files/${file.id}`)}
                            className="text-xs text-slate-500 hover:underline"
                          >
                            Details
                          </button>
                          {file.uploadStatus === "AVAILABLE" && (
                            <button
                              onClick={() => handleDownload(file)}
                              className="text-xs text-slate-500 hover:underline"
                            >
                              Download
                            </button>
                          )}
                          {canUploadTo(file.folderId) && (
                            <button
                              onClick={() => handleDeleteFile(file)}
                              className="text-xs text-red-400 hover:text-red-600"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* ── Apply template modal ──────────────────────────────────────────────── */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <h2 className="text-lg font-semibold text-slate-900 mb-2">Apply Folder Template</h2>
            <p className="text-sm text-slate-500 mb-4">Pre-create the folder structure from a template.</p>
            <select
              value={selectedTemplate}
              onChange={(e) => setSelectedTemplate(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mb-4"
            >
              <option value="">Select a template…</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowTemplateModal(false)}
                className="px-4 py-2 text-sm text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleApplyTemplate}
                disabled={!selectedTemplate || applyingTemplate}
                className="px-4 py-2 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
              >
                {applyingTemplate ? "Applying…" : "Apply"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Folder creation modal ─────────────────────────────────────────────── */}
      {showFolderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">
              {newFolderParentId ? "New Subfolder" : "New Folder"}
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
              <input
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleCreateFolder(); }}
                placeholder="Folder name"
                autoFocus
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
              />
            </div>
            <DocTypeRadio value={folderDocType} onChange={setFolderDocType} />
            <TagCheckboxes available={availableTags} selected={folderTags} onChange={setFolderTags} />
            <div className="flex justify-end gap-3 pt-1">
              <button
                onClick={() => setShowFolderModal(false)}
                className="px-4 py-2 text-sm text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateFolder}
                disabled={savingFolder || !newFolderName.trim()}
                className="px-4 py-2 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
              >
                {savingFolder ? "Creating…" : "Create Folder"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── New version confirmation ──────────────────────────────────────────── */}
      {versionConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <h2 className="text-lg font-semibold text-slate-900 mb-2">Create New Version?</h2>
            <p className="text-sm text-slate-600 mb-4">
              A file named <strong>{versionConfirm.fileName}</strong> already exists in this location.
              Upload as a new version?
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setVersionConfirm(null)}
                className="px-4 py-2 text-sm text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={() => uploadFile(versionConfirm.file, true, versionConfirm.fileId)}
                disabled={uploading}
                className="px-4 py-2 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
              >
                {uploading ? "Uploading…" : "Upload as New Version"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Upload options modal (new files only) ────────────────────────────── */}
      {pendingUpload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 p-6 space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Upload File</h2>
              <p className="text-sm text-slate-400 mt-0.5 truncate">{pendingUpload.file.name}</p>
            </div>
            <DocTypeRadio value={pendingDocType} onChange={setPendingDocType} />
            <TagCheckboxes available={availableTags} selected={pendingTags} onChange={setPendingTags} />
            <div className="flex justify-end gap-3 pt-1">
              <button
                onClick={() => setPendingUpload(null)}
                className="px-4 py-2 text-sm text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={() =>
                  uploadFile(
                    pendingUpload.file,
                    false,
                    undefined,
                    pendingTags,
                    pendingDocType || null
                  )
                }
                disabled={uploading}
                className="px-4 py-2 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
              >
                {uploading ? "Uploading…" : "Start Upload"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
