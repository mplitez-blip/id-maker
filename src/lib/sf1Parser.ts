import * as XLSX from 'xlsx';
import type { MappingField, Sf1ParseResult, StudentRecord } from '../types/student';

const SUFFIXES = new Set(['JR', 'JR.', 'SR', 'SR.', 'II', 'III', 'IV', 'V']);

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function guessField(header: string): MappingField {
  const n = normalizeHeader(header);
  if (n.includes('mother tongue') || n.includes('learning modality') || n.includes('remarks')) {
    return 'ignore';
  }
  if (n.includes('lrn')) return 'lrn';
  if (
    n === 'name' ||
    n.includes('learner s name') ||
    n.includes('full name') ||
    n.includes('student name') ||
    (n.includes('last name') && n.includes('first name') && !n.includes('father') && !n.includes('mother'))
  ) {
    return 'fullName';
  }
  if (n.includes('father')) return 'fatherName';
  if (n.includes('mother') && !n.includes('tongue')) return 'motherName';
  if (n.includes('guardian') || n === 'guardian name') {
    if (n.includes('relationship') || n.includes('contact')) {
      return n.includes('contact') ? 'contactNumber' : 'ignore';
    }
    return 'guardianName';
  }
  if (n.includes('contact') || n.includes('phone') || n.includes('mobile') || n.includes('cel')) {
    return 'contactNumber';
  }
  if (n.includes('last name') || n.includes('surname')) return 'lastName';
  if (n.includes('first name') || n.includes('given name')) return 'firstName';
  if (n.includes('middle name') || n === 'mi' || n.includes('middle initial')) return 'middleName';
  if (n.includes('ext') || n.includes('suffix')) return 'extName';
  if (n.includes('grade') || n.includes('year level')) return 'gradeLevel';
  if (n.includes('section')) return 'section';
  if (n.includes('birth') || n.includes('dob')) return 'birthdate';
  if (n === 'sex' || n === 'gender' || n.startsWith('sex ')) return 'sex';
  if (
    n.includes('address') ||
    n.includes('house') ||
    n.includes('street') ||
    n.includes('purok') ||
    n.includes('barangay') ||
    n.includes('municipality') ||
    n.includes('province')
  ) {
    return 'address';
  }
  return 'ignore';
}

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') {
    return String(val);
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(val).replace(/\s+/g, ' ').trim();
}

function tryParseExcelDate(raw: string): string {
  if (!raw) return '';
  const num = Number(raw);
  if (!Number.isNaN(num) && num > 10000 && num < 80000) {
    const parsed = XLSX.SSF.parse_date_code(num);
    if (parsed) {
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${m}-${d}`;
    }
  }
  return raw;
}

function cleanDash(val: string): string {
  const trimmed = val.trim();
  return trimmed === '-' || trimmed === '--' ? '' : trimmed;
}

function extractSuffix(tokens: string[]): { tokens: string[]; extName: string } {
  const copy = [...tokens];
  // Strip trailing dash if present (e.g. "KIM JOSEPH SR -")
  while (copy.length > 0 && cleanDash(copy[copy.length - 1]) === '') {
    copy.pop();
  }
  let extName = '';
  if (copy.length > 1 && SUFFIXES.has(copy[copy.length - 1].toUpperCase())) {
    extName = copy.pop() || '';
  }
  return { tokens: copy, extName };
}

export function splitDepEdFullName(fullName: string): {
  lastName: string;
  firstName: string;
  middleName: string;
  extName: string;
} {
  const cleaned = fullName.replace(/\s+/g, ' ').trim();
  if (!cleaned) return { lastName: '', firstName: '', middleName: '', extName: '' };

  if (cleaned.includes(',')) {
    const rawParts = cleaned.split(',').map((p) => cleanDash(p));
    // Format A (3+ parts): "LASTNAME, FIRSTNAME [EXT], MIDDLENAME" (DepEd LIS SF1 standard)
    if (rawParts.length >= 3) {
      const lastName = rawParts[0] || '';
      const firstTokens = (rawParts[1] || '').split(/\s+/).filter(Boolean);
      const { tokens: cleanFirstTokens, extName } = extractSuffix(firstTokens);
      const middleName = cleanDash(rawParts[2] || '');
      return {
        lastName,
        firstName: cleanFirstTokens.join(' '),
        middleName,
        extName,
      };
    }

    // Format B (2 parts): "LASTNAME, FIRSTNAME [MIDDLENAME] [EXT]"
    const lastName = rawParts[0] || '';
    const restTokens = (rawParts[1] || '').split(/\s+/).filter(Boolean);
    const { tokens: noExtTokens, extName } = extractSuffix(restTokens);
    let middleName = '';
    if (noExtTokens.length > 1) {
      middleName = cleanDash(noExtTokens.pop() || '');
    }
    return {
      lastName,
      firstName: noExtTokens.join(' '),
      middleName,
      extName,
    };
  }

  // Format C: "FIRSTNAME MIDDLENAME LASTNAME"
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length === 1) return { lastName: tokens[0], firstName: '', middleName: '', extName: '' };
  if (tokens.length === 2) return { firstName: tokens[0], lastName: tokens[1], middleName: '', extName: '' };
  return {
    firstName: tokens[0],
    middleName: cleanDash(tokens.slice(1, -1).join(' ')),
    lastName: tokens[tokens.length - 1],
    extName: '',
  };
}

function formatPersonNameDisplay(raw: string): string {
  const cleaned = raw.replace(/,+\s*$/, '').trim();
  if (!cleaned) return '';
  if (!cleaned.includes(',')) return cleaned;
  const parts = splitDepEdFullName(cleaned);
  const mi = parts.middleName ? `${parts.middleName.charAt(0).toUpperCase()}.` : '';
  return [parts.firstName, mi, parts.lastName, parts.extName]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findMetadataValueAfterLabel(rowStrings: string[], labelRegex: RegExp): string {
  for (let i = 0; i < rowStrings.length; i++) {
    if (labelRegex.test(rowStrings[i])) {
      for (let j = i + 1; j < rowStrings.length; j++) {
        if (rowStrings[j]) return rowStrings[j];
      }
    }
  }
  return '';
}

function looksLikeSubHeaderRow(rowStrings: string[]): boolean {
  const joined = rowStrings.join(' ').toLowerCase();
  return (
    joined.includes('barangay') ||
    joined.includes('municipality') ||
    joined.includes("father's name") ||
    joined.includes("mother's maiden name") ||
    joined.includes('relationship')
  );
}

export async function parseSf1Workbook(file: File): Promise<Sf1ParseResult> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

  let detectedSchoolYear = '';
  let detectedGrade = '';
  let detectedSection = '';
  let headerRowIdx = 0;

  // Scan top 25 rows for SF1 metadata & main header row
  const scanLimit = Math.min(matrix.length, 25);
  for (let r = 0; r < scanLimit; r++) {
    const rowStrings = (matrix[r] || []).map(formatCellValue);
    const joined = rowStrings.join(' | ');

    if (!detectedSchoolYear) {
      const syVal = findMetadataValueAfterLabel(rowStrings, /^school\s*year/i);
      const syMatch = (syVal || joined).match(/(\d{4}\s*-\s*\d{4})/);
      if (syMatch) detectedSchoolYear = syMatch[1].replace(/\s+/g, '');
    }
    if (!detectedGrade) {
      const grVal = findMetadataValueAfterLabel(rowStrings, /^grade\s*level/i);
      if (grVal) {
        detectedGrade = grVal;
      } else {
        const grMatch = joined.match(/Grade\s*(?:Level)?\s*[:\-]?\s*([A-Za-z0-9 ]{1,15})/i);
        if (grMatch) detectedGrade = grMatch[1].split('|')[0].trim();
      }
    }
    if (!detectedSection) {
      const secVal = findMetadataValueAfterLabel(rowStrings, /^section/i);
      if (secVal) {
        detectedSection = secVal;
      } else {
        const secMatch = joined.match(/Section\s*[:\-]?\s*([A-Za-z0-9\s-]{2,25})/i);
        if (secMatch) detectedSection = secMatch[1].split('|')[0].trim();
      }
    }

    const hasLrn = rowStrings.some((c) => normalizeHeader(c) === 'lrn' || normalizeHeader(c).includes('lrn'));
    const hasName = rowStrings.some((c) => {
      const n = normalizeHeader(c);
      return n === 'name' || n.startsWith('name ') || n.includes('learner') || n.includes('full name');
    });
    if (hasLrn || hasName) {
      headerRowIdx = r;
      break;
    }
  }

  const mainRow = (matrix[headerRowIdx] || []).map(formatCellValue);
  const nextRow = (matrix[headerRowIdx + 1] || []).map(formatCellValue);
  const hasSubHeader = looksLikeSubHeaderRow(nextRow);
  const dataStartIdx = hasSubHeader ? headerRowIdx + 2 : headerRowIdx + 1;

  // Build merged headers across mainRow + optional sub-header row
  const colCount = Math.max(mainRow.length, hasSubHeader ? nextRow.length : 0);
  let activeGroup = '';
  const rawHeaders: string[] = [];

  for (let i = 0; i < colCount; i++) {
    const mainCell = mainRow[i] || '';
    const subCell = hasSubHeader ? nextRow[i] || '' : '';

    if (mainCell) {
      activeGroup = mainCell;
    }

    if (subCell) {
      const groupPrefix = activeGroup && activeGroup !== subCell ? `${activeGroup} - ` : '';
      rawHeaders.push(`${groupPrefix}${subCell}`);
    } else if (mainCell) {
      rawHeaders.push(mainCell);
    } else {
      rawHeaders.push('');
    }
  }

  // Keep only columns that actually have a header (skip empty merged-cell spacer columns)
  const activeColumns: Array<{ colIdx: number; header: string }> = [];
  const seen = new Map<string, number>();

  rawHeaders.forEach((h, idx) => {
    if (!h) return;
    const count = seen.get(h) ?? 0;
    seen.set(h, count + 1);
    const uniqueHeader = count === 0 ? h : `${h} (${count + 1})`;
    activeColumns.push({ colIdx: idx, header: uniqueHeader });
  });

  const headers = activeColumns.map((c) => c.header);

  const rows: Record<string, string>[] = [];
  for (let r = dataStartIdx; r < matrix.length; r++) {
    const rawRow = matrix[r] || [];
    const rawRowStrings = rawRow.map(formatCellValue);
    const fullLineLower = rawRowStrings.join(' ').toLowerCase();

    // Stop immediately at SF1 footer / legend / combined summary section
    if (
      fullLineLower.includes('combined') ||
      fullLineLower.includes('list and code of indicators') ||
      fullLineLower.includes('generated thru lis')
    ) {
      break;
    }

    // Skip Total Male / Total Female subtotal rows (handles any male/female count)
    if (
      fullLineLower.includes('total male') ||
      fullLineLower.includes('total female') ||
      fullLineLower.includes('<===')
    ) {
      continue;
    }

    const obj: Record<string, string> = {};
    let nonEmptyCount = 0;
    activeColumns.forEach(({ colIdx, header }) => {
      const val = formatCellValue(rawRow[colIdx]);
      if (val) nonEmptyCount++;
      obj[header] = val;
    });

    if (nonEmptyCount < 2) continue;
    rows.push(obj);
  }

  const columnMap: Record<string, MappingField> = {};
  headers.forEach((h) => {
    columnMap[h] = guessField(h);
  });

  return {
    headers,
    rows,
    detectedSchoolYear: detectedSchoolYear || '2026-2027',
    detectedGrade,
    detectedSection,
    columnMap,
  };
}

export function buildStudentsFromSf1(
  parseResult: Sf1ParseResult,
  columnMap: Record<string, MappingField>,
  defaults: { schoolYear: string; gradeLevel: string; section: string }
): StudentRecord[] {
  return parseResult.rows
    .map((row): StudentRecord | null => {
      let lrn = '';
      let fullName = '';
      let lastName = '';
      let firstName = '';
      let middleName = '';
      let extName = '';
      let gradeLevel = defaults.gradeLevel;
      let section = defaults.section;
      let birthdate = '';
      let sex = '';
      let guardianName = '';
      let fatherName = '';
      let motherName = '';
      const addressParts: string[] = [];
      let contactNumber = '';

      for (const [col, field] of Object.entries(columnMap)) {
        const val = cleanDash(row[col] ?? '');
        if (!val || field === 'ignore') continue;
        switch (field) {
          case 'lrn':
            lrn = val.replace(/\D/g, '') || val;
            break;
          case 'fullName':
            fullName = val;
            break;
          case 'lastName':
            lastName = val;
            break;
          case 'firstName':
            firstName = val;
            break;
          case 'middleName':
            middleName = val;
            break;
          case 'extName':
            extName = val;
            break;
          case 'gradeLevel':
            gradeLevel = val;
            break;
          case 'section':
            section = val;
            break;
          case 'birthdate':
            birthdate = tryParseExcelDate(val);
            break;
          case 'sex':
            sex = val;
            break;
          case 'guardianName':
            guardianName = formatPersonNameDisplay(val);
            break;
          case 'fatherName':
            fatherName = formatPersonNameDisplay(val);
            break;
          case 'motherName':
            motherName = formatPersonNameDisplay(val);
            break;
          case 'address':
            addressParts.push(val);
            break;
          case 'contactNumber':
            contactNumber = val;
            break;
        }
      }

      if (fullName && (!lastName || !firstName)) {
        const split = splitDepEdFullName(fullName);
        lastName = lastName || split.lastName;
        firstName = firstName || split.firstName;
        middleName = middleName || split.middleName;
        extName = extName || split.extName;
      }

      if (!lastName && !firstName && !lrn) return null;

      // Prefer explicit Guardian; fall back to Father or Mother
      const resolvedGuardian = guardianName || fatherName || motherName;

      return {
        id: crypto.randomUUID(),
        lrn,
        lastName,
        firstName,
        middleName,
        extName,
        gradeLevel,
        section,
        birthdate,
        sex,
        guardianName: resolvedGuardian,
        address: addressParts.join(', '),
        contactNumber,
        schoolYear: defaults.schoolYear,
      };
    })
    .filter((s): s is StudentRecord => s !== null);
}

export function formatStudentDisplayName(s: StudentRecord): string {
  const mi = s.middleName ? `${s.middleName.charAt(0).toUpperCase()}.` : '';
  const parts = [s.firstName, mi, s.lastName, s.extName].filter(Boolean);
  return parts.join(' ').replace(/\s+/g, ' ').trim() || 'Unnamed Student';
}
