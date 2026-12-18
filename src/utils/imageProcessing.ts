import { EditorExportFormat, EditorSettings, EnhanceOptions, ImageEraserStroke } from '../types';

export const ACCEPTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/bmp',
  'image/gif',
];

export function isSupportedImageFile(file: File): boolean {
  if (ACCEPTED_IMAGE_MIME_TYPES.includes(file.type)) {
    return true;
  }
  return /\.(jpe?g|png|webp|bmp|gif)$/i.test(file.name);
}

export function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = url;
  });
}

export function formatFileSize(bytes: number, kbLabel: string, mbLabel: string): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} ${kbLabel}`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} ${mbLabel}`;
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function sampleSourceImageBackgroundColor(
  img: HTMLImageElement,
  normX: number,
  normY: number
): string {
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  if (!natW || !natH) return '#FFFFFF';

  const patchRadius = Math.max(16, Math.round(Math.min(natW, natH) * 0.032));
  const cx = Math.max(0, Math.min(natW - 1, Math.round(normX * natW)));
  const cy = Math.max(0, Math.min(natH - 1, Math.round(normY * natH)));

  const sx = Math.max(0, cx - patchRadius);
  const sy = Math.max(0, cy - patchRadius);
  const ex = Math.min(natW, cx + patchRadius);
  const ey = Math.min(natH, cy + patchRadius);
  const sw = Math.max(1, ex - sx);
  const sh = Math.max(1, ey - sy);

  const size = 40;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '#FFFFFF';

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  canvas.width = 0;
  canvas.height = 0;

  const samples: { luma: number; r: number; g: number; b: number }[] = [];
  const half = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - half, y - half);
      if (dist < 7 || dist > 19) continue;
      const idx = (y * size + x) * 4;
      if (data[idx + 3] < 40) continue;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      samples.push({ luma, r, g, b });
    }
  }

  if (samples.length === 0) return '#FFFFFF';
  samples.sort((a, b) => a.luma - b.luma);
  // 78th percentile picks background/paper tone even when pointer starts right over dark ink
  const picked = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.78))];
  return `rgb(${picked.r}, ${picked.g}, ${picked.b})`;
}

function createErasedSourceCanvas(
  img: HTMLImageElement,
  strokes: ImageEraserStroke[],
  maxDim?: number
): { canvas: HTMLCanvasElement; scaleFactor: number } {
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  const scaleFactor = maxDim ? Math.min(1, maxDim / Math.max(natW, natH)) : 1;
  const cW = Math.max(1, Math.round(natW * scaleFactor));
  const cH = Math.max(1, Math.round(natH * scaleFactor));

  const canvas = document.createElement('canvas');
  canvas.width = cW;
  canvas.height = cH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { canvas, scaleFactor };

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, cW, cH);

  const baseDim = Math.max(cW, cH);
  for (const stroke of strokes) {
    if (!stroke.points.length) continue;
    ctx.save();
    const pxWidth = Math.max(2, (stroke.size / 1000) * baseDim);
    ctx.lineWidth = pxWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (stroke.fillMode === 'transparent') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.fillStyle = 'rgba(0,0,0,1)';
    } else {
      const color =
        stroke.fillMode === 'white' ? '#FFFFFF' : stroke.sampledColor || '#FFFFFF';
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
    }

    if (stroke.points.length === 1) {
      ctx.beginPath();
      ctx.arc(stroke.points[0].x * cW, stroke.points[0].y * cH, pxWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x * cW, stroke.points[0].y * cH);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x * cW, stroke.points[i].y * cH);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  return { canvas, scaleFactor };
}

export function computeOutputDimensions(
  naturalWidth: number,
  naturalHeight: number,
  settings: EditorSettings,
  scalePercent = 100
): { width: number; height: number } {
  const cropW = settings.crop ? Math.max(1, Math.round(settings.crop.width * naturalWidth)) : naturalWidth;
  const cropH = settings.crop ? Math.max(1, Math.round(settings.crop.height * naturalHeight)) : naturalHeight;
  const swapped = settings.rotation === 90 || settings.rotation === 270;
  const baseW = swapped ? cropH : cropW;
  const baseH = swapped ? cropW : cropH;
  const factor = scalePercent / 100;
  return {
    width: Math.max(1, Math.round(baseW * factor)),
    height: Math.max(1, Math.round(baseH * factor)),
  };
}

function applyColorAdjustments(
  data: Uint8ClampedArray,
  brightness: number,
  contrast: number,
  saturation: number
): void {
  if (brightness === 0 && contrast === 0 && saturation === 0) return;

  const bMult = 1 + brightness / 100;
  const bLift = brightness > 0 ? brightness * 0.22 : 0;
  const cVal = contrast * 2.55;
  const cFactor = (259 * (cVal + 255)) / (255 * (259 - cVal));
  const satFactor = 1 + saturation / 100;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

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

    if (saturation !== 0) {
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

function applySharpen3x3(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  strength: number,
  startRow = 0,
  endRow = height
): void {
  const s = strength;
  const center = 1 + 4 * s;
  for (let y = startRow; y < endRow; y++) {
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
        src[idx] * center -
          (src[idxUp] + src[idxDown] + src[idxLeft] + src[idxRight]) * s
      );
      dst[idx + 1] = clampByte(
        src[idx + 1] * center -
          (src[idxUp + 1] + src[idxDown + 1] + src[idxLeft + 1] + src[idxRight + 1]) * s
      );
      dst[idx + 2] = clampByte(
        src[idx + 2] * center -
          (src[idxUp + 2] + src[idxDown + 2] + src[idxLeft + 2] + src[idxRight + 2]) * s
      );
      dst[idx + 3] = src[idx + 3];
    }
  }
}

function applyPerspectiveTilt(
  srcData: Uint8ClampedArray,
  dstData: Uint8ClampedArray,
  width: number,
  height: number,
  tiltX: number,
  tiltY: number,
  startRow = 0,
  endRow = height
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

  // Adjugate matrix (inverse homography)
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

  for (let y = startRow; y < endRow; y++) {
    for (let x = 0; x < width; x++) {
      const w = A20 * x + A21 * y + A22;
      const outIdx = (y * width + x) * 4;
      if (Math.abs(w) < 1e-8) {
        dstData[outIdx + 3] = 0;
        continue;
      }
      const u = (A00 * x + A01 * y + A02) / w;
      const v = (A10 * x + A11 * y + A12) / w;

      if (u < 0 || u > 1 || v < 0 || v > 1) {
        dstData[outIdx] = 0;
        dstData[outIdx + 1] = 0;
        dstData[outIdx + 2] = 0;
        dstData[outIdx + 3] = 0;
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
        srcData[iTL + 1] * wTL +
          srcData[iTR + 1] * wTR +
          srcData[iBL + 1] * wBL +
          srcData[iBR + 1] * wBR
      );
      dstData[outIdx + 2] = Math.round(
        srcData[iTL + 2] * wTL +
          srcData[iTR + 2] * wTR +
          srcData[iBL + 2] * wBL +
          srcData[iBR + 2] * wBR
      );
      dstData[outIdx + 3] = Math.round(
        srcData[iTL + 3] * wTL +
          srcData[iTR + 3] * wTR +
          srcData[iBL + 3] * wBL +
          srcData[iBR + 3] * wBR
      );
    }
  }
}

export function renderEditedPreviewToCanvas(
  img: HTMLImageElement,
  targetCanvas: HTMLCanvasElement,
  settings: EditorSettings,
  maxDimension = 1200
): void {
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;

  const sx = settings.crop ? Math.round(settings.crop.x * natW) : 0;
  const sy = settings.crop ? Math.round(settings.crop.y * natH) : 0;
  const sw = settings.crop ? Math.max(1, Math.round(settings.crop.width * natW)) : natW;
  const sh = settings.crop ? Math.max(1, Math.round(settings.crop.height * natH)) : natH;

  const swapped = settings.rotation === 90 || settings.rotation === 270;
  const baseW = swapped ? sh : sw;
  const baseH = swapped ? sw : sh;

  const scale = Math.min(1, maxDimension / Math.max(baseW, baseH));
  const outW = Math.max(1, Math.round(baseW * scale));
  const outH = Math.max(1, Math.round(baseH * scale));

  targetCanvas.width = outW;
  targetCanvas.height = outH;
  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  ctx.clearRect(0, 0, outW, outH);
  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate(((settings.rotation + settings.tiltAngle) * Math.PI) / 180);
  ctx.scale(settings.flipH ? -1 : 1, settings.flipV ? -1 : 1);

  const drawW = swapped ? outH : outW;
  const drawH = swapped ? outW : outH;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  let erasedTempCanvas: HTMLCanvasElement | null = null;
  if (settings.eraserStrokes && settings.eraserStrokes.length > 0) {
    const erased = createErasedSourceCanvas(img, settings.eraserStrokes, Math.max(maxDimension, 1600));
    erasedTempCanvas = erased.canvas;
    const sf = erased.scaleFactor;
    ctx.drawImage(
      erasedTempCanvas,
      sx * sf,
      sy * sf,
      sw * sf,
      sh * sf,
      -drawW / 2,
      -drawH / 2,
      drawW,
      drawH
    );
  } else {
    ctx.drawImage(img, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  }
  ctx.restore();
  if (erasedTempCanvas) {
    erasedTempCanvas.width = 0;
    erasedTempCanvas.height = 0;
  }

  const needsPerspective = settings.tiltX !== 0 || settings.tiltY !== 0;
  const needsPixels =
    needsPerspective ||
    settings.brightness !== 0 ||
    settings.contrast !== 0 ||
    settings.saturation !== 0 ||
    settings.sharpness > 0;

  if (!needsPixels) return;

  const imageData = ctx.getImageData(0, 0, outW, outH);

  if (needsPerspective) {
    const srcCopy = new Uint8ClampedArray(imageData.data);
    applyPerspectiveTilt(
      srcCopy,
      imageData.data,
      outW,
      outH,
      settings.tiltX,
      settings.tiltY
    );
  }

  applyColorAdjustments(
    imageData.data,
    settings.brightness,
    settings.contrast,
    settings.saturation
  );

  if (settings.sharpness > 0) {
    const srcCopy = new Uint8ClampedArray(imageData.data);
    applySharpen3x3(
      srcCopy,
      imageData.data,
      outW,
      outH,
      (settings.sharpness / 100) * 1.25
    );
  }

  ctx.putImageData(imageData, 0, 0);
}

export async function exportEditedImageBlob(
  img: HTMLImageElement,
  settings: EditorSettings,
  scalePercent: number,
  format: EditorExportFormat,
  quality: number,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  onProgress?.(10);
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;

  const sx = settings.crop ? Math.round(settings.crop.x * natW) : 0;
  const sy = settings.crop ? Math.round(settings.crop.y * natH) : 0;
  const sw = settings.crop ? Math.max(1, Math.round(settings.crop.width * natW)) : natW;
  const sh = settings.crop ? Math.max(1, Math.round(settings.crop.height * natH)) : natH;

  const swapped = settings.rotation === 90 || settings.rotation === 270;
  const baseW = swapped ? sh : sw;
  const baseH = swapped ? sw : sh;
  const factor = scalePercent / 100;
  const outW = Math.max(1, Math.round(baseW * factor));
  const outH = Math.max(1, Math.round(baseH * factor));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas context unavailable');

  if (format === 'jpg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
  }

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate(((settings.rotation + settings.tiltAngle) * Math.PI) / 180);
  ctx.scale(settings.flipH ? -1 : 1, settings.flipV ? -1 : 1);
  const drawW = swapped ? outH : outW;
  const drawH = swapped ? outW : outH;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  let erasedTempCanvas: HTMLCanvasElement | null = null;
  if (settings.eraserStrokes && settings.eraserStrokes.length > 0) {
    const erased = createErasedSourceCanvas(img, settings.eraserStrokes);
    erasedTempCanvas = erased.canvas;
    ctx.drawImage(erasedTempCanvas, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  } else {
    ctx.drawImage(img, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  }
  ctx.restore();
  if (erasedTempCanvas) {
    erasedTempCanvas.width = 0;
    erasedTempCanvas.height = 0;
  }

  onProgress?.(30);
  await yieldToBrowser();

  const needsPerspective = settings.tiltX !== 0 || settings.tiltY !== 0;
  const needsPixels =
    needsPerspective ||
    settings.brightness !== 0 ||
    settings.contrast !== 0 ||
    settings.saturation !== 0 ||
    settings.sharpness > 0;

  if (needsPixels) {
    const imageData = ctx.getImageData(0, 0, outW, outH);

    if (needsPerspective) {
      const srcCopy = new Uint8ClampedArray(imageData.data);
      const chunk = 128;
      for (let row = 0; row < outH; row += chunk) {
        const end = Math.min(outH, row + chunk);
        applyPerspectiveTilt(
          srcCopy,
          imageData.data,
          outW,
          outH,
          settings.tiltX,
          settings.tiltY,
          row,
          end
        );
        onProgress?.(30 + Math.round((end / outH) * 20));
        await yieldToBrowser();
      }
    }

    applyColorAdjustments(
      imageData.data,
      settings.brightness,
      settings.contrast,
      settings.saturation
    );
    onProgress?.(60);
    await yieldToBrowser();

    if (settings.sharpness > 0) {
      const srcCopy = new Uint8ClampedArray(imageData.data);
      const chunk = 128;
      const strength = (settings.sharpness / 100) * 1.25;
      for (let row = 0; row < outH; row += chunk) {
        const end = Math.min(outH, row + chunk);
        applySharpen3x3(srcCopy, imageData.data, outW, outH, strength, row, end);
        onProgress?.(60 + Math.round((end / outH) * 28));
        await yieldToBrowser();
      }
    }
    ctx.putImageData(imageData, 0, 0);
  }

  onProgress?.(92);
  const mime =
    format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to export image'))),
      mime,
      format === 'png' ? undefined : quality
    );
  });

  canvas.width = 0;
  canvas.height = 0;
  onProgress?.(100);
  return blob;
}

export function createAnalysisThumbnailBase64(
  img: HTMLImageElement,
  maxDim = 768
): { base64: string; mimeType: string } {
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  canvas.width = 0;
  canvas.height = 0;
  return {
    base64: dataUrl.split(',')[1] || '',
    mimeType: 'image/jpeg',
  };
}

function applyWarmthAdjustment(data: Uint8ClampedArray, warmth: number): void {
  if (warmth === 0) return;
  const shift = warmth * 0.55;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = clampByte(data[i] + shift);
    data[i + 2] = clampByte(data[i + 2] - shift);
  }
}

export function renderEnhancePreviewToCanvas(
  img: HTMLImageElement,
  targetCanvas: HTMLCanvasElement,
  options: EnhanceOptions,
  maxDimension = 960,
  maxUpscale = 1
): void {
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  const scale = Math.min(maxUpscale, maxDimension / Math.max(natW, natH));
  const outW = Math.max(1, Math.round(natW * scale));
  const outH = Math.max(1, Math.round(natH * scale));

  targetCanvas.width = outW;
  targetCanvas.height = outH;
  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (scale > 1.45) {
    const midW = Math.max(1, Math.round(natW * 1.414));
    const midH = Math.max(1, Math.round(natH * 1.414));
    const midCanvas = document.createElement('canvas');
    midCanvas.width = midW;
    midCanvas.height = midH;
    const midCtx = midCanvas.getContext('2d');
    if (midCtx) {
      midCtx.imageSmoothingEnabled = true;
      midCtx.imageSmoothingQuality = 'high';
      midCtx.drawImage(img, 0, 0, midW, midH);
      ctx.drawImage(midCanvas, 0, 0, outW, outH);
      midCanvas.width = 0;
      midCanvas.height = 0;
    } else {
      ctx.drawImage(img, 0, 0, outW, outH);
    }
  } else {
    ctx.drawImage(img, 0, 0, outW, outH);
  }

  const needsWork =
    options.denoise > 0 ||
    options.sharpen > 0 ||
    options.brightness !== 0 ||
    options.contrast !== 0 ||
    options.saturation !== 0 ||
    options.warmth !== 0;

  if (!needsWork) return;

  const imageData = ctx.getImageData(0, 0, outW, outH);
  const pixels = imageData.data;

  // 1. Fast 3x3 edge-preserving denoise
  if (options.denoise > 0) {
    const src = new Uint8ClampedArray(pixels);
    const strength = options.denoise / 100;
    const colorThreshold = 14 + strength * 42;
    const blend = 0.25 + strength * 0.65;

    for (let y = 0; y < outH; y++) {
      const y0 = y > 0 ? y - 1 : 0;
      const y2 = y < outH - 1 ? y + 1 : outH - 1;
      for (let x = 0; x < outW; x++) {
        const x0 = x > 0 ? x - 1 : 0;
        const x2 = x < outW - 1 ? x + 1 : outW - 1;

        const cIdx = (y * outW + x) * 4;
        const cr = src[cIdx];
        const cg = src[cIdx + 1];
        const cb = src[cIdx + 2];

        let sumR = cr * 1.5;
        let sumG = cg * 1.5;
        let sumB = cb * 1.5;
        let sumW = 1.5;

        const n0 = (y0 * outW + x) * 4;
        const n1 = (y2 * outW + x) * 4;
        const n2 = (y * outW + x0) * 4;
        const n3 = (y * outW + x2) * 4;

        const neighbors = [n0, n1, n2, n3];
        for (let n = 0; n < 4; n++) {
          const nIdx = neighbors[n];
          const nr = src[nIdx];
          const ng = src[nIdx + 1];
          const nb = src[nIdx + 2];
          const diff =
            (Math.abs(nr - cr) + Math.abs(ng - cg) + Math.abs(nb - cb)) * 0.3333;
          if (diff < colorThreshold) {
            const w = 1 - diff / colorThreshold;
            sumR += nr * w;
            sumG += ng * w;
            sumB += nb * w;
            sumW += w;
          }
        }

        pixels[cIdx] = clampByte(cr + (sumR / sumW - cr) * blend);
        pixels[cIdx + 1] = clampByte(cg + (sumG / sumW - cg) * blend);
        pixels[cIdx + 2] = clampByte(cb + (sumB / sumW - cb) * blend);
      }
    }
  }

  // 2. Tone & color adjustments
  applyColorAdjustments(
    pixels,
    options.brightness,
    options.contrast,
    options.saturation
  );
  applyWarmthAdjustment(pixels, options.warmth);

  // 3. Fast unsharp mask sharpening
  if (options.sharpen > 0) {
    const src = new Uint8ClampedArray(pixels);
    const sharpAmount = (options.sharpen / 100) * 1.55;

    for (let y = 0; y < outH; y++) {
      const y0 = y > 0 ? y - 1 : 0;
      const y2 = y < outH - 1 ? y + 1 : outH - 1;
      for (let x = 0; x < outW; x++) {
        const x0 = x > 0 ? x - 1 : 0;
        const x2 = x < outW - 1 ? x + 1 : outW - 1;

        const idx = (y * outW + x) * 4;
        const top = (y0 * outW + x) * 4;
        const bot = (y2 * outW + x) * 4;
        const lft = (y * outW + x0) * 4;
        const rgt = (y * outW + x2) * 4;

        for (let c = 0; c < 3; c++) {
          const blur =
            (src[idx + c] * 4 +
              src[top + c] +
              src[bot + c] +
              src[lft + c] +
              src[rgt + c]) /
            8;
          const detail = src[idx + c] - blur;
          if (Math.abs(detail) > 1.5) {
            pixels[idx + c] = clampByte(src[idx + c] + detail * sharpAmount);
          }
        }
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

export async function enhanceImage2x(
  img: HTMLImageElement,
  options: EnhanceOptions,
  onProgress?: (pct: number) => void
): Promise<{ canvas: HTMLCanvasElement; previewUrl: string; width: number; height: number }> {
  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;
  const targetW = srcW * 2;
  const targetH = srcH * 2;

  onProgress?.(5);
  await yieldToBrowser();

  // Multi-step 2x upscale (1x -> 1.41x -> 2x) for cleaner edge interpolation
  const midW = Math.round(srcW * 1.414);
  const midH = Math.round(srcH * 1.414);

  const midCanvas = document.createElement('canvas');
  midCanvas.width = midW;
  midCanvas.height = midH;
  const midCtx = midCanvas.getContext('2d');
  if (!midCtx) throw new Error('Canvas unavailable');
  midCtx.imageSmoothingEnabled = true;
  midCtx.imageSmoothingQuality = 'high';
  midCtx.drawImage(img, 0, 0, midW, midH);

  onProgress?.(15);
  await yieldToBrowser();

  const outCanvas = document.createElement('canvas');
  outCanvas.width = targetW;
  outCanvas.height = targetH;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) throw new Error('Canvas unavailable');
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(midCanvas, 0, 0, targetW, targetH);

  // Release intermediate canvas
  midCanvas.width = 0;
  midCanvas.height = 0;

  onProgress?.(25);
  await yieldToBrowser();

  const imageData = outCtx.getImageData(0, 0, targetW, targetH);
  const pixels = imageData.data;

  // Step 1: Fast edge-preserving bilateral-style denoise (25% -> 60%)
  if (options.denoise > 0) {
    const src = new Uint8ClampedArray(pixels);
    const strength = options.denoise / 100; // 0..1
    const colorThreshold = 14 + strength * 42; // range sensitivity
    const blend = 0.25 + strength * 0.65;
    const chunkRows = 96;

    for (let startY = 0; startY < targetH; startY += chunkRows) {
      const endY = Math.min(targetH, startY + chunkRows);
      for (let y = startY; y < endY; y++) {
        const y0 = y > 0 ? y - 1 : 0;
        const y2 = y < targetH - 1 ? y + 1 : targetH - 1;
        for (let x = 0; x < targetW; x++) {
          const x0 = x > 0 ? x - 1 : 0;
          const x2 = x < targetW - 1 ? x + 1 : targetW - 1;

          const cIdx = (y * targetW + x) * 4;
          const cr = src[cIdx];
          const cg = src[cIdx + 1];
          const cb = src[cIdx + 2];

          let sumR = cr * 1.5;
          let sumG = cg * 1.5;
          let sumB = cb * 1.5;
          let sumW = 1.5;

          const neighbors = [
            (y0 * targetW + x0) * 4,
            (y0 * targetW + x) * 4,
            (y0 * targetW + x2) * 4,
            (y * targetW + x0) * 4,
            (y * targetW + x2) * 4,
            (y2 * targetW + x0) * 4,
            (y2 * targetW + x) * 4,
            (y2 * targetW + x2) * 4,
          ];

          for (let n = 0; n < 8; n++) {
            const nIdx = neighbors[n];
            const nr = src[nIdx];
            const ng = src[nIdx + 1];
            const nb = src[nIdx + 2];
            const diff =
              (Math.abs(nr - cr) + Math.abs(ng - cg) + Math.abs(nb - cb)) * 0.3333;
            if (diff < colorThreshold) {
              const w = 1 - diff / colorThreshold;
              sumR += nr * w;
              sumG += ng * w;
              sumB += nb * w;
              sumW += w;
            }
          }

          const avgR = sumR / sumW;
          const avgG = sumG / sumW;
          const avgB = sumB / sumW;

          pixels[cIdx] = clampByte(cr + (avgR - cr) * blend);
          pixels[cIdx + 1] = clampByte(cg + (avgG - cg) * blend);
          pixels[cIdx + 2] = clampByte(cb + (avgB - cb) * blend);
        }
      }
      onProgress?.(25 + Math.round((endY / targetH) * 35));
      await yieldToBrowser();
    }
  } else {
    onProgress?.(60);
  }

  // Step 2: Tone & Color Adjustments (AI or Manual) (60% -> 68%)
  applyColorAdjustments(
    pixels,
    options.brightness,
    options.contrast,
    options.saturation
  );
  applyWarmthAdjustment(pixels, options.warmth);
  onProgress?.(68);
  await yieldToBrowser();

  // Step 3: Unsharp Mask Sharpening with micro-coring (68% -> 94%)
  if (options.sharpen > 0) {
    const src = new Uint8ClampedArray(pixels);
    const sharpAmount = (options.sharpen / 100) * 1.55;
    const chunkRows = 96;

    for (let startY = 0; startY < targetH; startY += chunkRows) {
      const endY = Math.min(targetH, startY + chunkRows);
      for (let y = startY; y < endY; y++) {
        const y0 = y > 0 ? y - 1 : 0;
        const y2 = y < targetH - 1 ? y + 1 : targetH - 1;
        for (let x = 0; x < targetW; x++) {
          const x0 = x > 0 ? x - 1 : 0;
          const x2 = x < targetW - 1 ? x + 1 : targetW - 1;

          const idx = (y * targetW + x) * 4;
          const top = (y0 * targetW + x) * 4;
          const bot = (y2 * targetW + x) * 4;
          const lft = (y * targetW + x0) * 4;
          const rgt = (y * targetW + x2) * 4;

          for (let c = 0; c < 3; c++) {
            const blur =
              (src[idx + c] * 4 +
                src[top + c] +
                src[bot + c] +
                src[lft + c] +
                src[rgt + c]) /
              8;
            const detail = src[idx + c] - blur;
            // Subtle coring prevents amplifying flat-area noise
            if (Math.abs(detail) > 1.5) {
              pixels[idx + c] = clampByte(src[idx + c] + detail * sharpAmount);
            }
          }
        }
      }
      onProgress?.(68 + Math.round((endY / targetH) * 26));
      await yieldToBrowser();
    }
  } else {
    onProgress?.(94);
  }

  outCtx.putImageData(imageData, 0, 0);
  onProgress?.(97);

  const blob = await new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Preview creation failed'))),
      'image/png'
    );
  });

  const previewUrl = URL.createObjectURL(blob);
  onProgress?.(100);
  return {
    canvas: outCanvas,
    previewUrl,
    width: targetW,
    height: targetH,
  };
}
