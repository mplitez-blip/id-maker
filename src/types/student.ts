export interface StudentRecord {
  id: string;
  lrn: string;
  lastName: string;
  firstName: string;
  middleName: string;
  extName: string;
  gradeLevel: string;
  section: string;
  birthdate: string;
  sex: string;
  guardianName: string;
  address: string;
  contactNumber: string;
  schoolYear: string;
  /** In-memory / IndexedDB data URL for the matched & resized student photo */
  photoDataUrl?: string;
  /** Original filename of matched photo for display */
  photoFileName?: string;
  /** Match confidence 0..1 (1 = exact/manual) */
  matchScore?: number;
}

export type MappingField =
  | 'lrn'
  | 'fullName'
  | 'lastName'
  | 'firstName'
  | 'middleName'
  | 'extName'
  | 'gradeLevel'
  | 'section'
  | 'birthdate'
  | 'sex'
  | 'guardianName'
  | 'fatherName'
  | 'motherName'
  | 'address'
  | 'contactNumber'
  | 'ignore';

export interface Sf1ParseResult {
  headers: string[];
  rows: Record<string, string>[];
  detectedSchoolYear: string;
  detectedGrade: string;
  detectedSection: string;
  columnMap: Record<string, MappingField>;
}

export interface PhotoFileItem {
  id: string;
  fileName: string;
  dataUrl: string;
  matchedStudentId: string | null;
  matchScore: number;
  candidates: Array<{ studentId: string; label: string; score: number }>;
}
