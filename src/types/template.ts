export type CardOrientation = 'portrait' | 'landscape';

export type StudentFieldKey =
  | 'full_name'
  | 'last_name'
  | 'first_name'
  | 'middle_name'
  | 'lrn'
  | 'grade_level'
  | 'section'
  | 'grade_section'
  | 'birthdate'
  | 'sex'
  | 'guardian_name'
  | 'address'
  | 'contact_number'
  | 'school_year';

export const STUDENT_FIELD_LABELS: Record<StudentFieldKey, string> = {
  full_name: 'Full Name (First M. Last)',
  last_name: 'Last Name',
  first_name: 'First Name',
  middle_name: 'Middle Name',
  lrn: 'LRN (12-digit)',
  grade_level: 'Grade Level',
  section: 'Section',
  grade_section: 'Grade & Section',
  birthdate: 'Birthdate',
  sex: 'Sex',
  guardian_name: 'Parent / Guardian',
  address: 'Address',
  contact_number: 'Emergency Contact',
  school_year: 'School Year',
};

export interface BaseElement {
  id: string;
  name: string;
  x: number; // mm from left
  y: number; // mm from top
  width: number; // mm
  height: number; // mm
  rotation?: number; // degrees
  opacity?: number; // 0..1
}

export interface RectElement extends BaseElement {
  type: 'rect';
  fill: string;
  stroke?: string;
  strokeWidth?: number; // mm
  cornerRadius?: number; // mm
}

export interface TextElement extends BaseElement {
  type: 'text';
  text: string;
  fontSizePt: number;
  fontFamily: string;
  fontStyle: 'normal' | 'bold' | 'italic' | 'bold italic';
  fill: string;
  align: 'left' | 'center' | 'right';
  binding?: StudentFieldKey;
}

export interface ImageElement extends BaseElement {
  type: 'image';
  r2Key?: string;
  src?: string; // data URL or static asset path
  cornerRadius?: number; // mm
  stroke?: string;
  strokeWidth?: number; // mm
  isPhotoSlot?: boolean; // true = replaced by matched student photo
}

export interface QrElement extends BaseElement {
  type: 'qrcode';
  binding: 'lrn' | 'full_name';
  fgColor: string;
  bgColor: string;
}

export type TemplateElement = RectElement | TextElement | ImageElement | QrElement;

export interface CardSideData {
  backgroundColor: string;
  elements: TemplateElement[];
}

export interface IdTemplate {
  id: string;
  name: string;
  description: string;
  orientation: CardOrientation;
  widthMm: number;
  heightMm: number;
  front: CardSideData;
  back: CardSideData;
  isSample?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SessionCode {
  code: string;
  label: string;
  schoolYear: string;
  isActive: boolean;
  expiresAt: string | null;
  createdAt: string;
}
