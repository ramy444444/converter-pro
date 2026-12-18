export type Language = 'en' | 'ar';
export type ThemeMode = 'dark' | 'light' | 'system';

export type ActiveTab =
  | 'images-to-pdf'
  | 'pdf-to-images'
  | 'editor'
  | 'enhance'
  | 'translate'
  | 'settings';

export type PageSizeOption = 'A3' | 'A4' | 'A5' | 'Letter' | 'fit';
export type OrientationOption = 'auto' | 'portrait' | 'landscape';
export type MarginOption = 'none' | 'small' | 'medium' | 'large';

export interface ImageFileItem {
  id: string;
  file: File;
  name: string;
  url: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface PdfConversionOptions {
  pageSize: PageSizeOption;
  orientation: OrientationOption;
  margin: MarginOption;
}

export type PdfExportFormat = 'png' | 'jpg';
export type PdfDpiOption = 150 | 300 | 600;

export interface CropRect {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  width: number; // normalized 0..1
  height: number; // normalized 0..1
}

export type EditorExportFormat = 'png' | 'jpg' | 'webp';
export type ImageEraserFillMode = 'auto' | 'white' | 'transparent';

export interface ImageEraserStroke {
  id: string;
  size: number; // relative to max(width, height) * 1000
  fillMode: ImageEraserFillMode;
  sampledColor?: string;
  points: { x: number; y: number }[]; // normalized 0..1 in source image coordinates
}

export interface EditorSettings {
  rotation: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  tiltAngle: number; // -30..30 degrees
  tiltX: number; // -30..30 horizontal perspective tilt (left/right)
  tiltY: number; // -30..30 vertical perspective tilt (up/down)
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  sharpness: number; // 0..100
  crop: CropRect | null;
  eraserStrokes: ImageEraserStroke[];
}

export type AiEnhancePreset = 'auto' | 'vivid' | 'portrait' | 'lowlight' | 'document';

export interface EnhanceOptions {
  denoise: number; // 0..100
  sharpen: number; // 0..100
  brightness: number; // -50..50
  contrast: number; // -50..50
  saturation: number; // -50..50
  warmth: number; // -50..50
}

export type TranslateSourceLang = 'auto' | 'ar' | 'en';
export type TranslateTargetLang = 'ar' | 'en';
export type TranslateTone = 'natural' | 'formal' | 'concise';

export type EditorMode = 'image' | 'pdf';
export type WatermarkRemovalMode = 'all' | 'gray' | 'colored';
export type PdfAnnotationTool =
  | 'select'
  | 'crop'
  | 'eraser'
  | 'watermark-erase'
  | 'whiteout'
  | 'text'
  | 'highlight'
  | 'draw';

export interface PdfBoxAnnotation {
  id: string;
  kind: 'watermark-erase' | 'whiteout' | 'highlight';
  x: number; // normalized 0..1 on current page view
  y: number;
  width: number;
  height: number;
  color?: string;
}

export interface PdfTextAnnotation {
  id: string;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  text: string;
  fontSize: number; // normalized fraction of height * 1000 (e.g. 24 -> ~2.4% of height)
  color: string;
}

export interface PdfDrawStroke {
  id: string;
  color: string;
  width: number; // normalized 1..12
  points: { x: number; y: number }[];
}

export interface PdfEraserStroke {
  id: string;
  size: number; // 6..80 scaled relative to page width
  fillMode: 'auto' | 'white';
  sampledColor?: string;
  points: { x: number; y: number }[];
}

export interface PdfPageEditState {
  id: string;
  sourceKind: 'pdf' | 'image';
  sourceDocId: string;
  sourcePageIndex: number; // 0-based for pdf, 0 for image
  labelPageNum: number;
  rotation: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  tiltAngle: number;
  tiltX: number;
  tiltY: number;
  crop: CropRect | null;
  watermarkEnabled: boolean;
  watermarkStrength: number; // 10..100
  watermarkMode: WatermarkRemovalMode;
  inkProtection: number; // 0..100
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  sharpness: number; // 0..100
  cleanScanBw: boolean;
  boxes: PdfBoxAnnotation[];
  texts: PdfTextAnnotation[];
  strokes: PdfDrawStroke[];
  eraserStrokes: PdfEraserStroke[];
}

