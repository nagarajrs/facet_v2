"use client";

import { useEffect, useState, useCallback } from "react";
import Header from "@/components/layout/Header";
import api from "@/lib/api";

// ── Types ─────────────────────────────────────────────────────────────────────

interface FolderNode {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  children: FolderNode[];
}

interface Template {
  id: string;
  name: string;
  description: string | null;
  tenantId: string | null;
  tenantName: string | null;
  createdAt: string;
}

interface TemplateDetail extends Template {
  folderTree: FolderNode[];
}

// ── Folder tree renderer ──────────────────────────────────────────────────────

function FolderTreeNode({
  node,
  depth,
  templateId,
  onUpdate,
}: {
  node: FolderNode;
  depth: number;
  templateId: string;
  onUpdate: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(node.name);
  const [addingChild, setAddingChild] = useState(false);
  const [childName, setChildName] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleRename() {
    if (!newName.trim() || newName.trim() === node.name) { setRenaming(false); return; }
    setSaving(true);
    try {
      await api.put(`/templates/${templateId}/folders/${node.id}`, { name: newName.trim() });
      onUpdate();
    } catch { /* keep modal open on error */ }
    setSaving(false);
    setRenaming(false);
  }

  async function handleAddChild() {
    if (!childName.trim()) return;
    setSaving(true);
    try {
      await api.post(`/templates/${templateId}/folders`, {
        name: childName.trim(),
        parentId: node.id,
        sortOrder: node.children.length,
      });
      setChildName("");
      setAddingChild(false);
      onUpdate();
    } catch { /* keep form open */ }
    setSaving(false);
  }

  async function handleDelete() {
    if (!confirm(`Delete "${node.name}" and all its subfolders?`)) return;
    try {
      await api.delete(`/templates/${templateId}/folders/${node.id}`);
      onUpdate();
    } catch { /* ignore */ }
  }

  return (
    <div style={{ marginLeft: depth * 20 }} className="mt-1">
      <div className="flex items-center gap-2 group py-0.5">
        <svg className="w-4 h-4 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
          <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
        </svg>
        {renaming ? (
          <div className="flex items-center gap-1 flex-1">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleRename(); if (e.key === "Escape") setRenaming(false); }}
              autoFocus
              className="text-sm border border-brand-400 rounded px-1.5 py-0.5 w-40"
            />
            <button onClick={handleRename} disabled={saving} className="text-xs text-brand-600 font-medium">Save</button>
            <button onClick={() => setRenaming(false)} className="text-xs text-surface-400">Cancel</button>
          </div>
        ) : (
          <span className="text-sm text-surface-800 flex-1">{node.name}</span>
        )}
        {!renaming && (
          <div className="hidden group-hover:flex items-center gap-1">
            <button
              onClick={() => setAddingChild(true)}
              className="text-xs text-brand-600 hover:underline"
              title="Add subfolder"
            >+ folder</button>
            <button onClick={() => { setNewName(node.name); setRenaming(true); }} className="text-xs text-surface-500 hover:text-surface-800">Rename</button>
            <button onClick={handleDelete} className="text-xs text-red-500 hover:text-red-700">Delete</button>
          </div>
        )}
      </div>

      {addingChild && (
        <div className="flex items-center gap-2 mt-1" style={{ marginLeft: 20 }}>
          <input
            value={childName}
            onChange={(e) => setChildName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleAddChild(); if (e.key === "Escape") setAddingChild(false); }}
            placeholder="Subfolder name"
            autoFocus
            className="text-sm border border-surface-300 rounded px-2 py-1 w-40"
          />
          <button onClick={handleAddChild} disabled={saving} className="text-xs text-brand-600 font-medium">Add</button>
          <button onClick={() => setAddingChild(false)} className="text-xs text-surface-400">Cancel</button>
        </div>
      )}

      {node.children.map((child) => (
        <FolderTreeNode key={child.id} node={child} depth={depth + 1} templateId={templateId} onUpdate={onUpdate} />
      ))}
    </div>
  );
}

// ── Template detail panel ─────────────────────────────────────────────────────

function TemplateDetailPanel({
  template,
  onUpdate,
  onClose,
}: {
  template: TemplateDetail;
  onUpdate: () => void;
  onClose: () => void;
}) {
  const [rootFolderName, setRootFolderName] = useState("");
  const [addingRoot, setAddingRoot] = useState(false);
  const [saving, setSaving] = useState(false);

  async function addRootFolder() {
    if (!rootFolderName.trim()) return;
    setSaving(true);
    try {
      await api.post(`/templates/${template.id}/folders`, {
        name: rootFolderName.trim(),
        parentId: null,
        sortOrder: template.folderTree.length,
      });
      setRootFolderName("");
      setAddingRoot(false);
      onUpdate();
    } catch { /* keep form */ }
    setSaving(false);
  }

  return (
    <div className="flex flex-col h-full border-l border-surface-200 bg-white">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-surface-100">
        <div>
          <h3 className="font-semibold text-surface-900">{template.name}</h3>
          {template.tenantName && (
            <span className="text-xs text-surface-400">Tenant: {template.tenantName}</span>
          )}
          {!template.tenantId && (
            <span className="text-xs bg-brand-100 text-brand-700 rounded px-1.5 py-0.5 ml-1">Platform</span>
          )}
        </div>
        <button onClick={onClose} className="text-surface-400 hover:text-surface-700">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Description */}
      {template.description && (
        <p className="px-5 py-2 text-sm text-surface-500 border-b border-surface-100">{template.description}</p>
      )}

      {/* Folder tree */}
      <div className="flex-1 overflow-y-auto px-5 py-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-semibold text-surface-400 uppercase tracking-wide">Folder Structure</p>
          <button
            onClick={() => setAddingRoot(true)}
            className="text-xs text-brand-600 hover:underline font-medium"
          >+ Add folder</button>
        </div>

        {addingRoot && (
          <div className="flex items-center gap-2 mb-3">
            <input
              value={rootFolderName}
              onChange={(e) => setRootFolderName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") addRootFolder(); if (e.key === "Escape") setAddingRoot(false); }}
              placeholder="Folder name"
              autoFocus
              className="text-sm border border-surface-300 rounded px-2 py-1 w-40"
            />
            <button onClick={addRootFolder} disabled={saving} className="text-xs text-brand-600 font-medium">Add</button>
            <button onClick={() => setAddingRoot(false)} className="text-xs text-surface-400">Cancel</button>
          </div>
        )}

        {template.folderTree.length === 0 && !addingRoot && (
          <p className="text-sm text-surface-400 italic">No folders yet. Add one above.</p>
        )}

        {template.folderTree.map((node) => (
          <FolderTreeNode key={node.id} node={node} depth={0} templateId={template.id} onUpdate={onUpdate} />
        ))}
      </div>
    </div>
  );
}

// ── Create template modal ─────────────────────────────────────────────────────

function CreateTemplateModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await api.post("/templates", { name: name.trim(), description: description.trim() || null });
      onCreated();
      onClose();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })
        ?.response?.data?.error?.message;
      setError(msg ?? "Failed to create template.");
    }
    setSaving(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md mx-4 p-6">
        <h2 className="text-lg font-semibold text-surface-900 mb-4">New Platform Template</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-surface-700 mb-1">Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Standard Architectural"
              className="w-full border border-surface-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              required
              autoFocus
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-surface-700 mb-1">Description <span className="text-surface-400 font-normal">(optional)</span></label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="w-full border border-surface-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none"
            />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-1">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-surface-600 border border-surface-300 rounded-lg hover:bg-surface-50">Cancel</button>
            <button type="submit" disabled={saving || !name.trim()} className="px-4 py-2 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50">
              {saving ? "Creating..." : "Create Template"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function TemplatesPage() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<TemplateDetail | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const fetchTemplates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ success: boolean; data: Template[] }>("/templates");
      setTemplates(res.data.data);
    } catch {
      setError("Failed to load templates.");
    }
    setLoading(false);
  }, []);

  const fetchSelected = useCallback(async (id: string) => {
    try {
      const res = await api.get<{ success: boolean; data: TemplateDetail }>(`/templates/${id}`);
      setSelected(res.data.data);
    } catch { /* leave stale */ }
  }, []);

  useEffect(() => { fetchTemplates(); }, [fetchTemplates]);

  async function handleSelect(id: string) {
    await fetchSelected(id);
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Delete template "${name}"? This cannot be undone.`)) return;
    setDeleting(id);
    try {
      await api.delete(`/templates/${id}`);
      if (selected?.id === id) setSelected(null);
      await fetchTemplates();
    } catch { /* ignore */ }
    setDeleting(null);
  }

  async function handleDetailUpdate() {
    if (selected) await fetchSelected(selected.id);
    await fetchTemplates();
  }

  return (
    <div className="flex flex-col h-screen">
      <Header title="Templates" />

      <div className="flex flex-1 overflow-hidden">
        {/* Template list */}
        <div className={`flex flex-col ${selected ? "hidden lg:flex lg:w-96" : "flex-1"} border-r border-surface-200 bg-white transition-all`}>
          {/* Toolbar */}
          <div className="flex items-center justify-between px-5 py-3 border-b border-surface-100">
            <p className="text-sm text-surface-500">{templates.length} template{templates.length !== 1 ? "s" : ""}</p>
            <button
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              New Template
            </button>
          </div>

          {/* List body */}
          <div className="flex-1 overflow-y-auto divide-y divide-surface-100">
            {loading && (
              <div className="flex items-center justify-center py-16">
                <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
              </div>
            )}
            {!loading && error && <p className="text-sm text-red-600 px-5 py-4">{error}</p>}
            {!loading && !error && templates.length === 0 && (
              <div className="px-5 py-12 text-center">
                <svg className="w-10 h-10 text-surface-300 mx-auto mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                </svg>
                <p className="text-sm text-surface-400">No templates yet.</p>
                <p className="text-xs text-surface-300 mt-1">Create a platform template to get started.</p>
              </div>
            )}
            {!loading && templates.map((t) => (
              <button
                key={t.id}
                onClick={() => handleSelect(t.id)}
                className={`w-full text-left px-5 py-4 hover:bg-surface-50 transition group ${selected?.id === t.id ? "bg-brand-50 border-l-2 border-brand-600" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-surface-900 truncate">{t.name}</p>
                    {t.description && <p className="text-xs text-surface-400 mt-0.5 truncate">{t.description}</p>}
                    <div className="flex items-center gap-2 mt-1">
                      {t.tenantId ? (
                        <span className="text-xs bg-surface-100 text-surface-600 rounded px-1.5 py-0.5">
                          {t.tenantName ?? "Tenant"}
                        </span>
                      ) : (
                        <span className="text-xs bg-brand-100 text-brand-700 rounded px-1.5 py-0.5">Platform</span>
                      )}
                      <span className="text-xs text-surface-300">
                        {new Date(t.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDelete(t.id, t.name); }}
                    disabled={deleting === t.id}
                    className="opacity-0 group-hover:opacity-100 p-1 text-red-400 hover:text-red-600 transition rounded"
                    title="Delete template"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Detail panel */}
        {selected && (
          <div className="flex-1 overflow-y-auto">
            <TemplateDetailPanel
              template={selected}
              onUpdate={handleDetailUpdate}
              onClose={() => setSelected(null)}
            />
          </div>
        )}

        {!selected && (
          <div className="flex-1 flex items-center justify-center bg-surface-50">
            <div className="text-center">
              <svg className="w-12 h-12 text-surface-200 mx-auto mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
              </svg>
              <p className="text-sm text-surface-400">Select a template to edit its folder structure</p>
            </div>
          </div>
        )}
      </div>

      {showCreate && (
        <CreateTemplateModal onClose={() => setShowCreate(false)} onCreated={fetchTemplates} />
      )}
    </div>
  );
}
