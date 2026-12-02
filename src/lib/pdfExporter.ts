import { PDFDocument, rgb } from 'pdf-lib';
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

function canvasToPngBytes(
  canvas: HTMLCanvasElement,
  mirror: boolean,
  rotate180 = false
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    let target = canvas;
    if (mirror || rotate180) {
      const transformed = document.createElement('canvas');
      transformed.width = canvas.width;
      transformed.height = canvas.height;
      const tctx = transformed.getContext('2d');
      if (tctx) {
        tctx.translate(transformed.width / 2, transformed.height / 2);
        if (rotate180) tctx.rotate(Math.PI);
        if (mirror) tctx.scale(-1, 1);
        tctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
        target = transformed;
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
 * - Portrait ID (54×86 mm) -> Landscape A4 (297×210 mm):
 *   5 columns across; TOP row = Back (rotated 180°), BOTTOM row = Front (upright).
 * - Landscape ID (86×54 mm) -> Portrait A4 (210×297 mm):
 *   5 rows down; LEFT column = Back, RIGHT column = Front.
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
      const topY = foldY; // PDF y=0 is bottom, so top row sits at [foldY .. foldY + cardH]
      const bottomY = foldY - cardH; // bottom row sits at [foldY - cardH .. foldY]

      for (let i = 0; i < slice.length; i++) {
        const student = slice[i];
        const globalIdx = p * cardsPerPage + i;
        const xMm = startX + i * cardW;

        const frontCanvas = await renderCardSideToCanvas(template, 'front', student, dpi);
        const backCanvas = await renderCardSideToCanvas(template, 'back', student, dpi);
        const [frontPng, backPng] = await Promise.all([
          canvasToPngBytes(frontCanvas, options.mirrorImage, false),
          canvasToPngBytes(backCanvas, options.mirrorImage, true), // Top row Back is rotated 180°
        ]);

        const frontImg = await pdfDoc.embedPng(frontPng);
        const backImg = await pdfDoc.embedPng(backPng);

        // TOP ROW: Back (upside-down)
        page.drawImage(backImg, {
          x: xMm * MM_TO_PT,
          y: topY * MM_TO_PT,
          width: cardW * MM_TO_PT,
          height: cardH * MM_TO_PT,
        });

        // BOTTOM ROW: Front (upright)
        page.drawImage(frontImg, {
          x: xMm * MM_TO_PT,
          y: bottomY * MM_TO_PT,
          width: cardW * MM_TO_PT,
          height: cardH * MM_TO_PT,
        });

        options.onProgress?.(globalIdx + 1, students.length);
      }

      // Draw clean cut grid lines around the 5x2 layout (matching folded template grid)
      if (options.showCropMarks) {
        const gridColor = rgb(0.25, 0.3, 0.38);
        const totalGridW = cardsPerPage * cardW;
        const endX = startX + totalGridW;
        const gridTop = foldY + cardH;
        const gridBottom = foldY - cardH;

        // Outer top & bottom horizontal cut lines
        [gridTop, gridBottom].forEach((yMm) => {
          page.drawLine({
            start: { x: startX * MM_TO_PT, y: yMm * MM_TO_PT },
            end: { x: endX * MM_TO_PT, y: yMm * MM_TO_PT },
            thickness: 0.5,
            color: gridColor,
          });
        });

        // 6 vertical cut lines (outer edges + between 5 cards)
        for (let i = 0; i <= cardsPerPage; i++) {
          const cx = (startX + i * cardW) * MM_TO_PT;
          page.drawLine({
            start: { x: cx, y: gridBottom * MM_TO_PT },
            end: { x: cx, y: gridTop * MM_TO_PT },
            thickness: 0.5,
            color: gridColor,
          });
        }
      }

      if (options.showFoldLine) {
        const startXPt = startX * MM_TO_PT;
        const endXPt = (startX + cardsPerPage * cardW) * MM_TO_PT;
        page.drawLine({
          start: { x: startXPt, y: foldY * MM_TO_PT },
          end: { x: endXPt, y: foldY * MM_TO_PT },
          thickness: 0.6,
          color: rgb(0.2, 0.3, 0.45),
          dashArray: [4, 3],
        });
      }
    } else {
      // Portrait A4: 5 rows of 54mm = 270mm -> 13.5mm top/bottom margin
      const startYTop = (pageHeightMm - cardsPerPage * cardH) / 2;
      const foldX = pageWidthMm / 2; // 105 mm

      for (let i = 0; i < slice.length; i++) {
        const student = slice[i];
        const globalIdx = p * cardsPerPage + i;
        const yBottomMm = pageHeightMm - startYTop - (i + 1) * cardH;

        const frontCanvas = await renderCardSideToCanvas(template, 'front', student, dpi);
        const backCanvas = await renderCardSideToCanvas(template, 'back', student, dpi);
        const [frontPng, backPng] = await Promise.all([
          canvasToPngBytes(frontCanvas, options.mirrorImage, false),
          canvasToPngBytes(backCanvas, options.mirrorImage, false),
        ]);

        const frontImg = await pdfDoc.embedPng(frontPng);
        const backImg = await pdfDoc.embedPng(backPng);

        // Left: Back, Right: Front (fold down center x = foldX)
        page.drawImage(backImg, {
          x: (foldX - cardW) * MM_TO_PT,
          y: yBottomMm * MM_TO_PT,
          width: cardW * MM_TO_PT,
          height: cardH * MM_TO_PT,
        });

        page.drawImage(frontImg, {
          x: foldX * MM_TO_PT,
          y: yBottomMm * MM_TO_PT,
          width: cardW * MM_TO_PT,
          height: cardH * MM_TO_PT,
        });

        options.onProgress?.(globalIdx + 1, students.length);
      }

      if (options.showCropMarks) {
        const gridColor = rgb(0.25, 0.3, 0.38);
        const leftX = (foldX - cardW) * MM_TO_PT;
        const rightX = (foldX + cardW) * MM_TO_PT;
        const topY = (pageHeightMm - startYTop) * MM_TO_PT;
        const botY = (pageHeightMm - startYTop - cardsPerPage * cardH) * MM_TO_PT;

        [leftX, rightX].forEach((xPt) => {
          page.drawLine({
            start: { x: xPt, y: botY },
            end: { x: xPt, y: topY },
            thickness: 0.5,
            color: gridColor,
          });
        });

        for (let i = 0; i <= cardsPerPage; i++) {
          const cy = (pageHeightMm - startYTop - i * cardH) * MM_TO_PT;
          page.drawLine({
            start: { x: leftX, y: cy },
            end: { x: rightX, y: cy },
            thickness: 0.5,
            color: gridColor,
          });
        }
      }

      if (options.showFoldLine) {
        const topY = (pageHeightMm - startYTop) * MM_TO_PT;
        const botY = (pageHeightMm - startYTop - cardsPerPage * cardH) * MM_TO_PT;
        page.drawLine({
          start: { x: foldX * MM_TO_PT, y: botY },
          end: { x: foldX * MM_TO_PT, y: topY },
          thickness: 0.6,
          color: rgb(0.2, 0.3, 0.45),
          dashArray: [4, 3],
        });
      }
    }
  }

  return pdfDoc.save();
}
