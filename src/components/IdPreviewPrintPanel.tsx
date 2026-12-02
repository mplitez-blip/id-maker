import { useEffect, useState } from 'react';
import { Download, Grid, LayoutTemplate, Printer, Scissors } from 'lucide-react';
import type { IdTemplate } from '../types/template';
import type { StudentRecord } from '../types/student';
import { renderCardSideToCanvas } from '../lib/cardRenderer';
import { generateFoldedA4Pdf } from '../lib/pdfExporter';
import { formatStudentDisplayName } from '../lib/sf1Parser';

function CardPreviewThumb({
  template,
  student,
  side,
  rotated180 = false,
}: {
  template: IdTemplate;
  student: StudentRecord;
  side: 'front' | 'back';
  rotated180?: boolean;
}) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    renderCardSideToCanvas(template, side, student, 150).then((canvas) => {
      if (active) setDataUrl(canvas.toDataURL('image/png'));
    });
    return () => {
      active = false;
    };
  }, [template, student, side]);

  if (!dataUrl) {
    return (
      <div
        className="w-full animate-pulse bg-slate-100"
        style={{
          aspectRatio: `${template.widthMm} / ${template.heightMm}`,
        }}
      />
    );
  }

  return (
    <img
      src={dataUrl}
      alt={`${formatStudentDisplayName(student)} ${side}`}
      className={`block w-full ${rotated180 ? 'rotate-180' : ''}`}
    />
  );
}

interface Props {
  template: IdTemplate;
  students: StudentRecord[];
}

export function IdPreviewPrintPanel({ template, students }: Props) {
  const [viewMode, setViewMode] = useState<'sheet' | 'cards'>('sheet');
  const [showFoldLine, setShowFoldLine] = useState(true);
  const [showCropMarks, setShowCropMarks] = useState(true);
  const [mirrorImage, setMirrorImage] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(students.map((s) => s.id)));

  useEffect(() => {
    setSelectedIds(new Set(students.map((s) => s.id)));
  }, [students]);

  const targetStudents = students.filter((s) => selectedIds.has(s.id));
  const totalPages = Math.max(1, Math.ceil(targetStudents.length / 5));

  const pages: StudentRecord[][] = [];
  for (let i = 0; i < targetStudents.length; i += 5) {
    pages.push(targetStudents.slice(i, i + 5));
  }

  const toggleStudent = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExport = async (mode: 'download' | 'print') => {
    if (targetStudents.length === 0) return;
    setExporting(true);
    setProgress({ done: 0, total: targetStudents.length });
    try {
      const pdfBytes = await generateFoldedA4Pdf(template, targetStudents, {
        showFoldLine,
        showCropMarks,
        mirrorImage,
        dpi: 300,
        onProgress: (done, total) => setProgress({ done, total }),
      });

      const blob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);

      if (mode === 'download') {
        const a = document.createElement('a');
        a.href = url;
        a.download = `DepEd-IDs-${targetStudents.length}pcs-A4-5up.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      } else {
        const win = window.open(url, '_blank');
        if (win) {
          win.addEventListener('load', () => win.print(), { once: true });
        }
      }
    } finally {
      setExporting(false);
    }
  };

  const isPortrait = template.orientation === 'portrait';

  return (
    <div className="flex flex-col gap-5">
      {/* Print & Folding Settings Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Scissors className="h-4 w-4 text-blue-700" />
            <span>
              5 pcs per A4 Sheet ({isPortrait ? 'Landscape A4' : 'Portrait A4'} • {totalPages}{' '}
              {totalPages === 1 ? 'page' : 'pages'})
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Print at <strong>100% / Actual Size</strong>. Top row = Back (upside-down), Bottom row = Front.
            Fold along the center line, cut columns, and laminate.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('sheet')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                viewMode === 'sheet' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              <LayoutTemplate className="h-3.5 w-3.5" />
              A4 Sheet (5-up)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                viewMode === 'cards' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Grid className="h-3.5 w-3.5" />
              Select Cards ({targetStudents.length}/{students.length})
            </button>
          </div>

          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={showFoldLine}
              onChange={(e) => setShowFoldLine(e.target.checked)}
              className="rounded border-slate-300"
            />
            Fold Line
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={showCropMarks}
              onChange={(e) => setShowCropMarks(e.target.checked)}
              className="rounded border-slate-300"
            />
            Cut Grid
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={mirrorImage}
              onChange={(e) => setMirrorImage(e.target.checked)}
              className="rounded border-slate-300"
            />
            Mirror (PVC Transfer)
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={exporting || targetStudents.length === 0}
            onClick={() => handleExport('print')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            Print PDF
          </button>
          <button
            type="button"
            disabled={exporting || targetStudents.length === 0}
            onClick={() => handleExport('download')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {exporting
              ? `Generating (${progress.done}/${progress.total})...`
              : `Download A4 PDF (${targetStudents.length})`}
          </button>
        </div>
      </div>

      {/* A4 5-up Sheet Preview */}
      {viewMode === 'sheet' ? (
        <div className="flex flex-col gap-6">
          {pages.map((slice, pageIdx) => {
            const slots = Array.from({ length: 5 }, (_, idx) => slice[idx] ?? null);
            return (
              <div key={pageIdx} className="rounded-xl border border-slate-200 bg-slate-100 p-4 shadow-sm">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>
                    Page {pageIdx + 1} of {pages.length} ({isPortrait ? 'A4 Landscape 297×210 mm' : 'A4 Portrait 210×297 mm'})
                  </span>
                  <span>{slice.length} / 5 slots filled</span>
                </div>

                {isPortrait ? (
                  <div
                    className="mx-auto flex w-full max-w-4xl items-center justify-center bg-white p-4 shadow-md ring-1 ring-slate-300"
                    style={{ aspectRatio: '297 / 210' }}
                  >
                    <div
                      className={`grid w-[91%] grid-cols-5 ${
                        showCropMarks ? 'border border-slate-700' : ''
                      }`}
                    >
                      {/* TOP ROW: Back rotated 180 deg */}
                      {slots.map((st, idx) => (
                        <div
                          key={`back-${idx}`}
                          className={`${showCropMarks ? 'border-r border-slate-700 last:border-r-0' : ''} ${
                            showFoldLine ? 'border-b border-dashed border-blue-600' : ''
                          }`}
                        >
                          {st ? (
                            <CardPreviewThumb template={template} student={st} side="back" rotated180 />
                          ) : (
                            <div
                              className="bg-slate-50/60"
                              style={{ aspectRatio: `${template.widthMm} / ${template.heightMm}` }}
                            />
                          )}
                        </div>
                      ))}

                      {/* BOTTOM ROW: Front upright */}
                      {slots.map((st, idx) => (
                        <div
                          key={`front-${idx}`}
                          className={showCropMarks ? 'border-r border-slate-700 last:border-r-0' : ''}
                        >
                          {st ? (
                            <CardPreviewThumb template={template} student={st} side="front" />
                          ) : (
                            <div
                              className="bg-slate-50/60"
                              style={{ aspectRatio: `${template.widthMm} / ${template.heightMm}` }}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div
                    className="mx-auto flex w-full max-w-xl items-center justify-center bg-white p-4 shadow-md ring-1 ring-slate-300"
                    style={{ aspectRatio: '210 / 297' }}
                  >
                    <div
                      className={`grid w-[82%] grid-cols-2 ${
                        showCropMarks ? 'border border-slate-700' : ''
                      }`}
                    >
                      {slots.map((st, idx) => (
                        <div key={`row-${idx}`} className="contents">
                          <div
                            className={`${showCropMarks ? 'border-b border-slate-700' : ''} ${
                              showFoldLine ? 'border-r border-dashed border-blue-600' : ''
                            }`}
                          >
                            {st ? (
                              <CardPreviewThumb template={template} student={st} side="back" />
                            ) : (
                              <div
                                className="bg-slate-50/60"
                                style={{ aspectRatio: `${template.widthMm} / ${template.heightMm}` }}
                              />
                            )}
                          </div>
                          <div className={showCropMarks ? 'border-b border-slate-700' : ''}>
                            {st ? (
                              <CardPreviewThumb template={template} student={st} side="front" />
                            ) : (
                              <div
                                className="bg-slate-50/60"
                                style={{ aspectRatio: `${template.widthMm} / ${template.heightMm}` }}
                              />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* Individual Card Selection Grid */
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {students.map((student) => {
            const checked = selectedIds.has(student.id);
            return (
              <div
                key={student.id}
                className={`flex flex-col gap-2 rounded-xl border p-3 transition ${
                  checked ? 'border-blue-300 bg-white shadow-xs' : 'border-slate-200 bg-slate-50 opacity-60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleStudent(student.id)}
                      className="rounded border-slate-300"
                    />
                    <span className="truncate">{formatStudentDisplayName(student)}</span>
                  </label>
                  <span className="text-[11px] text-slate-500">{student.lrn || 'No LRN'}</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="mb-1 block text-[10px] font-semibold text-slate-400 uppercase">
                      Front
                    </span>
                    <div className="overflow-hidden rounded border border-slate-300">
                      <CardPreviewThumb template={template} student={student} side="front" />
                    </div>
                  </div>
                  <div>
                    <span className="mb-1 block text-[10px] font-semibold text-slate-400 uppercase">
                      Back
                    </span>
                    <div className="overflow-hidden rounded border border-slate-300">
                      <CardPreviewThumb template={template} student={student} side="back" />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
