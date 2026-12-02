import { PDFDocument, degrees, rgb } from 'pdf-lib';
import type { IdTemplate } from '../types/template';
import type { StudentRecord } from '../types/student';
import { renderCardSideToCanvas } from './cardRenderer';

const MM_TO_PT = 72 / 25.4; // 2.83464567

export interface PdfExportOptions {
  showFoldLine: boolean;
  showCropMarks: boolean;
  mirrorImage: boolean;
  dpi?: number;
  onProgress?: (done: number, total: number) => void;
}

function canvasToPngBytes(canvas: HTMLCanvasElement, mirror: boolean): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    let target = canvas;
    if (mirror) {
      const mirrored = document.createElement('canvas');
      mirrored.width = canvas.width;
      mirrored.height = canvas.height;
      const mctx = mirrored.getContext('2d');
      if (mctx) {
        mctx.translate(mirrored.width, 0);
        mctx.scale(-1, 1);
        mctx.drawImage(canvas, 0, 0);
        target = mirrored;
      }
    }
    target.toBlob(async (blob) => {
      if (!blob) return reject(new Error('Failed to encode card PNG'));
      const buf = await blob.arrayBuffer();
      resolve(new Uint8Array(buf));
    }, 'image/png');
  });
}

/**
 * Generates an A4 PDF with 5 folded double-sided IDs per page:
 * - Portrait ID (54×86 mm) -> Landscape A4 (297×210 mm): 5 columns across, Front on top, Back rotated 180° below center fold (y = 105 mm).
 * - Landscape ID (86×54 mm) -> Portrait A4 (210×297 mm): 5 rows down, Front on left, Back on right of center fold (x = 105 mm).
 */
export async function generateFoldedA4Pdf(
  template: IdTemplate,
  students: StudentRecord[],
  options: PdfExportOptions
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const dpi = options.dpi ?? 300;
  const isPortraitId = template.orientation === 'portrait';

  const pageWidthMm = isPortraitId ? 297 : 210;
  const pageHeightMm = isPortraitId ? 210 : 297;
  const pageWidthPt = pageWidthMm * MM_TO_PT;
  const pageHeightPt = pageHeightMm * MM_TO_PT;

  const cardW = template.widthMm;
  const cardH = template.heightMm;

  const cardsPerPage = 5;
  const totalPages = Math.ceil(students.length / cardsPerPage);

  for (let p = 0; p < totalPages; p++) {
    const page = pdfDoc.addPage([pageWidthPt, pageHeightPt]);
    const slice = students.slice(p * cardsPerPage, (p + 1) * cardsPerPage);

    if (isPortraitId) {
      // Landscape A4: 5 columns of 54mm = 270mm -> 13.5mm left/right margin
      const startX = (pageWidthMm - cardsPerPage * cardW) / 2;
      const foldY = pageHeightMm / 2; // 105 mm

      for (let i = 0; i < slice.length; i++) {
        const student = slice[i];
        const globalIdx = p * cardsPerPage + i;
        const xMm = startX + i * cardW;

        const frontCanvas = await renderCardSideToCanvas(template, 'front', student, dpi);
        const backCanvas = await renderCardSideToCanvas(template, 'back', student, dpi);
        const [frontPng, backPng] = await Promise.all([
          canvasToPngBytes(frontCanvas, options.mirrorImage),
          canvasToPngBytes(backCanvas, options.mirrorImage),
        ]);

        const frontImg = await pdfDoc.embedPng(frontPng);
        const backImg = await pdfDoc.embedPng(backPng);

        // Front: top half, just above fold line (PDF y=0 is bottom, so top half starts at foldY)
        page.drawImage(frontImg, {
          x: xMm * MM_TO_PT,
          y: foldY * MM_TO_PT,
          width: cardW * MM_TO_PT,
          height: cardH * MM_TO_PT,
        });

        // Back: bottom half, rotated 180 deg around its top-right so it mirrors across foldY
        page.drawImage(backImg, {
          x: (xMm + cardW) * MM_TO_PT,
          y: foldY * MM_TO_PT,
          width: cardW * MM_TO_PT,
          height: cardH * MM_TO_PT,
          rotate: degrees(180),
        });

        options.onProgress?.(globalIdx + 1, students.length);
      }

      if (options.showFoldLine) {
        page.drawLine({
          start: { x: 4 * MM_TO_PT, y: foldY * MM_TO_PT },
          end: { x: (pageWidthMm - 4) * MM_TO_PT, y: foldY * MM_TO_PT },
          thickness: 0.6,
          color: rgb(0.35, 0.45, 0.65),
          dashArray: [4, 3],
        });
      }

      if (options.showCropMarks) {
        const markColor = rgb(0.4, 0.4, 0.4);
        // Vertical cut lines in top & bottom margins
        for (let i = 0; i <= slice.length; i++) {
          const cx = (startX + i * cardW) * MM_TO_PT;
          page.drawLine({
            start: { x: cx, y: (pageHeightMm - 16) * MM_TO_PT },
            end: { x: cx, y: (pageHeightMm - 5) * MM_TO_PT },
            thickness: 0.4,
            color: markColor,
          });
          page.drawLine({
            start: { x: cx, y: 5 * MM_TO_PT },
            end: { x: cx, y: 16 * MM_TO_PT },
            thickness: 0.4,
            color: markColor,
          });
        }
        // Horizontal outer edge cut ticks
        const topEdge = (foldY + cardH) * MM_TO_PT;
        const botEdge = (foldY - cardH) * MM_TO_PT;
        [topEdge, botEdge].forEach((cy) => {
          page.drawLine({ start: { x: 4 * MM_TO_PT, y: cy }, end: { x: 11 * MM_TO_PT, y: cy }, thickness: 0.4, color: markColor });
          page.drawLine({
            start: { x: (pageWidthMm - 11) * MM_TO_PT, y: cy },
            end: { x: (pageWidthMm - 4) * MM_TO_PT, y: cy },
            thickness: 0.4,
            color: markColor,
          });
        });
      }
    } else {
      // Portrait A4: 5 rows of 54mm = 270mm -> 13.5mm top/bottom margin
      const startYTop = (pageHeightMm - cardsPerPage * cardH) / 2;
      const foldX = pageWidthMm / 2; // 105 mm

      for (let i = 0; i < slice.length; i++) {
        const student = slice[i];
        const globalIdx = p * cardsPerPage + i;
        // PDF y=0 is bottom
        const yBottomMm = pageHeightMm - startYTop - (i + 1) * cardH;

        const frontCanvas = await renderCardSideToCanvas(template, 'front', student, dpi);
        const backCanvas = await renderCardSideToCanvas(template, 'back', student, dpi);
        const [frontPng, backPng] = await Promise.all([
          canvasToPngBytes(frontCanvas, options.mirrorImage),
          canvasToPngBytes(backCanvas, options.mirrorImage),
        ]);

        const frontImg = await pdfDoc.embedPng(frontPng);
        const backImg = await pdfDoc.embedPng(backPng);

        // Front on left of foldX
        page.drawImage(frontImg, {
          x: (foldX - cardW) * MM_TO_PT,
          y: yBottomMm * MM_TO_PT,
          width: cardW * MM_TO_PT,
          height: cardH * MM_TO_PT,
        });

        // Back on right of foldX
        page.drawImage(backImg, {
          x: foldX * MM_TO_PT,
          y: yBottomMm * MM_TO_PT,
          width: cardW * MM_TO_PT,
          height: cardH * MM_TO_PT,
        });

        options.onProgress?.(globalIdx + 1, students.length);
      }

      if (options.showFoldLine) {
        page.drawLine({
          start: { x: foldX * MM_TO_PT, y: 4 * MM_TO_PT },
          end: { x: foldX * MM_TO_PT, y: (pageHeightMm - 4) * MM_TO_PT },
          thickness: 0.6,
          color: rgb(0.35, 0.45, 0.65),
          dashArray: [4, 3],
        });
      }

      if (options.showCropMarks) {
        const markColor = rgb(0.4, 0.4, 0.4);
        for (let i = 0; i <= slice.length; i++) {
          const cy = (pageHeightMm - startYTop - i * cardH) * MM_TO_PT;
          page.drawLine({ start: { x: 5 * MM_TO_PT, y: cy }, end: { x: 16 * MM_TO_PT, y: cy }, thickness: 0.4, color: markColor });
          page.drawLine({
            start: { x: (pageWidthMm - 16) * MM_TO_PT, y: cy },
            end: { x: (pageWidthMm - 5) * MM_TO_PT, y: cy },
            thickness: 0.4,
            color: markColor,
          });
        }
      }
    }
  }

  return pdfDoc.save();
}
