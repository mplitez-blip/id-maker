import Fuse from 'fuse.js';
import type { PhotoFileItem, StudentRecord } from '../types/student';
import { formatStudentDisplayName } from './sf1Parser';

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'bmp']);

function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return IMAGE_EXTENSIONS.has(ext);
}

/** Recursively extract image files from DragEvent DataTransferItems (supports folders) */
export async function extractFilesFromDrop(dataTransfer: DataTransfer): Promise<File[]> {
  const files: File[] = [];
  const items = Array.from(dataTransfer.items || []);

  async function traverseEntry(entry: FileSystemEntry): Promise<void> {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => {
        (entry as FileSystemFileEntry).file(resolve, reject);
      });
      if (isImageFile(file)) files.push(file);
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      const readAll = async (): Promise<FileSystemEntry[]> => {
        const all: FileSystemEntry[] = [];
        while (true) {
          const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
            reader.readEntries(resolve, reject);
          });
          if (batch.length === 0) break;
          all.push(...batch);
        }
        return all;
      };
      const entries = await readAll();
      for (const child of entries) {
        await traverseEntry(child);
      }
    }
  }

  const entries = items
    .map((item) => item.webkitGetAsEntry?.())
    .filter((e): e is FileSystemEntry => Boolean(e));

  if (entries.length > 0) {
    for (const entry of entries) {
      await traverseEntry(entry);
    }
  } else {
    for (const f of Array.from(dataTransfer.files || [])) {
      if (isImageFile(f)) files.push(f);
    }
  }
  return files;
}

/** Resize & compress photo in-browser to max 720px (plenty for 300 DPI CR80) */
export async function compressPhotoToDataUrl(file: File, maxDim = 720): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const targetW = Math.max(1, Math.round(bitmap.width * scale));
  const targetH = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.drawImage(bitmap, 0, 0, targetW, targetH);
  bitmap.close();

  // WebP keeps file sizes tiny (~40-80 KB) while preserving crispness
  const webp = canvas.toDataURL('image/webp', 0.88);
  if (webp.startsWith('data:image/webp')) return webp;
  return canvas.toDataURL('image/jpeg', 0.88);
}

function normalizeForMatch(raw: string): string {
  return raw
    .replace(/\.[^/.]+$/, '') // strip extension
    .replace(/[_\-.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export async function matchPhotosToStudents(
  files: File[],
  students: StudentRecord[],
  onProgress?: (done: number, total: number) => void
): Promise<PhotoFileItem[]> {
  const searchable = students.map((s) => ({
    id: s.id,
    lrn: s.lrn.replace(/\D/g, ''),
    displayName: formatStudentDisplayName(s),
    firstLast: `${s.firstName} ${s.middleName} ${s.lastName}`.replace(/\s+/g, ' ').trim().toLowerCase(),
    lastFirst: `${s.lastName} ${s.firstName} ${s.middleName}`.replace(/\s+/g, ' ').trim().toLowerCase(),
  }));

  const fuse = new Fuse(searchable, {
    keys: ['firstLast', 'lastFirst', 'lrn'],
    includeScore: true,
    threshold: 0.55,
    ignoreLocation: true,
  });

  const results: PhotoFileItem[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const dataUrl = await compressPhotoToDataUrl(file);
    const baseName = file.name.replace(/\.[^/.]+$/, '');
    const digitsOnly = baseName.replace(/\D/g, '');
    const normalized = normalizeForMatch(file.name);

    // 1. Exact LRN match in filename
    let exactLrnMatch = digitsOnly.length >= 10
      ? searchable.find((s) => s.lrn && (digitsOnly.includes(s.lrn) || s.lrn === digitsOnly))
      : undefined;

    if (exactLrnMatch) {
      results.push({
        id: crypto.randomUUID(),
        fileName: file.name,
        dataUrl,
        matchedStudentId: exactLrnMatch.id,
        matchScore: 1,
        candidates: [{ studentId: exactLrnMatch.id, label: exactLrnMatch.displayName, score: 1 }],
      });
    } else {
      const hits = fuse.search(normalized).slice(0, 4);
      const candidates = hits.map((h) => ({
        studentId: h.item.id,
        label: h.item.displayName,
        score: Math.max(0, Number((1 - (h.score ?? 1)).toFixed(2))),
      }));

      const best = candidates[0];
      results.push({
        id: crypto.randomUUID(),
        fileName: file.name,
        dataUrl,
        matchedStudentId: best && best.score >= 0.45 ? best.studentId : null,
        matchScore: best?.score ?? 0,
        candidates,
      });
    }

    onProgress?.(i + 1, files.length);
  }

  return results;
}
