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

function normalizeStr(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip accents (Ñ -> N)
    .replace(/[_\-.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeFileName(fileName: string): string {
  const base = fileName.replace(/\.[^/.]+$/, '');
  return normalizeStr(base);
}

interface SearchableStudent {
  id: string;
  lrn: string;
  displayName: string;
  lastFirstMi: string;
  lastFirstExtMi: string;
  lastFirst: string;
  lastFirstFullMi: string;
  firstMiLast: string;
}

export function buildSearchableStudents(students: StudentRecord[]): SearchableStudent[] {
  return students.map((s) => {
    const mi = s.middleName ? s.middleName.charAt(0) : '';
    const last = normalizeStr(s.lastName);
    const first = normalizeStr(s.firstName);
    const midFull = normalizeStr(s.middleName);
    const ext = normalizeStr(s.extName);
    const miNorm = normalizeStr(mi);

    return {
      id: s.id,
      lrn: s.lrn.replace(/\D/g, ''),
      displayName: formatStudentDisplayName(s),
      lastFirstMi: [last, first, miNorm].filter(Boolean).join(' '),
      lastFirstExtMi: [last, first, ext, miNorm].filter(Boolean).join(' '),
      lastFirst: [last, first, ext].filter(Boolean).join(' '),
      lastFirstFullMi: [last, first, midFull, ext].filter(Boolean).join(' '),
      firstMiLast: [first, miNorm, last, ext].filter(Boolean).join(' '),
    };
  });
}

export function matchFileNameToStudents(
  fileName: string,
  searchable: SearchableStudent[],
  fuse: Fuse<SearchableStudent>
): {
  matchedStudentId: string | null;
  matchScore: number;
  candidates: Array<{ studentId: string; label: string; score: number }>;
} {
  const baseName = fileName.replace(/\.[^/.]+$/, '');
  const digitsOnly = baseName.replace(/\D/g, '');
  const normalized = normalizeFileName(fileName);

  // 1. Exact LRN match in filename
  if (digitsOnly.length >= 10) {
    const exactLrn = searchable.find((s) => s.lrn && (digitsOnly.includes(s.lrn) || s.lrn === digitsOnly));
    if (exactLrn) {
      return {
        matchedStudentId: exactLrn.id,
        matchScore: 1,
        candidates: [{ studentId: exactLrn.id, label: exactLrn.displayName, score: 1 }],
      };
    }
  }

  // 2. Exact normalized match on "LAST NAME, FIRST NAME M.I." (and variants)
  const exactName = searchable.find(
    (s) =>
      normalized === s.lastFirstMi ||
      normalized === s.lastFirstExtMi ||
      normalized === s.lastFirst ||
      normalized === s.lastFirstFullMi ||
      normalized === s.firstMiLast
  );
  if (exactName) {
    return {
      matchedStudentId: exactName.id,
      matchScore: 1,
      candidates: [{ studentId: exactName.id, label: exactName.displayName, score: 1 }],
    };
  }

  // 3. Fuzzy match via Fuse.js
  const hits = fuse.search(normalized).slice(0, 4);
  const candidates = hits.map((h) => ({
    studentId: h.item.id,
    label: h.item.displayName,
    score: Math.max(0, Number((1 - (h.score ?? 1)).toFixed(2))),
  }));

  const best = candidates[0];
  return {
    matchedStudentId: best && best.score >= 0.45 ? best.studentId : null,
    matchScore: best?.score ?? 0,
    candidates,
  };
}

export function createStudentFuse(searchable: SearchableStudent[]): Fuse<SearchableStudent> {
  return new Fuse(searchable, {
    keys: [
      { name: 'lastFirstMi', weight: 2.0 },
      { name: 'lastFirstExtMi', weight: 1.8 },
      { name: 'lastFirst', weight: 1.5 },
      { name: 'lastFirstFullMi', weight: 1.2 },
      { name: 'firstMiLast', weight: 1.0 },
      { name: 'lrn', weight: 1.5 },
    ],
    includeScore: true,
    threshold: 0.55,
    ignoreLocation: true,
  });
}

export async function matchPhotosToStudents(
  files: File[],
  students: StudentRecord[],
  onProgress?: (done: number, total: number) => void
): Promise<PhotoFileItem[]> {
  const searchable = buildSearchableStudents(students);
  const fuse = createStudentFuse(searchable);

  const results: PhotoFileItem[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const dataUrl = await compressPhotoToDataUrl(file);
    const match = matchFileNameToStudents(file.name, searchable, fuse);

    results.push({
      id: crypto.randomUUID(),
      fileName: file.name,
      ...match,
      dataUrl,
    });

    onProgress?.(i + 1, files.length);
  }

  return results;
}
