import { useEffect, useState } from 'react';
import { Copy, Plus, Trash2, Edit3, LogOut, Sparkles } from 'lucide-react';
import type { IdTemplate } from '../types/template';
import { api } from '../lib/api';
import { TemplateCanvasEditor } from './TemplateCanvasEditor';

interface Props {
  onLogout: () => void;
}

export function AdminDashboard({ onLogout }: Props) {
  const [templates, setTemplates] = useState<IdTemplate[]>([]);
  const [editing, setEditing] = useState<IdTemplate | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const tplRes = await api.getTemplates();
      setTemplates(tplRes.templates);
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
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Admin Template Designer</h1>
          <p className="text-sm text-slate-500">
            Design and publish front & back ID templates for teachers.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <LogOut className="h-4 w-4" />
          Back to Teacher Workspace
        </button>
      </header>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading templates...
        </div>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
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
      )}
    </div>
  );
}
