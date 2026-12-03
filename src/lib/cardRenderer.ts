import QRCode from 'qrcode';
import type {
  CardSideData,
  IdTemplate,
  ImageElement,
  QrElement,
  RectElement,
  StudentFieldKey,
  TextElement,
} from '../types/template';
import type { StudentRecord } from '../types/student';
import { formatStudentDisplayName } from './sf1Parser';

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadImage(url: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  const existing = imageCache.get(url);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
  imageCache.set(url, promise);
  return promise;
}

export function resolveStudentField(student: StudentRecord | null, key?: StudentFieldKey, fallback = ''): string {
  if (!key || !student) return fallback;
  switch (key) {
    case 'full_name':
      return formatStudentDisplayName(student);
    case 'last_name':
      return student.lastName;
    case 'first_name':
      return student.firstName;
    case 'middle_name':
      return student.middleName;
    case 'lrn':
      return student.lrn ? `LRN: ${student.lrn}` : '';
    case 'grade_level':
      return student.gradeLevel;
    case 'section':
      return student.section;
    case 'grade_section':
      return [student.gradeLevel ? `Grade ${student.gradeLevel.replace(/^grade\s*/i, '')}` : '', student.section]
        .filter(Boolean)
        .join(' - ');
    case 'birthdate':
      return student.birthdate;
    case 'sex':
      return student.sex;
    case 'guardian_name':
      return student.guardianName;
    case 'address':
      return student.address;
    case 'contact_number':
      return student.contactNumber;
    case 'school_year':
      return student.schoolYear ? `SY ${student.schoolYear}` : '';
    default:
      return fallback;
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

async function renderRect(ctx: CanvasRenderingContext2D, el: RectElement, pxPerMm: number) {
  const x = el.x * pxPerMm;
  const y = el.y * pxPerMm;
  const w = el.width * pxPerMm;
  const h = el.height * pxPerMm;
  const r = (el.cornerRadius ?? 0) * pxPerMm;

  drawRoundedRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = el.fill;
  ctx.fill();
  if (el.stroke && (el.strokeWidth ?? 0) > 0) {
    ctx.strokeStyle = el.stroke;
    ctx.lineWidth = (el.strokeWidth ?? 0.3) * pxPerMm;
    ctx.stroke();
  }
}

function renderText(
  ctx: CanvasRenderingContext2D,
  el: TextElement,
  student: StudentRecord | null,
  pxPerMm: number
) {
  const value = resolveStudentField(student, el.binding, el.text);
  if (!value) return;

  const x = el.x * pxPerMm;
  const y = el.y * pxPerMm;
  const w = el.width * pxPerMm;
  // 1 pt = 0.352778 mm
  const fontSizePx = el.fontSizePt * 0.352778 * pxPerMm;

  ctx.font = `${el.fontStyle === 'normal' ? '' : el.fontStyle + ' '}${fontSizePx}px ${el.fontFamily}, sans-serif`;
  ctx.fillStyle = el.fill;
  ctx.textBaseline = 'top';
  ctx.textAlign = el.align;

  const lines = wrapTextLines(ctx, value, w);
  const lineHeight = fontSizePx * 1.2;
  const anchorX = el.align === 'center' ? x + w / 2 : el.align === 'right' ? x + w : x;

  lines.forEach((line, idx) => {
    ctx.fillText(line, anchorX, y + idx * lineHeight, w);
  });
}

async function renderImage(
  ctx: CanvasRenderingContext2D,
  el: ImageElement,
  student: StudentRecord | null,
  pxPerMm: number
) {
  const x = el.x * pxPerMm;
  const y = el.y * pxPerMm;
  const w = el.width * pxPerMm;
  const h = el.height * pxPerMm;
  const r = (el.cornerRadius ?? 0) * pxPerMm;

  let src = el.src || '';
  if (el.isPhotoSlot) {
    src = student?.photoDataUrl || '';
  } else if (el.r2Key) {
    src = `/api/assets/${el.r2Key}`;
  }

  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, r);
  ctx.clip();

  if (src) {
    const img = await loadImage(src);
    if (img) {
      if (el.isPhotoSlot) {
        // Cover-crop so student photos never stretch
        const imgRatio = img.width / img.height;
        const boxRatio = w / h;
        let sx = 0, sy = 0, sw = img.width, sh = img.height;
        if (imgRatio > boxRatio) {
          sw = img.height * boxRatio;
          sx = (img.width - sw) / 2;
        } else {
          sh = img.width / boxRatio;
          sy = (img.height - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
      } else {
        ctx.drawImage(img, x, y, w, h);
      }
    }
  } else if (el.isPhotoSlot) {
    // Clean placeholder for missing photo
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#94A3B8';
    ctx.font = `${Math.max(10, w * 0.14)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PHOTO', x + w / 2, y + h / 2);
  }
  ctx.restore();

  if (el.stroke && (el.strokeWidth ?? 0) > 0) {
    drawRoundedRectPath(ctx, x, y, w, h, r);
    ctx.strokeStyle = el.stroke;
    ctx.lineWidth = (el.strokeWidth ?? 0.4) * pxPerMm;
    ctx.stroke();
  }
}

async function renderQr(
  ctx: CanvasRenderingContext2D,
  el: QrElement,
  student: StudentRecord | null,
  pxPerMm: number
) {
  const value =
    el.binding === 'full_name'
      ? resolveStudentField(student, 'full_name', 'SAMPLE LEARNER')
      : student
        ? student.lrn.trim() || formatStudentDisplayName(student) || 'NO-LRN'
        : '123456789012';

  const x = el.x * pxPerMm;
  const y = el.y * pxPerMm;
  const w = el.width * pxPerMm;
  const h = el.height * pxPerMm;

  const dataUrl = await QRCode.toDataURL(value, {
    width: Math.max(160, Math.round(Math.max(w, h))),
    margin: 1,
    color: { dark: el.fgColor || '#000000', light: el.bgColor || '#FFFFFF' },
  });
  const img = await loadImage(dataUrl);
  if (img) {
    ctx.drawImage(img, x, y, w, h);
  }
}

export async function renderCardSideToCanvas(
  template: IdTemplate,
  side: 'front' | 'back',
  student: StudentRecord | null,
  dpi = 300
): Promise<HTMLCanvasElement> {
  const pxPerMm = dpi / 25.4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(template.widthMm * pxPerMm);
  canvas.height = Math.round(template.heightMm * pxPerMm);

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to create 2D canvas context');

  const sideData: CardSideData = side === 'front' ? template.front : template.back;
  ctx.fillStyle = sideData.backgroundColor || '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const el of sideData.elements) {
    ctx.save();
    if (el.opacity !== undefined) ctx.globalAlpha = el.opacity;

    if (el.type === 'rect') {
      await renderRect(ctx, el, pxPerMm);
    } else if (el.type === 'text') {
      renderText(ctx, el, student, pxPerMm);
    } else if (el.type === 'image') {
      await renderImage(ctx, el, student, pxPerMm);
    } else if (el.type === 'qrcode') {
      await renderQr(ctx, el, student, pxPerMm);
    }
    ctx.restore();
  }

  return canvas;
}
