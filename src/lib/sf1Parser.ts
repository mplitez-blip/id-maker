import * as XLSX from 'xlsx';
import type { MappingField, Sf1ParseResult, StudentRecord } from '../types/student';

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function guessField(header: string): MappingField {
  const n = normalizeHeader(header);
  if (n.includes('lrn')) return 'lrn';
  if (n === 'name' || n.includes('learner s name') || n.includes('full name') || n.includes('student name')) {
    return 'fullName';
  }
  if (n.includes('last name') || n.includes('surname')) return 'lastName';
  if (n.includes('first name') || n.includes('given name')) return 'firstName';
  if (n.includes('middle name') || n === 'mi' || n.includes('middle initial')) return 'middleName';
  if (n.includes('ext') || n.includes('suffix')) return 'extName';
  if (n.includes('grade') || n.includes('year level')) return 'gradeLevel';
  if (n.includes('section')) return 'section';
  if (n.includes('birth') || n.includes('dob')) return 'birthdate';
  if (n === 'sex' || n === 'gender') return 'sex';
  if (n.includes('guardian') || n.includes('parent') || n.includes('mother') || n.includes('father')) {
    return 'guardianName';
  }
  if (n.includes('address') || n.includes('barangay') || n.includes('municipality')) return 'address';
  if (n.includes('contact') || n.includes('phone') || n.includes('mobile') || n.includes('cel')) {
    return 'contactNumber';
  }
  return 'ignore';
}

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') {
    // Handle 12-digit LRNs that Excel might store as numbers
    return String(val);
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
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

export function splitDepEdFullName(fullName: string): {
  lastName: string;
  firstName: string;
  middleName: string;
  extName: string;
} {
  const cleaned = fullName.replace(/\s+/g, ' ').trim();
  if (!cleaned) return { lastName: '', firstName: '', middleName: '', extName: '' };

  // Format: "LASTNAME, FIRSTNAME MIDDLENAME"
  if (cleaned.includes(',')) {
    const [lastPart, restPart = ''] = cleaned.split(',', 2);
    const tokens = restPart.trim().split(/\s+/).filter(Boolean);
    const suffixes = new Set(['JR', 'JR.', 'SR', 'SR.', 'II', 'III', 'IV', 'V']);
    let extName = '';
    if (tokens.length > 1 && suffixes.has(tokens[tokens.length - 1].toUpperCase())) {
      extName = tokens.pop() || '';
    }
    let middleName = '';
    if (tokens.length > 1) {
      middleName = tokens.pop() || '';
    }
    return {
      lastName: lastPart.trim(),
      firstName: tokens.join(' '),
      middleName,
      extName,
    };
  }

  // Format: "FIRSTNAME MIDDLENAME LASTNAME"
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length === 1) return { lastName: tokens[0], firstName: '', middleName: '', extName: '' };
  if (tokens.length === 2) return { firstName: tokens[0], lastName: tokens[1], middleName: '', extName: '' };
  return {
    firstName: tokens[0],
    middleName: tokens.slice(1, -1).join(' '),
    lastName: tokens[tokens.length - 1],
    extName: '',
  };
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

  // Scan top 25 rows for SF1 metadata & header row
  const scanLimit = Math.min(matrix.length, 25);
  for (let r = 0; r < scanLimit; r++) {
    const rowStrings = (matrix[r] || []).map(formatCellValue);
    const joined = rowStrings.join(' | ');

    if (!detectedSchoolYear) {
      const syMatch = joined.match(/(\d{4}\s*-\s*\d{4})/);
      if (syMatch) detectedSchoolYear = syMatch[1].replace(/\s+/g, '');
    }
    if (!detectedGrade) {
      const grMatch = joined.match(/Grade\s*(?:Level)?\s*[:\-]?\s*([A-Za-z0-9]+)/i);
      if (grMatch) detectedGrade = grMatch[1];
    }
    if (!detectedSection) {
      const secMatch = joined.match(/Section\s*[:\-]?\s*([A-Za-z0-9\s-]{2,25})/i);
      if (secMatch) detectedSection = secMatch[1].split('|')[0].trim();
    }

    const hasLrn = rowStrings.some((c) => normalizeHeader(c).includes('lrn'));
    const hasName = rowStrings.some((c) => {
      const n = normalizeHeader(c);
      return n === 'name' || n.includes('learner') || n.includes('last name') || n.includes('full name');
    });
    if (hasLrn || hasName) {
      headerRowIdx = r;
      break;
    }
  }

  const rawHeaders = (matrix[headerRowIdx] || []).map((cell, idx) => {
    const val = formatCellValue(cell);
    return val || `Column ${idx + 1}`;
  });

  // Deduplicate header names
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((h) => {
    const count = seen.get(h) ?? 0;
    seen.set(h, count + 1);
    return count === 0 ? h : `${h} (${count + 1})`;
  });

  const rows: Record<string, string>[] = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const rawRow = matrix[r] || [];
    const obj: Record<string, string> = {};
    let nonEmptyCount = 0;
    headers.forEach((h, idx) => {
      const val = formatCellValue(rawRow[idx]);
      if (val) nonEmptyCount++;
      obj[h] = val;
    });

    // Skip empty rows and SF1 summary/total rows
    const rowJoined = Object.values(obj).join(' ').toLowerCase();
    if (nonEmptyCount < 2) continue;
    if (rowJoined.includes('total male') || rowJoined.includes('total female') || rowJoined.includes('combined')) {
      continue;
    }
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
      let address = '';
      let contactNumber = '';

      for (const [col, field] of Object.entries(columnMap)) {
        const val = (row[col] ?? '').trim();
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
            guardianName = val;
            break;
          case 'address':
            address = val;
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
        guardianName,
        address,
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
