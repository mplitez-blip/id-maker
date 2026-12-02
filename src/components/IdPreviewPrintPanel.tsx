import { useEffect, useState } from 'react';
import { Download, Printer, Scissors } from 'lucide-react';
import type { IdTemplate } from '../types/template';
import type { StudentRecord } from '../types/student';
import { renderCardSideToCanvas } from '../lib/cardRenderer';
import { generateFoldedA4Pdf } from '../lib/pdfExporter';
import { formatStudentDisplayName } from '../lib/sf1Parser';

function CardPreviewThumb({
  template,
  student,
  side,
}: {
  template: IdTemplate;
  student: StudentRecord;
  side: 'front' | 'back';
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
        className="animate-pulse rounded border border-slate-200 bg-slate-100"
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
      className="w-full rounded border border-slate-300 shadow-xs"
    />
  );
}

interface Props {
  template: IdTemplate;
  students: StudentRecord[];
}

export function IdPreviewPrintPanel({ template, students }: Props) {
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

  return (
    <div className="flex flex-col gap-5">
      {/* Print & Folding Settings Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Scissors className="h-4 w-4 text-blue-700" />
            <span>
              5 pcs per A4 Sheet ({template.orientation === 'portrait' ? 'Landscape A4' : 'Portrait A4'} •{' '}
              {totalPages} {totalPages === 1 ? 'page' : 'pages'})
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Print at <strong>100% / Actual Size</strong>. Fold the A4 sheet along the center dashed line,
            then make straight cuts to separate the 5 IDs for lamination.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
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
            Cut Marks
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

      {/* Card Preview Grid */}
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
                  <span className="mb-1 block text-[10px] font-semibold text-slate-400 uppercase">Front</span>
                  <CardPreviewThumb template={template} student={student} side="front" />
                </div>
                <div>
                  <span className="mb-1 block text-[10px] font-semibold text-slate-400 uppercase">Back</span>
                  <CardPreviewThumb template={template} student={student} side="back" />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
