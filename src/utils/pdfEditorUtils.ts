import { degrees, PDFDocument } from 'pdf-lib';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  PdfPageEditState,
  WatermarkRemovalMode,
} from '../types';

export interface PdfSourceRecord {
  id: string;
  kind: 'pdf' | 'image';
  name: string;
  pdfBytes?: Uint8Array;
  pdfProxy?: pdfjsLib.PDFDocumentProxy;
  imgEl?: HTMLImageElement;
  imgUrl?: string;
}

export function createDefaultPdfPageState(
  sourceKind: 'pdf' | 'image',
  sourceDocId: string,
  sourcePageIndex: number,
  labelPageNum: number
): PdfPageEditState {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    sourceKind,
    sourceDocId,
    sourcePageIndex,
    labelPageNum,
    rotation: 0,
    flipH: false,
    flipV: false,
    tiltAngle: 0,
    tiltX: 0,
    tiltY: 0,
    crop: null,
    watermarkEnabled: false,
    watermarkStrength: 68,
    watermarkMode: 'all',
    inkProtection: 55,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    sharpness: 0,
    cleanScanBw: false,
    boxes: [],
    texts: [],
    strokes: [],
    eraserStrokes: [],
  };
}

export function hasPageVisualEdits(page: PdfPageEditState): boolean {
  return (
    page.flipH ||
    page.flipV ||
    page.tiltAngle !== 0 ||
    page.tiltX !== 0 ||
    page.tiltY !== 0 ||
    page.crop !== null ||
    page.watermarkEnabled ||
    page.brightness !== 0 ||
    page.contrast !== 0 ||
    page.saturation !== 0 ||
    page.sharpness > 0 ||
    page.cleanScanBw ||
    page.boxes.length > 0 ||
    page.texts.length > 0 ||
    page.strokes.length > 0 ||
    page.eraserStrokes.length > 0
  );
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function sampleCanvasRingBackgroundColor(
  canvas: HTMLCanvasElement,
  normX: number,
  normY: number
): string {
  const w = canvas.width;
  const h = canvas.height;
  if (!w || !h) return '#FFFFFF';
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '#FFFFFF';

  const radius = 18;
  const cx = Math.max(0, Math.min(w - 1, Math.round(normX * w)));
  const cy = Math.max(0, Math.min(h - 1, Math.round(normY * h)));
  const sx = Math.max(0, cx - radius);
  const sy = Math.max(0, cy - radius);
  const ex = Math.min(w, cx + radius);
  const ey = Math.min(h, cy + radius);
  const sw = Math.max(1, ex - sx);
  const sh = Math.max(1, ey - sy);

  const data = ctx.getImageData(sx, sy, sw, sh).data;
  const samples: { luma: number; r: number; g: number; b: number }[] = [];

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const dx = sx + x - cx;
      const dy = sy + y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < 6 || dist > radius) continue;
      const idx = (y * sw + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      samples.push({ luma, r, g, b });
    }
  }

  if (samples.length === 0) return '#FFFFFF';
  samples.sort((a, b) => a.luma - b.luma);
  const picked = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.78))];
  return `rgb(${picked.r}, ${picked.g}, ${picked.b})`;
}

export async function renderPdfSourceToCanvas(
  source: PdfSourceRecord,
  pageIndex0Based: number,
  targetWidth: number
): Promise<HTMLCanvasElement> {
  if (source.kind === 'image' && source.imgEl) {
    const img = source.imgEl;
    const scale = Math.min(2, targetWidth / Math.max(1, img.naturalWidth));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    return canvas;
  }

  if (!source.pdfProxy) {
    throw new Error('PDF document source unavailable');
  }

  const page = await source.pdfProxy.getPage(pageIndex0Based + 1);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = targetWidth / Math.max(1, baseViewport.width);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport,
    canvas,
  }).promise;

  return canvas;
}

function estimatePaperBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number
): [number, number, number] {
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let count = 0;

  const step = Math.max(2, Math.floor((width * height) / 12000));
  for (let p = 0; p < width * height; p += step) {
    const idx = p * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (luma >= 218 && chroma <= 20) {
      sumR += r;
      sumG += g;
      sumB += b;
      count++;
    }
  }

  if (count < 20) return [255, 255, 255];
  const avgR = Math.round(sumR / count);
  const avgG = Math.round(sumG / count);
  const avgB = Math.round(sumB / count);
  // Keep very near white crisp white for standard digital PDFs
  if (avgR >= 246 && avgG >= 246 && avgB >= 246) {
    return [255, 255, 255];
  }
  return [avgR, avgG, avgB];
}

export function applyWatermarkRemoval(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  strength: number,
  mode: WatermarkRemovalMode,
  inkProtection: number
): void {
  const [bgR, bgG, bgB] = estimatePaperBackground(data, width, height);
  const bgLuma = 0.2126 * bgR + 0.7152 * bgG + 0.0722 * bgB;

  const s = Math.max(10, Math.min(100, strength)) / 100;
  const prot = Math.max(0, Math.min(100, inkProtection)) / 100;

  // Darker pixels below this luma are protected original dark ink/text
  const darkInkCutoff = Math.max(30, Math.min(155, 48 + prot * 88 - s * 22));
  // Lower threshold means stronger removal extends deeper into mid-gray watermarks
  const grayStart = Math.max(darkInkCutoff + 10, bgLuma - 28 - s * 115);
  const colorMinChannelCutoff = Math.max(35, 145 - s * 85 + prot * 25);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
    const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
    const chroma = maxC - minC;

    // Already near paper background -> unify cleanly
    if (luma >= bgLuma - 8 && chroma <= 18) {
      data[i] = bgR;
      data[i + 1] = bgG;
      data[i + 2] = bgB;
      continue;
    }

    // Protect dense dark text / signatures / crisp black borders
    if (luma < darkInkCutoff && chroma < 38) {
      continue;
    }

    let blendToBg = 0;

    if ((mode === 'gray' || mode === 'all') && chroma <= 28 && luma >= grayStart) {
      const span = Math.max(12, bgLuma - grayStart);
      const t = Math.max(0, Math.min(1, (luma - grayStart) / span));
      // Smooth S-curve lift to erase gray watermark without harsh halo around dark text
      const eased = Math.min(1, Math.pow(t, 0.55) * (0.75 + s * 0.55));
      blendToBg = Math.max(blendToBg, eased);
    }

    if (
      (mode === 'colored' || mode === 'all') &&
      chroma > 14 &&
      (minC >= colorMinChannelCutoff || luma >= darkInkCutoff + 22)
    ) {
      const lumaWeight = Math.max(0, Math.min(1, (luma - (darkInkCutoff - 15)) / Math.max(20, bgLuma - darkInkCutoff + 15)));
      const minCWeight = Math.max(0, Math.min(1, (minC - (colorMinChannelCutoff - 25)) / 70));
      const colorLift = Math.min(1, (0.45 * lumaWeight + 0.55 * minCWeight) * (0.7 + s * 0.6));
      if (colorLift > 0.12) {
        blendToBg = Math.max(blendToBg, colorLift);
      }
    }

    if (blendToBg > 0) {
      data[i] = clampByte(r + (bgR - r) * blendToBg);
      data[i + 1] = clampByte(g + (bgG - g) * blendToBg);
      data[i + 2] = clampByte(b + (bgB - b) * blendToBg);
    }
  }
}

function applyWatermarkEraseRegion(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): void {
  const x0 = Math.max(0, Math.floor(rx));
  const y0 = Math.max(0, Math.floor(ry));
  const x1 = Math.min(width, Math.ceil(rx + rw));
  const y1 = Math.min(height, Math.ceil(ry + rh));
  const bw = x1 - x0;
  const bh = y1 - y0;
  if (bw < 2 || bh < 2) return;

  // Sample border ring to match local paper tone cleanly
  const pad = 4;
  const sx0 = Math.max(0, x0 - pad);
  const sy0 = Math.max(0, y0 - pad);
  const sx1 = Math.min(width, x1 + pad);
  const sy1 = Math.min(height, y1 + pad);
  const sampleData = ctx.getImageData(sx0, sy0, sx1 - sx0, sy1 - sy0);
  const sArr = sampleData.data;

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let cnt = 0;
  const sw = sx1 - sx0;
  const sh = sy1 - sy0;

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if (y >= pad && y < sh - pad && x >= pad && x < sw - pad) continue;
      const idx = (y * sw + x) * 4;
      const luma = 0.2126 * sArr[idx] + 0.7152 * sArr[idx + 1] + 0.0722 * sArr[idx + 2];
      if (luma > 185) {
        sumR += sArr[idx];
        sumG += sArr[idx + 1];
        sumB += sArr[idx + 2];
        cnt++;
      }
    }
  }

  const bgR = cnt > 0 ? Math.round(sumR / cnt) : 255;
  const bgG = cnt > 0 ? Math.round(sumG / cnt) : 255;
  const bgB = cnt > 0 ? Math.round(sumB / cnt) : 255;
  const bgLuma = 0.2126 * bgR + 0.7152 * bgG + 0.0722 * bgB;

  const boxData = ctx.getImageData(x0, y0, bw, bh);
  const bArr = boxData.data;
  const inkCutoff = Math.min(115, bgLuma * 0.48);

  for (let i = 0; i < bArr.length; i += 4) {
    const r = bArr[i];
    const g = bArr[i + 1];
    const b = bArr[i + 2];
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);

    // Keep deep crisp black text intact, erase everything lighter/colored inside box
    if (luma >= inkCutoff || chroma > 32) {
      bArr[i] = bgR;
      bArr[i + 1] = bgG;
      bArr[i + 2] = bgB;
    }
  }

  ctx.putImageData(boxData, x0, y0);
}

function applyPerspectiveTiltToData(
  srcData: Uint8ClampedArray,
  dstData: Uint8ClampedArray,
  width: number,
  height: number,
  tiltX: number,
  tiltY: number
): void {
  const tx = tiltX / 100;
  const ty = tiltY / 100;
  const topInset = ty > 0 ? ty * 0.65 : 0;
  const botInset = ty < 0 ? -ty * 0.65 : 0;
  const rightInset = tx > 0 ? tx * 0.65 : 0;
  const leftInset = tx < 0 ? -tx * 0.65 : 0;

  const x0 = topInset * width;
  const y0 = leftInset * height;
  const x1 = (1 - topInset) * width;
  const y1 = rightInset * height;
  const x2 = (1 - botInset) * width;
  const y2 = (1 - rightInset) * height;
  const x3 = botInset * width;
  const y3 = (1 - leftInset) * height;

  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const sy = y0 - y1 + y2 - y3;

  const denom = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(denom) < 1e-8) return;

  const g = (sx * dy2 - dx2 * sy) / denom;
  const h = (dx1 * sy - sx * dy1) / denom;
  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + h * x3;
  const c = x0;
  const d = y1 - y0 + g * y1;
  const e = y3 - y0 + h * y3;
  const f = y0;

  const A00 = e - f * h;
  const A01 = c * h - b;
  const A02 = b * f - c * e;
  const A10 = f * g - d;
  const A11 = a - c * g;
  const A12 = c * d - a * f;
  const A20 = d * h - e * g;
  const A21 = b * g - a * h;
  const A22 = a * e - b * d;

  const maxX = width - 1;
  const maxY = height - 1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const w = A20 * x + A21 * y + A22;
      const outIdx = (y * width + x) * 4;
      if (Math.abs(w) < 1e-8) {
        dstData[outIdx] = 255;
        dstData[outIdx + 1] = 255;
        dstData[outIdx + 2] = 255;
        dstData[outIdx + 3] = 255;
        continue;
      }
      const u = (A00 * x + A01 * y + A02) / w;
      const v = (A10 * x + A11 * y + A12) / w;

      if (u < 0 || u > 1 || v < 0 || v > 1) {
        dstData[outIdx] = 255;
        dstData[outIdx + 1] = 255;
        dstData[outIdx + 2] = 255;
        dstData[outIdx + 3] = 255;
        continue;
      }

      const sxPos = u * maxX;
      const syPos = v * maxY;
      const xL = Math.floor(sxPos);
      const yT = Math.floor(syPos);
      const xR = xL < maxX ? xL + 1 : maxX;
      const yB = yT < maxY ? yT + 1 : maxY;
      const fx = sxPos - xL;
      const fy = syPos - yT;

      const iTL = (yT * width + xL) * 4;
      const iTR = (yT * width + xR) * 4;
      const iBL = (yB * width + xL) * 4;
      const iBR = (yB * width + xR) * 4;

      const wTL = (1 - fx) * (1 - fy);
      const wTR = fx * (1 - fy);
      const wBL = (1 - fx) * fy;
      const wBR = fx * fy;

      dstData[outIdx] = Math.round(
        srcData[iTL] * wTL + srcData[iTR] * wTR + srcData[iBL] * wBL + srcData[iBR] * wBR
      );
      dstData[outIdx + 1] = Math.round(
        srcData[iTL + 1] * wTL + srcData[iTR + 1] * wTR + srcData[iBL + 1] * wBL + srcData[iBR + 1] * wBR
      );
      dstData[outIdx + 2] = Math.round(
        srcData[iTL + 2] * wTL + srcData[iTR + 2] * wTR + srcData[iBL + 2] * wBL + srcData[iBR + 2] * wBR
      );
      dstData[outIdx + 3] = 255;
    }
  }
}

function applyColorAndScanAdjustments(
  data: Uint8ClampedArray,
  brightness: number,
  contrast: number,
  saturation: number,
  cleanScanBw: boolean
): void {
  const bMult = 1 + brightness / 100;
  const bLift = brightness > 0 ? brightness * 0.22 : 0;
  const cVal = contrast * 2.55;
  const cFactor = (259 * (cVal + 255)) / (255 * (259 - cVal));
  const satFactor = 1 + saturation / 100;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    if (cleanScanBw) {
      let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      // High-contrast clean document levels
      if (lum > 205) lum = 255;
      else if (lum < 85) lum = Math.max(0, lum * 0.45);
      else lum = Math.max(0, Math.min(255, ((lum - 85) / 120) * 255));
      r = lum;
      g = lum;
      b = lum;
    }

    if (brightness !== 0) {
      r = r * bMult + bLift;
      g = g * bMult + bLift;
      b = b * bMult + bLift;
    }

    if (contrast !== 0) {
      r = cFactor * (r - 128) + 128;
      g = cFactor * (g - 128) + 128;
      b = cFactor * (b - 128) + 128;
    }

    if (saturation !== 0 && !cleanScanBw) {
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = lum + (r - lum) * satFactor;
      g = lum + (g - lum) * satFactor;
      b = lum + (b - lum) * satFactor;
    }

    data[i] = clampByte(r);
    data[i + 1] = clampByte(g);
    data[i + 2] = clampByte(b);
  }
}

function applySharpen(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  strength: number
): void {
  const s = (strength / 100) * 1.25;
  const center = 1 + 4 * s;
  for (let y = 0; y < height; y++) {
    const yUp = y > 0 ? y - 1 : 0;
    const yDown = y < height - 1 ? y + 1 : height - 1;
    for (let x = 0; x < width; x++) {
      const xLeft = x > 0 ? x - 1 : 0;
      const xRight = x < width - 1 ? x + 1 : width - 1;

      const idx = (y * width + x) * 4;
      const idxUp = (yUp * width + x) * 4;
      const idxDown = (yDown * width + x) * 4;
      const idxLeft = (y * width + xLeft) * 4;
      const idxRight = (y * width + xRight) * 4;

      dst[idx] = clampByte(
        src[idx] * center - (src[idxUp] + src[idxDown] + src[idxLeft] + src[idxRight]) * s
      );
      dst[idx + 1] = clampByte(
        src[idx + 1] * center -
          (src[idxUp + 1] + src[idxDown + 1] + src[idxLeft + 1] + src[idxRight + 1]) * s
      );
      dst[idx + 2] = clampByte(
        src[idx + 2] * center -
          (src[idxUp + 2] + src[idxDown + 2] + src[idxLeft + 2] + src[idxRight + 2]) * s
      );
    }
  }
}

export function renderEditedPdfPageToCanvas(
  sourceCanvas: HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  state: PdfPageEditState,
  maxDimension = 1250
): void {
  const natW = sourceCanvas.width;
  const natH = sourceCanvas.height;

  const sx = state.crop ? Math.round(state.crop.x * natW) : 0;
  const sy = state.crop ? Math.round(state.crop.y * natH) : 0;
  const sw = state.crop ? Math.max(1, Math.round(state.crop.width * natW)) : natW;
  const sh = state.crop ? Math.max(1, Math.round(state.crop.height * natH)) : natH;

  const swapped = state.rotation === 90 || state.rotation === 270;
  const baseW = swapped ? sh : sw;
  const baseH = swapped ? sw : sh;

  const scale = Math.min(1, maxDimension / Math.max(baseW, baseH));
  const outW = Math.max(1, Math.round(baseW * scale));
  const outH = Math.max(1, Math.round(baseH * scale));

  targetCanvas.width = outW;
  targetCanvas.height = outH;
  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outW, outH);

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate(((state.rotation + state.tiltAngle) * Math.PI) / 180);
  ctx.scale(state.flipH ? -1 : 1, state.flipV ? -1 : 1);
  const drawW = swapped ? outH : outW;
  const drawH = swapped ? outW : outH;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  const needsPerspective = state.tiltX !== 0 || state.tiltY !== 0;
  const needsPixels =
    needsPerspective ||
    state.watermarkEnabled ||
    state.brightness !== 0 ||
    state.contrast !== 0 ||
    state.saturation !== 0 ||
    state.sharpness > 0 ||
    state.cleanScanBw;

  if (needsPixels) {
    const imageData = ctx.getImageData(0, 0, outW, outH);

    if (needsPerspective) {
      const srcCopy = new Uint8ClampedArray(imageData.data);
      applyPerspectiveTiltToData(srcCopy, imageData.data, outW, outH, state.tiltX, state.tiltY);
    }

    if (state.watermarkEnabled) {
      applyWatermarkRemoval(
        imageData.data,
        outW,
        outH,
        state.watermarkStrength,
        state.watermarkMode,
        state.inkProtection
      );
    }

    if (
      state.brightness !== 0 ||
      state.contrast !== 0 ||
      state.saturation !== 0 ||
      state.cleanScanBw
    ) {
      applyColorAndScanAdjustments(
        imageData.data,
        state.brightness,
        state.contrast,
        state.saturation,
        state.cleanScanBw
      );
    }

    if (state.sharpness > 0) {
      const srcCopy = new Uint8ClampedArray(imageData.data);
      applySharpen(srcCopy, imageData.data, outW, outH, state.sharpness);
    }

    ctx.putImageData(imageData, 0, 0);
  }

  // Watermark-erase & whiteout boxes
  for (const box of state.boxes) {
    if (box.kind === 'watermark-erase') {
      applyWatermarkEraseRegion(
        ctx,
        outW,
        outH,
        box.x * outW,
        box.y * outH,
        box.width * outW,
        box.height * outH
      );
    } else if (box.kind === 'whiteout') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(box.x * outW, box.y * outH, box.width * outW, box.height * outH);
    }
  }

  // Freehand eraser brush strokes
  for (const stroke of state.eraserStrokes) {
    if (!stroke.points.length) continue;
    ctx.save();
    const color =
      stroke.fillMode === 'white' ? '#FFFFFF' : stroke.sampledColor || '#FFFFFF';
    const pxWidth = Math.max(4, (stroke.size / 800) * outW);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = pxWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (stroke.points.length === 1) {
      ctx.beginPath();
      ctx.arc(stroke.points[0].x * outW, stroke.points[0].y * outH, pxWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x * outW, stroke.points[0].y * outH);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x * outW, stroke.points[i].y * outH);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Highlight rectangles (multiply-like translucent tint)
  for (const box of state.boxes) {
    if (box.kind === 'highlight') {
      ctx.save();
      ctx.fillStyle = box.color || 'rgba(250, 204, 21, 0.36)';
      ctx.fillRect(box.x * outW, box.y * outH, box.width * outW, box.height * outH);
      ctx.restore();
    }
  }

  // Freehand pen / signature strokes
  for (const stroke of state.strokes) {
    if (stroke.points.length < 2) continue;
    ctx.save();
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = Math.max(1.5, (stroke.width * outW) / 700);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(stroke.points[0].x * outW, stroke.points[0].y * outH);
    for (let i = 1; i < stroke.points.length; i++) {
      ctx.lineTo(stroke.points[i].x * outW, stroke.points[i].y * outH);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Text annotations (supports Arabic RTL & English LTR)
  for (const txt of state.texts) {
    if (!txt.text.trim()) continue;
    ctx.save();
    const pxSize = Math.max(11, Math.round((txt.fontSize / 1000) * outH));
    const hasArabic = /[\u0600-\u06FF]/.test(txt.text);
    ctx.font = `600 ${pxSize}px ${
      hasArabic ? "'Cairo', 'Segoe UI', Tahoma, sans-serif" : "'Inter', 'Segoe UI', Arial, sans-serif"
    }`;
    ctx.fillStyle = txt.color;
    ctx.textBaseline = 'top';
    if (hasArabic) {
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
    } else {
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
    }
    const lines = txt.text.split(/\r?\n/);
    const anchorX = txt.x * outW;
    let anchorY = txt.y * outH;
    for (const line of lines) {
      ctx.fillText(line, anchorX, anchorY);
      anchorY += pxSize * 1.28;
    }
    ctx.restore();
  }
}

export async function exportEditedPdfPageAsPngBlob(
  source: PdfSourceRecord,
  page: PdfPageEditState,
  dpi = 220
): Promise<Blob> {
  const targetWidth = Math.round((8.27 * dpi));
  const rawCanvas = await renderPdfSourceToCanvas(source, page.sourcePageIndex, targetWidth);
  const outCanvas = document.createElement('canvas');
  renderEditedPdfPageToCanvas(rawCanvas, outCanvas, page, 3200);
  rawCanvas.width = 0;
  rawCanvas.height = 0;

  const blob = await new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode PDF page'))),
      'image/png'
    );
  });
  outCanvas.width = 0;
  outCanvas.height = 0;
  return blob;
}

export async function exportEditedPdfBytes(
  sources: Record<string, PdfSourceRecord>,
  pages: PdfPageEditState[],
  dpi: 150 | 220 | 300,
  onProgress?: (pct: number) => void
): Promise<Uint8Array> {
  const outPdf = await PDFDocument.create();
  const loadedPdfLibs: Record<string, PDFDocument> = {};

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const source = sources[page.sourceDocId];
    if (!source) continue;

    const canVectorCopy = source.kind === 'pdf' && source.pdfBytes && !hasPageVisualEdits(page);

    if (canVectorCopy && source.pdfBytes) {
      if (!loadedPdfLibs[source.id]) {
        loadedPdfLibs[source.id] = await PDFDocument.load(source.pdfBytes, {
          ignoreEncryption: true,
        });
      }
      const srcDoc = loadedPdfLibs[source.id];
      const [copied] = await outPdf.copyPages(srcDoc, [page.sourcePageIndex]);
      if (page.rotation !== 0) {
        const currentAngle = copied.getRotation().angle;
        copied.setRotation(degrees((currentAngle + page.rotation) % 360));
      }
      outPdf.addPage(copied);
    } else {
      // Determine physical target size in PDF points
      let ptWidth = 595.28;
      let ptHeight = 841.89;

      if (source.kind === 'pdf' && source.pdfProxy) {
        const pdfJsPage = await source.pdfProxy.getPage(page.sourcePageIndex + 1);
        const vp1 = pdfJsPage.getViewport({ scale: 1 });
        const cropW = page.crop ? page.crop.width * vp1.width : vp1.width;
        const cropH = page.crop ? page.crop.height * vp1.height : vp1.height;
        const swapped = page.rotation === 90 || page.rotation === 270;
        ptWidth = swapped ? cropH : cropW;
        ptHeight = swapped ? cropW : cropH;
      } else if (source.kind === 'image' && source.imgEl) {
        const img = source.imgEl;
        const cropW = (page.crop ? page.crop.width * img.naturalWidth : img.naturalWidth) * 0.75;
        const cropH = (page.crop ? page.crop.height * img.naturalHeight : img.naturalHeight) * 0.75;
        const swapped = page.rotation === 90 || page.rotation === 270;
        ptWidth = swapped ? cropH : cropW;
        ptHeight = swapped ? cropW : cropH;
      }

      const renderWidthPx = Math.max(800, Math.min(3400, Math.round((ptWidth / 72) * dpi)));
      const srcCanvas = await renderPdfSourceToCanvas(
        source,
        page.sourcePageIndex,
        // If cropped tightly, oversample source so cropped output remains razor sharp
        page.crop
          ? Math.min(3600, Math.round(renderWidthPx / Math.max(0.2, page.crop.width)))
          : renderWidthPx
      );

      const editedCanvas = document.createElement('canvas');
      renderEditedPdfPageToCanvas(srcCanvas, editedCanvas, page, 3600);
      srcCanvas.width = 0;
      srcCanvas.height = 0;

      const blob = await new Promise<Blob>((resolve, reject) => {
        editedCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to render PDF page'))),
          'image/jpeg',
          0.92
        );
      });
      editedCanvas.width = 0;
      editedCanvas.height = 0;

      const jpgBytes = new Uint8Array(await blob.arrayBuffer());
      const embedded = await outPdf.embedJpg(jpgBytes);
      const outPage = outPdf.addPage([Math.max(10, ptWidth), Math.max(10, ptHeight)]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: outPage.getWidth(),
        height: outPage.getHeight(),
      });
    }

    onProgress?.(Math.round(((i + 1) / pages.length) * 95));
    await yieldToBrowser();
  }

  const outBytes = await outPdf.save();
  onProgress?.(100);
  return outBytes;
}
