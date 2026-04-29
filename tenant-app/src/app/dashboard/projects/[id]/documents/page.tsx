"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { getStoredUser } from "@/lib/auth";
import { documentsApi, membersApi, templatesApi, projectsApi, usersApi } from "@/lib/api";
import type { ProjectFolder, ProjectFile, ProjectMember, Template, TenantUser } from "@/types";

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
    if (f.parentId && map.has(f.parentId)) {
      map.get(f.parentId)!.children.push(f);
    } else {
      roots.push(f);
    }
  }
  return roots;
}

const STATUS_BADGE: Record<string, string> = {
  AVAILABLE: "bg-green-100 text-green-700",
  UPLOADING: "bg-amber-100 text-amber-700",
  DELETING:  "bg-red-100 text-red-700",
};

function isPM(user: TenantUser | null): boolean {
  if (!user) return false;
  return user.isAdmin || user.roleName === "Project Manager";
}

// ── Folder node ───────────────────────────────────────────────────────────────

function FolderNode({
  folder,
  depth,
  selected,
  onSelect,
  onAddChild,
  onDelete,
  canUpload,
}: {
  folder: FolderWithChildren;
  depth: number;
  selected: string | null;
  onSelect: (id: string) => void;
  onAddChild: (parentId: string) => void;
  onDelete: (folderId: string, name: string) => void;
  canUpload: boolean;
}) {
  const [open, setOpen] = useState(true);
  const isSelected = selected === folder.id;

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
        {canUpload && (
          <div className="hidden group-hover:flex items-center gap-1">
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
      {open && folder.children.map((child) => (
        <FolderNode
          key={child.id}
          folder={child}
          depth={depth + 1}
          selected={selected}
          onSelect={onSelect}
          onAddChild={onAddChild}
          onDelete={onDelete}
          canUpload={canUpload}
        />
      ))}
    </div>
  );
}

// ── Members panel ─────────────────────────────────────────────────────────────

function MembersPanel({ projectId, canManage }: { projectId: string; canManage: boolean }) {
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [users, setUsers] = useState<{ id: string; name: string; email: string }[]>([]);
  const [addUserId, setAddUserId] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [mRes, uRes] = await Promise.all([
      membersApi.list(projectId),
      usersApi.list(),
    ]);
    if (mRes.success) setMembers(mRes.data);
    if (uRes.success) setUsers(uRes.data);
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  async function handleAdd() {
    if (!addUserId) return;
    setBusy(true);
    await membersApi.add(projectId, addUserId, true, false, false);
    setAddUserId("");
    await load();
    setBusy(false);
  }

  async function handleUpdate(m: ProjectMember, field: "canView" | "canUpload" | "canDownload", value: boolean) {
    await membersApi.update(
      projectId,
      m.id,
      field === "canView" ? value : m.canView,
      field === "canUpload" ? value : m.canUpload,
      field === "canDownload" ? value : m.canDownload
    );
    await load();
  }

  async function handleRemove(memberId: string) {
    await membersApi.remove(projectId, memberId);
    await load();
  }

  const addable = users.filter((u) => !members.find((m) => m.userId === u.id));

  return (
    <div>
      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Access</p>
      <div className="space-y-1.5">
        {members.map((m) => (
          <div key={m.id} className="text-xs bg-slate-50 rounded px-2 py-1.5">
            <p className="font-medium text-slate-700 truncate">{m.userName}</p>
            {canManage ? (
              <div className="flex items-center gap-2 mt-1">
                {(["canView", "canUpload", "canDownload"] as const).map((f) => (
                  <label key={f} className="flex items-center gap-0.5 cursor-pointer text-slate-500">
                    <input
                      type="checkbox"
                      checked={m[f]}
                      onChange={(e) => handleUpdate(m, f, e.target.checked)}
                      className="w-3 h-3"
                    />
                    {f.replace("can", "")}
                  </label>
                ))}
                <button onClick={() => handleRemove(m.id)} className="ml-auto text-red-400 hover:text-red-600">×</button>
              </div>
            ) : (
              <p className="text-slate-400 mt-0.5">
                {[m.canView && "View", m.canUpload && "Upload", m.canDownload && "Download"].filter(Boolean).join(", ") || "No access"}
              </p>
            )}
          </div>
        ))}
      </div>
      {canManage && addable.length > 0 && (
        <div className="flex gap-1 mt-2">
          <select
            value={addUserId}
            onChange={(e) => setAddUserId(e.target.value)}
            className="flex-1 text-xs border border-slate-300 rounded px-1.5 py-1 min-w-0"
          >
            <option value="">Add member…</option>
            {addable.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <button
            onClick={handleAdd}
            disabled={!addUserId || busy}
            className="px-2 py-1 text-xs text-white bg-brand-600 rounded hover:bg-brand-700 disabled:opacity-50"
          >Add</button>
        </div>
      )}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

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

  const [templates, setTemplates] = useState<Template[]>([]);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [applyingTemplate, setApplyingTemplate] = useState(false);

  const [showFolderInput, setShowFolderInput] = useState(false);
  const [newFolderParentId, setNewFolderParentId] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [savingFolder, setSavingFolder] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const canUpload = isPM(user);

  const loadData = useCallback(async () => {
    const [fRes, filesRes] = await Promise.all([
      documentsApi.getFolders(projectId),
      documentsApi.getFiles(projectId, selectedFolderId ?? undefined),
    ]);
    if (fRes.success) setFolders(fRes.data);
    else setError("Failed to load folders.");
    if (filesRes.success) setFiles(filesRes.data);
    else setError("Failed to load files.");
    setLoading(false);
  }, [projectId, selectedFolderId]);

  useEffect(() => {
    projectsApi.getById(projectId).then((r) => { if (r.success) setProjectName(r.data.name); });
    templatesApi.list().then((r) => { if (r.success) setTemplates(r.data); });
  }, [projectId]);

  useEffect(() => { loadData(); }, [loadData]);

  async function handleApplyTemplate() {
    if (!selectedTemplate) return;
    setApplyingTemplate(true);
    const res = await documentsApi.applyTemplate(projectId, selectedTemplate);
    if (res.success) {
      setShowTemplateModal(false);
      setSelectedTemplate("");
      await loadData();
    }
    setApplyingTemplate(false);
  }

  function openAddFolder(parentId: string | null) {
    setNewFolderParentId(parentId);
    setNewFolderName("");
    setShowFolderInput(true);
  }

  async function handleCreateFolder() {
    if (!newFolderName.trim()) return;
    setSavingFolder(true);
    const res = await documentsApi.createFolder(projectId, newFolderName.trim(), newFolderParentId);
    if (res.success) {
      setShowFolderInput(false);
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

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const mimeType = file.type || "application/octet-stream";
      const urlRes = await documentsApi.requestUpload(projectId, selectedFolderId, file.name, mimeType);
      if (!urlRes.success) throw new Error();

      await fetch(urlRes.data.uploadUrl, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": mimeType },
      });

      await documentsApi.confirmUpload(projectId, urlRes.data.fileId, file.size);
      await loadData();
    } catch {
      setError("Upload failed. Please try again.");
    }
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleDownload(file: ProjectFile) {
    const res = await documentsApi.getDownloadUrl(projectId, file.id);
    if (res.success) window.open(res.data.downloadUrl, "_blank");
  }

  async function handleDeleteFile(file: ProjectFile) {
    if (!confirm(`Delete "${file.name}"?`)) return;
    await documentsApi.deleteFile(projectId, file.id);
    await loadData();
  }

  const folderTree = buildTree(folders);

  return (
    <div className="-m-6 flex h-[calc(100vh-4rem)]">
      {/* Folder sidebar */}
      <div className="w-64 border-r border-slate-200 flex flex-col bg-white overflow-hidden">
        {/* Back + project name */}
        <div className="flex items-center gap-2 px-3 py-3 border-b border-slate-100">
          <button onClick={() => router.back()} className="text-slate-400 hover:text-slate-700">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div className="min-w-0">
            <p className="text-xs text-slate-400 truncate">{projectName}</p>
            <p className="text-sm font-semibold text-slate-800">Documents</p>
          </div>
        </div>

        {/* Folder tree */}
        <div className="flex-1 overflow-y-auto py-2">
          <div
            className={`flex items-center gap-2 px-3 py-1.5 mx-1 rounded cursor-pointer text-sm ${
              selectedFolderId === null
                ? "bg-brand-50 text-brand-700 font-medium"
                : "text-slate-600 hover:bg-slate-50"
            }`}
            onClick={() => setSelectedFolderId(null)}
          >
            <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
            </svg>
            All Files
          </div>

          <div className="mt-1 mx-1">
            {folderTree.map((f) => (
              <FolderNode
                key={f.id}
                folder={f}
                depth={0}
                selected={selectedFolderId}
                onSelect={setSelectedFolderId}
                onAddChild={openAddFolder}
                onDelete={handleDeleteFolder}
                canUpload={canUpload}
              />
            ))}
          </div>

          {showFolderInput && (
            <div className="px-3 mt-2">
              <input
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCreateFolder();
                  if (e.key === "Escape") setShowFolderInput(false);
                }}
                placeholder={newFolderParentId ? "Subfolder name" : "Folder name"}
                autoFocus
                className="w-full text-sm border border-slate-300 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-brand-400"
              />
              <div className="flex gap-2 mt-1">
                <button onClick={handleCreateFolder} disabled={savingFolder || !newFolderName.trim()} className="text-xs text-brand-600 font-medium disabled:opacity-50">Create</button>
                <button onClick={() => setShowFolderInput(false)} className="text-xs text-slate-400">Cancel</button>
              </div>
            </div>
          )}
        </div>

        {/* Members panel */}
        <div className="border-t border-slate-100 px-3 py-3 overflow-y-auto max-h-64">
          <MembersPanel projectId={projectId} canManage={canUpload} />
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Toolbar */}
        <div className="flex items-center gap-2 px-5 py-3 border-b border-slate-200 bg-white">
          <p className="text-sm text-slate-500 flex-1">
            {selectedFolderId
              ? folders.find((f) => f.id === selectedFolderId)?.name ?? "Folder"
              : "All Files"}
            <span className="ml-2 text-slate-300">({files.length} file{files.length !== 1 ? "s" : ""})</span>
          </p>
          {canUpload && folders.length === 0 && templates.length > 0 && (
            <button
              onClick={() => setShowTemplateModal(true)}
              className="px-3 py-1.5 text-sm text-brand-700 border border-brand-300 rounded-lg hover:bg-brand-50"
            >Apply Template</button>
          )}
          {canUpload && (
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
          {canUpload && (
            <>
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
              >
                {uploading ? "Uploading…" : (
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
          <div className="px-5 py-2 bg-red-50 border-b border-red-100 text-sm text-red-600">{error}</div>
        )}

        {/* File table */}
        <div className="flex-1 overflow-y-auto">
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
              {canUpload && <p className="text-xs text-slate-300 mt-1">Click Upload to add files</p>}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                <tr>
                  {["Name", "Type", "Size", "Status", "Uploaded", ""].map((h) => (
                    <th key={h} className={`text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide ${h === "" ? "w-24" : ""}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {files.map((file) => (
                  <tr key={file.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <svg className="w-4 h-4 text-slate-300 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                        </svg>
                        <span className="font-medium text-slate-800 max-w-xs truncate">{file.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-400 text-xs">{file.mimeType ?? "—"}</td>
                    <td className="px-4 py-3 text-slate-500">{formatBytes(file.sizeBytes)}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_BADGE[file.status] ?? "bg-slate-100 text-slate-600"}`}>
                        {file.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-400 text-xs">
                      {file.uploadedAt ? new Date(file.uploadedAt).toLocaleDateString() : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3 justify-end">
                        {file.status === "AVAILABLE" && (
                          <button onClick={() => handleDownload(file)} className="text-xs text-brand-600 hover:underline">
                            Download
                          </button>
                        )}
                        {canUpload && (
                          <button onClick={() => handleDeleteFile(file)} className="text-xs text-red-400 hover:text-red-600">
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Apply template modal */}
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
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <div className="flex justify-end gap-3">
              <button onClick={() => setShowTemplateModal(false)} className="px-4 py-2 text-sm text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50">Cancel</button>
              <button
                onClick={handleApplyTemplate}
                disabled={!selectedTemplate || applyingTemplate}
                className="px-4 py-2 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
              >{applyingTemplate ? "Applying…" : "Apply"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
