import React, { useEffect, useState } from 'react';
import { Copy, KeyRound, Plus, Power, Trash2, Edit3, LogOut, Sparkles } from 'lucide-react';
import type { IdTemplate, SessionCode } from '../types/template';
import { api } from '../lib/api';
import { TemplateCanvasEditor } from './TemplateCanvasEditor';

interface Props {
  onLogout: () => void;
}

export function AdminDashboard({ onLogout }: Props) {
  const [templates, setTemplates] = useState<IdTemplate[]>([]);
  const [codes, setCodes] = useState<SessionCode[]>([]);
  const [editing, setEditing] = useState<IdTemplate | null>(null);
  const [loading, setLoading] = useState(true);

  // New session code form
  const [newLabel, setNewLabel] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newSy, setNewSy] = useState('2026-2027');

  const loadData = async () => {
    setLoading(true);
    try {
      const [tplRes, codeRes] = await Promise.all([api.getTemplates(), api.getSessionCodes()]);
      setTemplates(tplRes.templates);
      setCodes(codeRes.codes);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleClone = (tpl: IdTemplate) => {
    setEditing({
      ...structuredClone(tpl),
      id: `tpl-${crypto.randomUUID().slice(0, 8)}`,
      name: `${tpl.name} (Copy)`,
      isSample: false,
    });
  };

  const handleSaveTemplate = async (tpl: IdTemplate) => {
    await api.saveTemplate(tpl);
    setEditing(null);
    await loadData();
  };

  const handleDeleteTemplate = async (id: string) => {
    if (!confirm('Delete this template?')) return;
    await api.deleteTemplate(id);
    await loadData();
  };

  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.createSessionCode({
      code: newCode.trim() || undefined,
      label: newLabel.trim() || 'Teacher Session',
      schoolYear: newSy.trim() || '2026-2027',
    });
    setNewCode('');
    setNewLabel('');
    await loadData();
  };

  if (editing) {
    return (
      <div className="mx-auto max-w-7xl p-4 sm:p-6">
        <TemplateCanvasEditor
          template={editing}
          onSave={handleSaveTemplate}
          onCancel={() => setEditing(null)}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Admin Console</h1>
          <p className="text-sm text-slate-500">
            Design ID templates (front & back) and issue teacher session codes.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </header>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading templates and session codes...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Templates List */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">ID Templates</h2>
              <button
                type="button"
                onClick={() =>
                  setEditing({
                    id: `tpl-${crypto.randomUUID().slice(0, 8)}`,
                    name: 'New School ID Template',
                    description: 'Custom DepEd ID layout',
                    orientation: 'portrait',
                    widthMm: 54,
                    heightMm: 86,
                    isSample: false,
                    front: { backgroundColor: '#FFFFFF', elements: [] },
                    back: { backgroundColor: '#F8FAFC', elements: [] },
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Blank Template
              </button>
            </div>

            <div className="flex flex-col gap-3">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3.5 hover:border-blue-300"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{tpl.name}</span>
                      {tpl.isSample && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          <Sparkles className="h-3 w-3" />
                          Sample
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {tpl.orientation === 'portrait' ? 'Portrait 54×86 mm' : 'Landscape 86×54 mm'} •{' '}
                      {tpl.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleClone(tpl)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Clone
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(tpl)}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    {!tpl.isSample && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTemplate(tpl.id)}
                        className="rounded-md border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                        title="Delete Template"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Teacher Session Codes */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
            <div className="mb-4 flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900">Teacher Session Codes</h2>
            </div>
            <p className="mb-4 text-xs text-slate-500">
              Teachers enter a session code to load templates—no accounts or student data stored on the server.
            </p>

            <form onSubmit={handleCreateCode} className="mb-4 flex flex-col gap-2 rounded-lg bg-slate-50 p-3">
              <input
                type="text"
                placeholder="Label (e.g. Grade 7 Advisers)"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                required
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Code (auto if blank)"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs uppercase"
                />
                <input
                  type="text"
                  placeholder="School Year"
                  value={newSy}
                  onChange={(e) => setNewSy(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Issue Session Code
              </button>
            </form>

            <div className="flex flex-col gap-2">
              {codes.map((sc) => (
                <div
                  key={sc.code}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-900">
                        {sc.code}
                      </code>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          sc.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {sc.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {sc.label} • SY {sc.schoolYear}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title={sc.isActive ? 'Disable Code' : 'Enable Code'}
                      onClick={() => api.toggleSessionCode(sc.code, !sc.isActive).then(loadData)}
                      className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                    >
                      <Power className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete Code"
                      onClick={() => api.deleteSessionCode(sc.code).then(loadData)}
                      className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
