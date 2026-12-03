import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  FolderUp,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  AlertTriangle,
  Settings,
  Eraser,
} from 'lucide-react';
import type { IdTemplate } from '../types/template';
import type { MappingField, PhotoFileItem, Sf1ParseResult, StudentRecord } from '../types/student';
import { api } from '../lib/api';
import {
  buildStudentsFromSf1,
  formatStudentDisplayName,
  parseSf1Workbook,
} from '../lib/sf1Parser';
import { extractFilesFromDrop, matchPhotosToStudents } from '../lib/photoMatcher';
import { IdPreviewPrintPanel } from './IdPreviewPrintPanel';
import { useBeforeUnload } from '../lib/useBeforeUnload';

interface Props {
  schoolYear?: string;
  onOpenAdmin: () => void;
}

const MAPPING_OPTIONS: Array<{ value: MappingField; label: string }> = [
  { value: 'ignore', label: '-- Ignore Column --' },
  { value: 'lrn', label: 'LRN (12-digit)' },
  { value: 'fullName', label: 'Full Name (Combined)' },
  { value: 'lastName', label: 'Last Name' },
  { value: 'firstName', label: 'First Name' },
  { value: 'middleName', label: 'Middle Name' },
  { value: 'extName', label: 'Suffix (Jr/III)' },
  { value: 'gradeLevel', label: 'Grade Level' },
  { value: 'section', label: 'Section' },
  { value: 'birthdate', label: 'Birthdate' },
  { value: 'sex', label: 'Sex' },
  { value: 'guardianName', label: 'Parent / Guardian' },
  { value: 'fatherName', label: "Father's Name" },
  { value: 'motherName', label: "Mother's Name" },
  { value: 'address', label: 'Address (Combined)' },
  { value: 'contactNumber', label: 'Contact Number' },
];

export function TeacherWorkspace({ schoolYear = '2026-2027', onOpenAdmin }: Props) {
  const [templates, setTemplates] = useState<IdTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [step, setStep] = useState<'students' | 'photos' | 'preview'>('students');

  // In-memory only (Zero-Retention)
  const [sf1Result, setSf1Result] = useState<Sf1ParseResult | null>(null);
  const [columnMap, setColumnMap] = useState<Record<string, MappingField>>({});
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [photos, setPhotos] = useState<PhotoFileItem[]>([]);
  const [matchingBusy, setMatchingBusy] = useState(false);

  // Manual student modal (<dialog> per Modern Web Guidance)
  const dialogRef = useRef<HTMLDialogElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [manualForm, setManualForm] = useState<Omit<StudentRecord, 'id'>>({
    lrn: '',
    lastName: '',
    firstName: '',
    middleName: '',
    extName: '',
    gradeLevel: '',
    section: '',
    birthdate: '',
    sex: '',
    guardianName: '',
    address: '',
    contactNumber: '',
    schoolYear,
  });

  useEffect(() => {
    api.getTemplates().then((res) => {
      setTemplates(res.templates);
      if (res.templates.length > 0) {
        setSelectedTemplateId(res.templates[0].id);
      }
    });
  }, []);

  const hasUnsavedWork = students.length > 0 || photos.length > 0 || sf1Result !== null;
  useBeforeUnload(hasUnsavedWork);

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null;

  const handleExcelFile = async (file: File) => {
    const parsed = await parseSf1Workbook(file);
    setSf1Result(parsed);
    setColumnMap(parsed.columnMap);
  };

  const applySf1Import = () => {
    if (!sf1Result) return;
    const imported = buildStudentsFromSf1(sf1Result, columnMap, {
      schoolYear: sf1Result.detectedSchoolYear || schoolYear,
      gradeLevel: sf1Result.detectedGrade,
      section: sf1Result.detectedSection,
    });
    setStudents((prev) => [...prev, ...imported]);
    setSf1Result(null);
  };

  const handlePhotoFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setMatchingBusy(true);
    try {
      const matched = await matchPhotosToStudents(files, students);
      setPhotos((prev) => [...prev, ...matched]);
      // Apply high-confidence auto-matches immediately
      setStudents((prevStudents) =>
        prevStudents.map((st) => {
          const hit = matched.find((m) => m.matchedStudentId === st.id);
          if (!hit) return st;
          return {
            ...st,
            photoDataUrl: hit.dataUrl,
            photoFileName: hit.fileName,
            matchScore: hit.matchScore,
          };
        })
      );
    } finally {
      setMatchingBusy(false);
    }
  };

  const reassignPhoto = (photoId: string, newStudentId: string | null) => {
    const photo = photos.find((p) => p.id === photoId);
    if (!photo) return;

    setPhotos((prev) =>
      prev.map((p) =>
        p.id === photoId ? { ...p, matchedStudentId: newStudentId, matchScore: newStudentId ? 1 : 0 } : p
      )
    );

    setStudents((prev) =>
      prev.map((st) => {
        if (st.photoFileName === photo.fileName && st.id !== newStudentId) {
          return { ...st, photoDataUrl: undefined, photoFileName: undefined, matchScore: undefined };
        }
        if (st.id === newStudentId) {
          return { ...st, photoDataUrl: photo.dataUrl, photoFileName: photo.fileName, matchScore: 1 };
        }
        return st;
      })
    );
  };

  const handleAddManualStudent = (e: React.FormEvent) => {
    e.preventDefault();
    setStudents((prev) => [...prev, { id: crypto.randomUUID(), ...manualForm }]);
    setManualForm({
      lrn: '',
      lastName: '',
      firstName: '',
      middleName: '',
      extName: '',
      gradeLevel: manualForm.gradeLevel,
      section: manualForm.section,
      birthdate: '',
      sex: '',
      guardianName: '',
      address: '',
      contactNumber: '',
      schoolYear,
    });
    dialogRef.current?.close();
  };

  const handleClearData = () => {
    setStudents([]);
    setPhotos([]);
    setSf1Result(null);
    setStep('students');
  };

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      {/* Header */}
      <header className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold text-slate-900">DepEd Learner ID Maker</h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              Zero-Retention (Browser Only)
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Learner records & photos stay strictly in your browser and are never uploaded.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedTemplateId}
            onChange={(e) => setSelectedTemplateId(e.target.value)}
            aria-label="Select ID Template"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                Template: {t.name}
              </option>
            ))}
          </select>
          {(students.length > 0 || photos.length > 0) && (
            <button
              type="button"
              onClick={handleClearData}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <Eraser className="h-3.5 w-3.5" />
              Clear Data
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Settings className="h-3.5 w-3.5" />
            Admin Designer
          </button>
        </div>
      </header>

      {/* Stepper Tabs */}
      <nav className="mb-5 grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs">
        <button
          type="button"
          onClick={() => setStep('students')}
          className={`rounded-lg py-2 text-xs font-bold transition ${
            step === 'students' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          1. SF1 Roster ({students.length})
        </button>
        <button
          type="button"
          onClick={() => setStep('photos')}
          className={`rounded-lg py-2 text-xs font-bold transition ${
            step === 'photos' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          2. Match Photos ({photos.length})
        </button>
        <button
          type="button"
          onClick={() => setStep('preview')}
          className={`rounded-lg py-2 text-xs font-bold transition ${
            step === 'preview' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          3. Preview & 5-up A4 PDF
        </button>
      </nav>

      {/* Step 1: SF1 Excel & Manual Roster */}
      {step === 'students' && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Drag & Drop SF1 */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) void handleExcelFile(file);
              }}
              onClick={() => excelInputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/40 p-6 text-center transition hover:bg-blue-50 md:col-span-2"
            >
              <FileSpreadsheet className="h-8 w-8 text-blue-700" />
              <p className="text-sm font-semibold text-slate-900">
                Drag & drop DepEd School Form 1 (SF1) Excel here
              </p>
              <p className="text-xs text-slate-500">
                Supports .xlsx, .xls, .csv • Parsed locally in your browser
              </p>
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleExcelFile(file);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>

            {/* Manual Add Student Card */}
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs">
              <UserPlus className="h-8 w-8 text-emerald-600" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Add Learner Manually</p>
                <p className="text-xs text-slate-500">For late enrollees or single-ID reprints</p>
              </div>
              <button
                type="button"
                onClick={() => dialogRef.current?.showModal()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Plus className="h-4 w-4" />
                Add Learner Form
              </button>
            </div>
          </div>

          {/* Column Mapping Confirmation */}
          {sf1Result && (
            <div className="rounded-xl border border-blue-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Confirm SF1 Column Mapping ({sf1Result.rows.length} rows detected)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Detected Grade: {sf1Result.detectedGrade || '—'} • Section:{' '}
                    {sf1Result.detectedSection || '—'} • SY: {sf1Result.detectedSchoolYear}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSf1Result(null)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={applySf1Import}
                    className="rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    Import {sf1Result.rows.length} Learners
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                {sf1Result.headers.map((header) => (
                  <label
                    key={header}
                    className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs"
                  >
                    <span className="truncate font-semibold text-slate-700" title={header}>
                      {header}
                    </span>
                    <select
                      value={columnMap[header] ?? 'ignore'}
                      onChange={(e) =>
                        setColumnMap((prev) => ({
                          ...prev,
                          [header]: e.target.value as MappingField,
                        }))
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    >
                      {MAPPING_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Imported Students Table */}
          {students.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <h3 className="text-sm font-bold text-slate-900">Loaded Learners ({students.length})</h3>
                <button
                  type="button"
                  onClick={() => setStep('photos')}
                  className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Next: Upload Photos →
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 uppercase">
                    <tr>
                      <th className="px-3 py-2">LRN</th>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Grade & Sec</th>
                      <th className="px-3 py-2">Guardian & Contact</th>
                      <th className="px-3 py-2">Photo</th>
                      <th className="px-3 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {students.map((st) => (
                      <tr key={st.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono">{st.lrn || '—'}</td>
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          {formatStudentDisplayName(st)}
                        </td>
                        <td className="px-3 py-2">
                          {st.gradeLevel} {st.section && `- ${st.section}`}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {st.guardianName} {st.contactNumber && `(${st.contactNumber})`}
                        </td>
                        <td className="px-3 py-2">
                          {st.photoDataUrl ? (
                            <img
                              src={st.photoDataUrl}
                              alt=""
                              className="h-8 w-8 rounded object-cover ring-1 ring-slate-200"
                            />
                          ) : (
                            <span className="text-slate-400">None</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => setStudents((prev) => prev.filter((x) => x.id !== st.id))}
                            className="text-red-500 hover:text-red-700"
                            title="Remove learner"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 2: Photo Folder Drag-and-Drop & Fuzzy Matching */}
      {step === 'photos' && (
        <div className="flex flex-col gap-5">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={async (e) => {
              e.preventDefault();
              const files = await extractFilesFromDrop(e.dataTransfer);
              await handlePhotoFiles(files);
            }}
            onClick={() => folderInputRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-emerald-400 bg-emerald-50/40 p-8 text-center transition hover:bg-emerald-50"
          >
            <FolderUp className="h-9 w-9 text-emerald-700" />
            <p className="text-sm font-semibold text-slate-900">
              {matchingBusy
                ? 'Resizing & fuzzy matching photos...'
                : 'Drag & drop your Learner Photos folder (or click to select folder)'}
            </p>
            <p className="text-xs text-slate-500">
              Filenames like <code>LAST NAME, FIRST NAME M.I..jpg</code> (e.g.{' '}
              <code>BAJON, PRINCE KENNETH R..jpg</code>) or LRN are auto-matched to your SF1 roster.
            </p>
            <input
              ref={folderInputRef}
              type="file"
              multiple
              accept="image/*"
              {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
              onChange={async (e) => {
                const files = Array.from(e.target.files || []);
                await handlePhotoFiles(files);
                e.target.value = '';
              }}
              className="hidden"
            />
          </div>

          {photos.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Photo Match Review ({photos.length} photos)
                </h3>
                <button
                  type="button"
                  onClick={() => setStep('preview')}
                  className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Next: Preview & Print →
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {photos.map((photo) => {
                  const highConfidence = photo.matchScore >= 0.75;
                  return (
                    <div
                      key={photo.id}
                      className={`flex items-center gap-3 rounded-lg border p-2.5 ${
                        photo.matchedStudentId
                          ? highConfidence
                            ? 'border-emerald-200 bg-emerald-50/30'
                            : 'border-amber-200 bg-amber-50/30'
                          : 'border-red-200 bg-red-50/30'
                      }`}
                    >
                      <img
                        src={photo.dataUrl}
                        alt={photo.fileName}
                        className="h-14 w-12 shrink-0 rounded object-cover ring-1 ring-slate-200"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          {photo.matchedStudentId ? (
                            highConfidence ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                            )
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600" />
                          )}
                          <span className="truncate text-xs font-medium text-slate-700">
                            {photo.fileName}
                          </span>
                        </div>
                        <select
                          value={photo.matchedStudentId ?? ''}
                          onChange={(e) => reassignPhoto(photo.id, e.target.value || null)}
                          className="mt-1.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="">-- Unmatched --</option>
                          {students.map((st) => (
                            <option key={st.id} value={st.id}>
                              {formatStudentDisplayName(st)} ({st.lrn || 'No LRN'})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 3: Preview & 5-up Folded A4 PDF Export */}
      {step === 'preview' && (
        <>
          {!selectedTemplate ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No template selected.
            </div>
          ) : students.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Add at least one learner in Step 1 to preview and export PDFs.
            </div>
          ) : (
            <IdPreviewPrintPanel template={selectedTemplate} students={students} />
          )}
        </>
      )}

      {/* Native <dialog> Manual Student Form */}
      <dialog
        ref={dialogRef}
        aria-labelledby="manual-student-title"
        className="m-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <h2 id="manual-student-title" className="mb-4 text-base font-bold text-slate-900">
          Add Learner Manually
        </h2>
        <form onSubmit={handleAddManualStudent} className="grid grid-cols-2 gap-3 text-xs">
          <label className="col-span-2">
            LRN (12-digit)
            <input
              type="text"
              value={manualForm.lrn}
              onChange={(e) => setManualForm({ ...manualForm, lrn: e.target.value })}
              autoFocus
              className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </label>
          <label>
            First Name *
            <input
              type="text"
              required
              value={manualForm.firstName}
              onChange={(e) => setManualForm({ ...manualForm, firstName: e.target.value })}
              className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </label>
          <label>
            Last Name *
            <input
              type="text"
              required
              value={manualForm.lastName}
              onChange={(e) => setManualForm({ ...manualForm, lastName: e.target.value })}
              className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </label>
          <label>
            Middle Name
            <input
              type="text"
              value={manualForm.middleName}
              onChange={(e) => setManualForm({ ...manualForm, middleName: e.target.value })}
              className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </label>
          <label>
            Birthdate
            <input
              type="date"
              value={manualForm.birthdate}
              onChange={(e) => setManualForm({ ...manualForm, birthdate: e.target.value })}
              className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </label>
          <label>
            Grade Level
            <input
              type="text"
              placeholder="e.g. Grade 7"
              value={manualForm.gradeLevel}
              onChange={(e) => setManualForm({ ...manualForm, gradeLevel: e.target.value })}
              className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </label>
          <label>
            Section
            <input
              type="text"
              placeholder="e.g. Rizal"
              value={manualForm.section}
              onChange={(e) => setManualForm({ ...manualForm, section: e.target.value })}
              className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </label>
          <label>
            Parent / Guardian
            <input
              type="text"
              value={manualForm.guardianName}
              onChange={(e) => setManualForm({ ...manualForm, guardianName: e.target.value })}
              className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </label>
          <label>
            Emergency Contact
            <input
              type="text"
              value={manualForm.contactNumber}
              onChange={(e) => setManualForm({ ...manualForm, contactNumber: e.target.value })}
              className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </label>
          <label className="col-span-2">
            Address
            <input
              type="text"
              value={manualForm.address}
              onChange={(e) => setManualForm({ ...manualForm, address: e.target.value })}
              className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </label>

          <div className="col-span-2 mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-lg border border-slate-300 px-4 py-1.5 font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-700 px-4 py-1.5 font-semibold text-white hover:bg-emerald-800"
            >
              Add Learner
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
