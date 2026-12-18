import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import JSZip from 'jszip';
import {
  ImageFileItem,
  MarginOption,
  PageSizeOption,
  PdfConversionOptions,
  PdfDpiOption,
  PdfExportFormat,
} from '../types';
import { loadImageElement } from './imageProcessing';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const PAGE_DIMENSIONS_PT: Record<Exclude<PageSizeOption, 'fit'>, [number, number]> = {
  A3: [841.89, 1190.55],
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  Letter: [612, 792],
};

const MARGIN_MM: Record<MarginOption, number> = {
  none: 0,
  small: 10,
  medium: 20,
  large: 30,
};

function mmToPt(mm: number): number {
  return (mm * 72) / 25.4;
}

async function normalizeImageForPdf(
  item: ImageFileItem
): Promise<{ bytes: Uint8Array; type: 'jpg' | 'png'; width: number; height: number }> {
  const img = await loadImageElement(item.url);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');

  const isJpeg =
    item.file.type === 'image/jpeg' || /\.jpe?g$/i.test(item.name);

  if (isJpeg) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0);

  const mime = isJpeg ? 'image/jpeg' : 'image/png';
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode image for PDF'))),
      mime,
      isJpeg ? 0.92 : undefined
    );
  });

  const arrayBuffer = await blob.arrayBuffer();
  const width = canvas.width;
  const height = canvas.height;
  canvas.width = 0;
  canvas.height = 0;

  return {
    bytes: new Uint8Array(arrayBuffer),
    type: isJpeg ? 'jpg' : 'png',
    width,
    height,
  };
}

export async function imagesToPdfBytes(
  items: ImageFileItem[],
  options: PdfConversionOptions,
  onProgress?: (pct: number) => void
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const marginPt = mmToPt(MARGIN_MM[options.margin]);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const normalized = await normalizeImageForPdf(item);
    const embedded =
      normalized.type === 'jpg'
        ? await pdfDoc.embedJpg(normalized.bytes)
        : await pdfDoc.embedPng(normalized.bytes);

    let pageW: number;
    let pageH: number;

    if (options.pageSize === 'fit') {
      const imgPtW = normalized.width * 0.75;
      const imgPtH = normalized.height * 0.75;
      pageW = imgPtW + marginPt * 2;
      pageH = imgPtH + marginPt * 2;
    } else {
      const [baseW, baseH] = PAGE_DIMENSIONS_PT[options.pageSize];
      const isImgLandscape = normalized.width > normalized.height;
      const useLandscape =
        options.orientation === 'landscape' ||
        (options.orientation === 'auto' && isImgLandscape);

      pageW = useLandscape ? Math.max(baseW, baseH) : Math.min(baseW, baseH);
      pageH = useLandscape ? Math.min(baseW, baseH) : Math.max(baseW, baseH);
    }

    const page = pdfDoc.addPage([pageW, pageH]);
    const availW = Math.max(10, pageW - marginPt * 2);
    const availH = Math.max(10, pageH - marginPt * 2);

    const scale = Math.min(availW / normalized.width, availH / normalized.height);
    const drawW = normalized.width * scale;
    const drawH = normalized.height * scale;

    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;

    page.drawImage(embedded, {
      x,
      y,
      width: drawW,
      height: drawH,
    });

    onProgress?.(Math.round(((i + 1) / items.length) * 95));
    await new Promise((r) => setTimeout(r, 0));
  }

  const pdfBytes = await pdfDoc.save();
  onProgress?.(100);
  return pdfBytes;
}

export function parsePageRange(
  input: string,
  totalPages: number
): { pages: number[]; valid: boolean } {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      pages: Array.from({ length: totalPages }, (_, i) => i + 1),
      valid: true,
    };
  }

  const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) {
    return { pages: [], valid: false };
  }

  const pageSet = new Set<number>();

  for (const part of parts) {
    if (/^\d+$/.test(part)) {
      const num = parseInt(part, 10);
      if (num < 1 || num > totalPages) {
        return { pages: [], valid: false };
      }
      pageSet.add(num);
    } else if (/^\d+\s*-\s*\d+$/.test(part)) {
      const [startStr, endStr] = part.split('-');
      const start = parseInt(startStr.trim(), 10);
      const end = parseInt(endStr.trim(), 10);
      if (
        start < 1 ||
        end < 1 ||
        start > totalPages ||
        end > totalPages
      ) {
        return { pages: [], valid: false };
      }
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      for (let p = lo; p <= hi; p++) {
        pageSet.add(p);
      }
    } else {
      return { pages: [], valid: false };
    }
  }

  const sorted = Array.from(pageSet).sort((a, b) => a - b);
  return { pages: sorted, valid: sorted.length > 0 };
}

export async function loadPdfDocument(file: File): Promise<pdfjsLib.PDFDocumentProxy> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  return loadingTask.promise;
}

export async function renderPdfPageDataUrl(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  targetWidth: number
): Promise<string> {
  const page = await pdfDoc.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = targetWidth / baseViewport.width;
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport,
    canvas,
  }).promise;

  const dataUrl = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  return dataUrl;
}

export async function exportPdfPagesToZip(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pages: number[],
  format: PdfExportFormat,
  dpi: PdfDpiOption,
  jpgQuality: number,
  baseFilename: string,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const zip = new JSZip();
  const scale = dpi / 72;
  const padLen = Math.max(2, String(pdfDoc.numPages).length);
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : 'jpg';

  for (let i = 0; i < pages.length; i++) {
    const pageNumber = pages[i];
    const page = await pdfDoc.getPage(pageNumber);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to render PDF page'))),
        mime,
        format === 'jpg' ? jpgQuality : undefined
      );
    });

    canvas.width = 0;
    canvas.height = 0;

    const numStr = String(pageNumber).padStart(padLen, '0');
    zip.file(`${baseFilename}_page_${numStr}.${ext}`, blob);

    onProgress?.(Math.round(((i + 1) / pages.length) * 88));
    await new Promise((r) => setTimeout(r, 0));
  }

  const zipBlob = await zip.generateAsync(
    { type: 'blob' },
    (metadata) => {
      onProgress?.(88 + Math.round((metadata.percent / 100) * 12));
    }
  );

  onProgress?.(100);
  return zipBlob;
}

export async function renderPdfPageForAi(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number
): Promise<{ base64: string; mimeType: string }> {
  const page = await pdfDoc.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const targetWidth = Math.min(1600, Math.max(1000, baseViewport.width * 2));
  const scale = targetWidth / baseViewport.width;
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport,
    canvas,
  }).promise;

  const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
  canvas.width = 0;
  canvas.height = 0;

  return {
    base64: dataUrl.split(',')[1] || '',
    mimeType: 'image/jpeg',
  };
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const testLine = current ? `${current} ${word}` : word;
      if (ctx.measureText(testLine).width <= maxWidth) {
        current = testLine;
      } else {
        if (current) lines.push(current);
        // Handle ultra-long single tokens
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

export async function translatedPagesToPdfBytes(
  pages: { pageNumber: number; text: string }[],
  targetLang: 'ar' | 'en',
  pageLabelPrefix: string
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  // A4 at ~150 DPI canvas for sharp readable typography
  const canvasW = 1240;
  const canvasH = 1754;
  const marginX = 96;
  const marginTop = 104;
  const marginBottom = 96;
  const maxTextW = canvasW - marginX * 2;
  const lineHeight = 38;
  const fontFamily =
    targetLang === 'ar'
      ? "'Cairo', 'Segoe UI', Tahoma, sans-serif"
      : "'Inter', 'Segoe UI', Arial, sans-serif";

  const makePageCanvas = () => {
    const c = document.createElement('canvas');
    c.width = canvasW;
    c.height = canvasH;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.direction = targetLang === 'ar' ? 'rtl' : 'ltr';
    ctx.textAlign = targetLang === 'ar' ? 'right' : 'left';
    return { canvas: c, ctx };
  };

  const commitCanvasToPdf = async (c: HTMLCanvasElement) => {
    const blob = await new Promise<Blob>((resolve, reject) => {
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('PDF page encode failed'))), 'image/jpeg', 0.92);
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    c.width = 0;
    c.height = 0;
    const jpg = await pdfDoc.embedJpg(bytes);
    const pdfPage = pdfDoc.addPage([595.28, 841.89]);
    pdfPage.drawImage(jpg, { x: 0, y: 0, width: 595.28, height: 841.89 });
  };

  for (const item of pages) {
    let { canvas, ctx } = makePageCanvas();
    const startX = targetLang === 'ar' ? canvasW - marginX : marginX;
    let y = marginTop;

    // Subtle page header if multi-page document
    if (pages.length > 1) {
      ctx.font = `600 20px ${fontFamily}`;
      ctx.fillStyle = '#4B5563';
      ctx.fillText(`${pageLabelPrefix} ${item.pageNumber}`, startX, y);
      y += 42;
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(marginX, y - 20);
      ctx.lineTo(canvasW - marginX, y - 20);
      ctx.stroke();
    }

    ctx.font = `400 25px ${fontFamily}`;
    ctx.fillStyle = '#111827';
    const lines = wrapCanvasText(ctx, item.text || '', maxTextW);

    for (const line of lines) {
      if (y + lineHeight > canvasH - marginBottom) {
        await commitCanvasToPdf(canvas);
        const next = makePageCanvas();
        canvas = next.canvas;
        ctx = next.ctx;
        ctx.font = `400 25px ${fontFamily}`;
        ctx.fillStyle = '#111827';
        y = marginTop;
      }
      if (line) {
        ctx.fillText(line, startX, y);
      }
      y += lineHeight;
    }

    await commitCanvasToPdf(canvas);
  }

  return pdfDoc.save();
}

