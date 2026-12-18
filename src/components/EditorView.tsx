import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Crop,
  Download,
  Eraser,
  Eye,
  FileImage,
  FlipHorizontal,
  FlipVertical,
  Image as ImageIcon,
  Languages,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  CropRect,
  EditorExportFormat,
  EditorMode,
  EditorSettings,
  ImageEraserFillMode,
  Language,
} from '../types';
import { TranslationDict } from '../i18n/translations';
import {
  computeOutputDimensions,
  exportEditedImageBlob,
  isSupportedImageFile,
  loadImageElement,
  renderEditedPreviewToCanvas,
  sampleSourceImageBackgroundColor,
  triggerDownload,
} from '../utils/imageProcessing';
import { DropZone } from './DropZone';
import { PageClearBar } from './PageClearBar';
import { PageUndoButton } from './PageUndoButton';
import { PdfEditorWorkspace } from './PdfEditorWorkspace';
import { ProgressBar } from './ProgressBar';
import { SliderResetButton } from './SliderResetButton';
import { ZoomHudBar } from './ZoomHudBar';
import { useStageZoom } from '../hooks/useStageZoom';

interface EditorViewProps {
  t: TranslationDict;
  lang: Language;
  jpgQuality: number;
  incomingFile?: { file: File; nonce: number } | null;
  onHasImageChange?: (has: boolean) => void;
  onRegisterExporter?: (fn: (() => Promise<File | null>) | null) => void;
  onSendToTab?: (
    tab: 'images-to-pdf' | 'pdf-to-images' | 'enhance' | 'translate',
    file: File
  ) => void;
  onRegisterUndo?: (fn: (() => boolean) | null) => void;
}

interface ImageHistorySnapshot {
  settings: EditorSettings;
  scalePercent: number;
  exportFormat: EditorExportFormat;
}

const DEFAULT_SETTINGS: EditorSettings = {
  rotation: 0,
  flipH: false,
  flipV: false,
  tiltAngle: 0,
  tiltX: 0,
  tiltY: 0,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  sharpness: 0,
  crop: null,
  eraserStrokes: [],
};

function cloneEditorSettings(s: EditorSettings): EditorSettings {
  return {
    ...s,
    crop: s.crop ? { ...s.crop } : null,
    eraserStrokes: s.eraserStrokes.map((st) => ({
      ...st,
      points: st.points.map((p) => ({ ...p })),
    })),
  };
}

type CropDragMode =
  | { type: 'new'; startX: number; startY: number }
  | { type: 'move'; startX: number; startY: number; initial: CropRect }
  | { type: 'nw' | 'ne' | 'sw' | 'se'; startX: number; startY: number; initial: CropRect };

function mapDisplayPointToSourceImage(
  u: number,
  v: number,
  currentCrop: CropRect | null,
  rotation: 0 | 90 | 180 | 270,
  flipH: boolean,
  flipV: boolean
): { x: number; y: number } {
  const base = currentCrop ?? { x: 0, y: 0, width: 1, height: 1 };
  const du = u - 0.5;
  const dv = v - 0.5;
  let fx = du;
  let fy = dv;
  if (rotation === 90) {
    fx = dv;
    fy = -du;
  } else if (rotation === 180) {
    fx = -du;
    fy = -dv;
  } else if (rotation === 270) {
    fx = -dv;
    fy = du;
  }
  const a = 0.5 + (flipH ? -fx : fx);
  const b = 0.5 + (flipV ? -fy : fy);
  return {
    x: Math.max(0, Math.min(1, base.x + a * base.width)),
    y: Math.max(0, Math.min(1, base.y + b * base.height)),
  };
}

function mapDisplayRectToSourceCrop(
  rect: CropRect,
  currentCrop: CropRect | null,
  rotation: 0 | 90 | 180 | 270,
  flipH: boolean,
  flipV: boolean
): CropRect {
  const p1 = mapDisplayPointToSourceImage(rect.x, rect.y, currentCrop, rotation, flipH, flipV);
  const p2 = mapDisplayPointToSourceImage(
    rect.x + rect.width,
    rect.y + rect.height,
    currentCrop,
    rotation,
    flipH,
    flipV
  );

  const minX = Math.max(0, Math.min(p1.x, p2.x));
  const maxX = Math.min(1, Math.max(p1.x, p2.x));
  const minY = Math.max(0, Math.min(p1.y, p2.y));
  const maxY = Math.min(1, Math.max(p1.y, p2.y));

  return {
    x: minX,
    y: minY,
    width: Math.max(0.02, maxX - minX),
    height: Math.max(0.02, maxY - minY),
  };
}

export const EditorView: React.FC<EditorViewProps> = ({
  t,
  lang,
  jpgQuality,
  incomingFile,
  onHasImageChange,
  onRegisterExporter,
  onSendToTab,
  onRegisterUndo,
}) => {
  const [editorMode, setEditorMode] = useState<EditorMode>('image');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfMeta, setPdfMeta] = useState<{ fileName: string; pageCount: number }>({
    fileName: '',
    pageCount: 0,
  });

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>('');
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);

  const [settings, setSettings] = useState<EditorSettings>(DEFAULT_SETTINGS);
  const [showOriginal, setShowOriginal] = useState(false);
  const [scalePercent, setScalePercent] = useState<number>(100);
  const [exportFormat, setExportFormat] = useState<EditorExportFormat>('png');

  // Image Undo stack
  const [imageUndoStack, setImageUndoStack] = useState<ImageHistorySnapshot[]>([]);
  const lastSliderHistoryTimeRef = useRef<number>(0);

  // PDF Undo delegation
  const pdfUndoFnRef = useRef<(() => boolean) | null>(null);
  const [pdfCanUndo, setPdfCanUndo] = useState<boolean>(false);

  // Crop state
  const [isCropping, setIsCropping] = useState(false);
  const [draftCrop, setDraftCrop] = useState<CropRect>({
    x: 0.1,
    y: 0.1,
    width: 0.8,
    height: 0.8,
  });

  // Eraser state
  const [isErasing, setIsErasing] = useState(false);
  const [eraserSize, setEraserSize] = useState<number>(28);
  const [eraserFillMode, setEraserFillMode] = useState<ImageEraserFillMode>('auto');
  const [draftEraserDisplayPoints, setDraftEraserDisplayPoints] = useState<
    { x: number; y: number }[] | null
  >(null);
  const [draftEraserColor, setDraftEraserColor] = useState<string>('#FFFFFF');
  const [eraserCursorPos, setEraserCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [overlayBoxSize, setOverlayBoxSize] = useState<{ w: number; h: number }>({
    w: 600,
    h: 400,
  });

  const cropDragRef = useRef<CropDragMode | null>(null);
  const eraserSourcePointsRef = useRef<{ x: number; y: number }[] | null>(null);
  const eraserActiveRef = useRef<boolean>(false);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const urlRef = useRef<string | null>(null);
  urlRef.current = imageUrl;
  const lastIncomingNonceRef = useRef<number>(-1);

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  const pushImageHistory = useCallback(
    (debounce = false) => {
      const now = Date.now();
      if (debounce && now - lastSliderHistoryTimeRef.current < 400) {
        return;
      }
      lastSliderHistoryTimeRef.current = now;
      setImageUndoStack((prev) => [
        ...prev.slice(-29),
        {
          settings: cloneEditorSettings(settings),
          scalePercent,
          exportFormat,
        },
      ]);
    },
    [settings, scalePercent, exportFormat]
  );

  const handleImageUndo = useCallback((): boolean => {
    if (imageUndoStack.length === 0) return false;
    const target = imageUndoStack[imageUndoStack.length - 1];
    setImageUndoStack((prev) => prev.slice(0, -1));
    setSettings(cloneEditorSettings(target.settings));
    setScalePercent(target.scalePercent);
    setExportFormat(target.exportFormat);
    setIsCropping(false);
    setShowOriginal(false);
    return true;
  }, [imageUndoStack]);

  const registerPdfUndo = useCallback((fn: (() => boolean) | null) => {
    pdfUndoFnRef.current = fn;
  }, []);

  const canUndoCurrent = editorMode === 'pdf' ? pdfCanUndo : imageUndoStack.length > 0;

  const handleActiveUndo = useCallback((): boolean => {
    if (editorMode === 'pdf') {
      return pdfUndoFnRef.current ? pdfUndoFnRef.current() : false;
    }
    return handleImageUndo();
  }, [editorMode, handleImageUndo]);

  const activeUndoRef = useRef<() => boolean>(handleActiveUndo);
  activeUndoRef.current = handleActiveUndo;

  useEffect(() => {
    onRegisterUndo?.(() => activeUndoRef.current());
    return () => onRegisterUndo?.(null);
  }, [onRegisterUndo]);

  const baseDisplayDims = useMemo(() => {
    if (!imgEl) return { width: 400, height: 300 };
    return computeOutputDimensions(
      imgEl.naturalWidth,
      imgEl.naturalHeight,
      showOriginal ? DEFAULT_SETTINGS : settings,
      100
    );
  }, [imgEl, settings, showOriginal]);

  const stageZoom = useStageZoom({
    contentWidth: baseDisplayDims.width,
    contentHeight: baseDisplayDims.height,
    enabled: editorMode === 'image' && Boolean(imgEl),
    canPan: !isCropping && !isErasing,
  });

  const resetStageZoom = stageZoom.resetZoom;

  const clearEditorFile = useCallback(() => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
    }
    setImageUrl(null);
    setImageName('');
    setImgEl(null);
    setPdfFile(null);
    setPdfMeta({ fileName: '', pageCount: 0 });
    setEditorMode('image');
    setSettings(DEFAULT_SETTINGS);
    setImageUndoStack([]);
    setPdfCanUndo(false);
    setShowOriginal(false);
    setIsCropping(false);
    setIsErasing(false);
    setScalePercent(100);
    setErrorMsg(null);
    resetStageZoom();
  }, [resetStageZoom]);

  const loadSelectedFile = useCallback(
    async (file: File) => {
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      const isImg = isSupportedImageFile(file);

      if (!isPdf && !isImg) {
        setErrorMsg(t.common.errorInvalidFile);
        return;
      }

      setErrorMsg(null);

      if (isPdf) {
        if (urlRef.current) {
          URL.revokeObjectURL(urlRef.current);
        }
        setImageUrl(null);
        setImageName('');
        setImgEl(null);
        setSettings(DEFAULT_SETTINGS);
        setImageUndoStack([]);
        setIsCropping(false);
        setIsErasing(false);
        setShowOriginal(false);
        setPdfFile(file);
        setPdfMeta({ fileName: file.name, pageCount: 0 });
        setEditorMode('pdf');
        resetStageZoom();
        return;
      }

      const nextUrl = URL.createObjectURL(file);
      try {
        const loaded = await loadImageElement(nextUrl);
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        setPdfFile(null);
        setPdfMeta({ fileName: '', pageCount: 0 });
        setPdfCanUndo(false);
        setEditorMode('image');
        setImageUrl(nextUrl);
        setImageName(file.name);
        setImgEl(loaded);
        setSettings(DEFAULT_SETTINGS);
        setImageUndoStack([]);
        setShowOriginal(false);
        setIsCropping(false);
        setIsErasing(false);
        setScalePercent(100);
        resetStageZoom();
      } catch {
        URL.revokeObjectURL(nextUrl);
        setErrorMsg(t.common.errorInvalidFile);
      }
    },
    [t.common.errorInvalidFile, resetStageZoom]
  );

  const handleFiles = async (fileList: FileList | File[]) => {
    const file = fileList[0];
    if (!file) return;
    await loadSelectedFile(file);
  };

  useEffect(() => {
    if (!incomingFile || incomingFile.nonce === lastIncomingNonceRef.current) return;
    lastIncomingNonceRef.current = incomingFile.nonce;
    void loadSelectedFile(incomingFile.file);
  }, [incomingFile, loadSelectedFile]);

  const hasLoadedFile = Boolean(imgEl) || Boolean(pdfFile);

  useEffect(() => {
    onHasImageChange?.(hasLoadedFile);
  }, [hasLoadedFile, onHasImageChange]);

  const exporterRef = useRef<() => Promise<File | null>>(async () => null);
  exporterRef.current = async () => {
    if (!imgEl) return null;
    const blob = await exportEditedImageBlob(
      imgEl,
      settings,
      scalePercent,
      'png',
      jpgQuality
    );
    const base = imageName.replace(/\.[^.]+$/, '') || 'edited-image';
    return new File([blob], `${base}_edited.png`, { type: 'image/png' });
  };

  useEffect(() => {
    if (editorMode === 'image') {
      onRegisterExporter?.(() => exporterRef.current());
      return () => onRegisterExporter?.(null);
    }
    return undefined;
  }, [onRegisterExporter, editorMode]);

  // Re-render preview canvas whenever image, settings, or zoom changes
  useEffect(() => {
    if (!imgEl || !canvasRef.current) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const targetMaxDim = Math.min(
      2600,
      Math.max(1200, Math.round(Math.max(stageZoom.boxSize.width, stageZoom.boxSize.height) * dpr))
    );
    const frame = requestAnimationFrame(() => {
      if (!canvasRef.current) return;
      renderEditedPreviewToCanvas(
        imgEl,
        canvasRef.current,
        showOriginal ? DEFAULT_SETTINGS : settings,
        targetMaxDim
      );
      const rect = canvasRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setOverlayBoxSize({ w: rect.width, h: rect.height });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [imgEl, settings, showOriginal, stageZoom.boxSize.width, stageZoom.boxSize.height]);

  // Keep overlay box size synced with zoomed stage dimensions
  useEffect(() => {
    if (stageZoom.boxSize.width > 0 && stageZoom.boxSize.height > 0) {
      setOverlayBoxSize({ w: stageZoom.boxSize.width, h: stageZoom.boxSize.height });
    }
  }, [stageZoom.boxSize.width, stageZoom.boxSize.height]);

  const outputDims = useMemo(() => {
    if (!imgEl) return { width: 0, height: 0 };
    return computeOutputDimensions(
      imgEl.naturalWidth,
      imgEl.naturalHeight,
      settings,
      scalePercent
    );
  }, [imgEl, settings, scalePercent]);

  const rotateLeft = () => {
    setIsCropping(false);
    setIsErasing(false);
    pushImageHistory();
    setSettings((s) => ({
      ...s,
      rotation: ((s.rotation + 270) % 360) as 0 | 90 | 180 | 270,
    }));
  };

  const rotateRight = () => {
    setIsCropping(false);
    setIsErasing(false);
    pushImageHistory();
    setSettings((s) => ({
      ...s,
      rotation: ((s.rotation + 90) % 360) as 0 | 90 | 180 | 270,
    }));
  };

  const toggleFlipH = () => {
    setIsCropping(false);
    setIsErasing(false);
    pushImageHistory();
    setSettings((s) => ({ ...s, flipH: !s.flipH }));
  };

  const toggleFlipV = () => {
    setIsCropping(false);
    setIsErasing(false);
    pushImageHistory();
    setSettings((s) => ({ ...s, flipV: !s.flipV }));
  };

  const startCropping = () => {
    setShowOriginal(false);
    setIsErasing(false);
    setDraftCrop({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
    setIsCropping(true);
  };

  const applyCrop = () => {
    pushImageHistory();
    const mapped = mapDisplayRectToSourceCrop(
      draftCrop,
      settings.crop,
      settings.rotation,
      settings.flipH,
      settings.flipV
    );
    setSettings((s) => ({ ...s, crop: mapped }));
    setIsCropping(false);
  };

  const toggleErasing = () => {
    if (isErasing) {
      setIsErasing(false);
      return;
    }
    setShowOriginal(false);
    setIsCropping(false);
    setIsErasing(true);
  };

  const getNormalizedCoords = (clientX: number, clientY: number): [number, number] => {
    const el = overlayRef.current;
    if (!el) return [0, 0];
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setOverlayBoxSize((prev) =>
        Math.abs(prev.w - rect.width) > 1 || Math.abs(prev.h - rect.height) > 1
          ? { w: rect.width, h: rect.height }
          : prev
      );
    }
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return [x, y];
  };

  const handleOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const [x, y] = getNormalizedCoords(e.clientX, e.clientY);

    if (isErasing && imgEl) {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      const srcPt = mapDisplayPointToSourceImage(
        x,
        y,
        settings.crop,
        settings.rotation,
        settings.flipH,
        settings.flipV
      );
      const sampled =
        eraserFillMode === 'auto'
          ? sampleSourceImageBackgroundColor(imgEl, srcPt.x, srcPt.y)
          : eraserFillMode === 'white'
          ? '#FFFFFF'
          : 'rgba(250, 204, 21, 0.55)';

      eraserActiveRef.current = true;
      eraserSourcePointsRef.current = [srcPt];
      setDraftEraserColor(sampled);
      setDraftEraserDisplayPoints([{ x, y }]);
      setEraserCursorPos({ x, y });
      return;
    }

    if (!isCropping) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    const inside =
      x >= draftCrop.x &&
      x <= draftCrop.x + draftCrop.width &&
      y >= draftCrop.y &&
      y <= draftCrop.y + draftCrop.height;

    if (inside) {
      cropDragRef.current = {
        type: 'move',
        startX: x,
        startY: y,
        initial: { ...draftCrop },
      };
    } else {
      cropDragRef.current = { type: 'new', startX: x, startY: y };
      setDraftCrop({ x, y, width: 0.02, height: 0.02 });
    }
  };

  const handleCornerPointerDown = (
    corner: 'nw' | 'ne' | 'sw' | 'se',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    e.preventDefault();
    overlayRef.current?.setPointerCapture(e.pointerId);
    const [x, y] = getNormalizedCoords(e.clientX, e.clientY);
    cropDragRef.current = {
      type: corner,
      startX: x,
      startY: y,
      initial: { ...draftCrop },
    };
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const [x, y] = getNormalizedCoords(e.clientX, e.clientY);

    if (isErasing) {
      setEraserCursorPos({ x, y });
      if (eraserActiveRef.current) {
        const srcPt = mapDisplayPointToSourceImage(
          x,
          y,
          settings.crop,
          settings.rotation,
          settings.flipH,
          settings.flipV
        );
        if (eraserSourcePointsRef.current) {
          eraserSourcePointsRef.current.push(srcPt);
        } else {
          eraserSourcePointsRef.current = [srcPt];
        }
        setDraftEraserDisplayPoints((prev) => (prev ? [...prev, { x, y }] : [{ x, y }]));
      }
      return;
    }

    const drag = cropDragRef.current;
    if (!drag || !isCropping) return;
    const minSize = 0.05;

    if (drag.type === 'new') {
      const left = Math.min(drag.startX, x);
      const top = Math.min(drag.startY, y);
      const width = Math.max(minSize, Math.abs(x - drag.startX));
      const height = Math.max(minSize, Math.abs(y - drag.startY));
      setDraftCrop({
        x: Math.min(left, 1 - minSize),
        y: Math.min(top, 1 - minSize),
        width: Math.min(width, 1 - left),
        height: Math.min(height, 1 - top),
      });
    } else if (drag.type === 'move') {
      const dx = x - drag.startX;
      const dy = y - drag.startY;
      const nextX = Math.max(0, Math.min(1 - drag.initial.width, drag.initial.x + dx));
      const nextY = Math.max(0, Math.min(1 - drag.initial.height, drag.initial.y + dy));
      setDraftCrop({
        ...drag.initial,
        x: nextX,
        y: nextY,
      });
    } else {
      const init = drag.initial;
      let left = init.x;
      let top = init.y;
      let right = init.x + init.width;
      let bottom = init.y + init.height;

      if (drag.type === 'nw' || drag.type === 'sw') {
        left = Math.min(x, right - minSize);
      }
      if (drag.type === 'ne' || drag.type === 'se') {
        right = Math.max(x, left + minSize);
      }
      if (drag.type === 'nw' || drag.type === 'ne') {
        top = Math.min(y, bottom - minSize);
      }
      if (drag.type === 'sw' || drag.type === 'se') {
        bottom = Math.max(y, top + minSize);
      }

      setDraftCrop({
        x: Math.max(0, left),
        y: Math.max(0, top),
        width: Math.min(1, right) - Math.max(0, left),
        height: Math.min(1, bottom) - Math.max(0, top),
      });
    }
  };

  const handleOverlayPointerUp = () => {
    cropDragRef.current = null;

    if (eraserActiveRef.current) {
      eraserActiveRef.current = false;
      const srcPoints = eraserSourcePointsRef.current;
      eraserSourcePointsRef.current = null;

      if (srcPoints && srcPoints.length > 0 && imgEl) {
        pushImageHistory();
        const natW = imgEl.naturalWidth;
        const natH = imgEl.naturalHeight;
        const cropW = settings.crop ? settings.crop.width * natW : natW;
        const cropH = settings.crop ? settings.crop.height * natH : natH;
        const cropScaleRatio = Math.max(cropW, cropH) / Math.max(1, Math.max(natW, natH));
        const normalizedSize = Math.max(4, eraserSize * cropScaleRatio);

        setSettings((s) => ({
          ...s,
          eraserStrokes: [
            ...s.eraserStrokes,
            {
              id: `ier-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              size: normalizedSize,
              fillMode: eraserFillMode,
              sampledColor: eraserFillMode === 'auto' ? draftEraserColor : undefined,
              points: srcPoints,
            },
          ],
        }));
      }
      setDraftEraserDisplayPoints(null);
    }
  };

  const handleSave = async () => {
    if (!imgEl || isExporting) return;
    setIsExporting(true);
    setExportProgress(5);
    setErrorMsg(null);
    try {
      const blob = await exportEditedImageBlob(
        imgEl,
        settings,
        scalePercent,
        exportFormat,
        jpgQuality,
        setExportProgress
      );
      const base = imageName.replace(/\.[^.]+$/, '') || 'edited-image';
      triggerDownload(blob, `${base}_edited.${exportFormat}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setTimeout(() => {
        setIsExporting(false);
        setExportProgress(0);
      }, 400);
    }
  };

  const handleSendTo = async (target: 'images-to-pdf' | 'enhance' | 'translate') => {
    if (!imgEl || !onSendToTab || isExporting) return;
    setIsExporting(true);
    setExportProgress(10);
    setErrorMsg(null);
    try {
      const blob = await exportEditedImageBlob(
        imgEl,
        settings,
        scalePercent,
        'png',
        jpgQuality,
        setExportProgress
      );
      const base = imageName.replace(/\.[^.]+$/, '') || 'edited-image';
      const file = new File([blob], `${base}_edited.png`, { type: 'image/png' });
      onSendToTab(target, file);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setIsExporting(false);
      setExportProgress(0);
    }
  };

  const stepTilt = (axis: 'tiltX' | 'tiltY' | 'tiltAngle', delta: number) => {
    pushImageHistory();
    setSettings((s) => ({
      ...s,
      [axis]: Math.max(-30, Math.min(30, s[axis] + delta)),
    }));
  };

  const resetTilt = () => {
    pushImageHistory();
    setSettings((s) => ({
      ...s,
      tiltAngle: 0,
      tiltX: 0,
      tiltY: 0,
    }));
  };

  const hasTilt =
    settings.tiltAngle !== 0 || settings.tiltX !== 0 || settings.tiltY !== 0;

  const adjustmentSliders: {
    key: 'brightness' | 'contrast' | 'saturation' | 'sharpness';
    label: string;
    min: number;
    max: number;
  }[] = [
    { key: 'brightness', label: t.editor.brightness, min: -100, max: 100 },
    { key: 'contrast', label: t.editor.contrast, min: -100, max: 100 },
    { key: 'saturation', label: t.editor.saturation, min: -100, max: 100 },
    { key: 'sharpness', label: t.editor.sharpness, min: 0, max: 100 },
  ];

  const clearSummary = useMemo(() => {
    if (editorMode === 'pdf' && pdfFile) {
      return pdfMeta.pageCount > 0
        ? `${pdfMeta.fileName || pdfFile.name} · ${pdfMeta.pageCount} ${t.common.pages}`
        : pdfFile.name;
    }
    if (imgEl) {
      return `${imageName} · ${outputDims.width}×${outputDims.height} ${t.common.pixels}`;
    }
    return undefined;
  }, [
    editorMode,
    pdfFile,
    pdfMeta.fileName,
    pdfMeta.pageCount,
    imgEl,
    imageName,
    outputDims.width,
    outputDims.height,
    t.common.pages,
    t.common.pixels,
  ]);

  const eraserDiameterPx = Math.max(
    8,
    (eraserSize / 1000) * Math.max(overlayBoxSize.w, overlayBoxSize.h)
  );

  if (editorMode === 'pdf' && pdfFile) {
    return (
      <div className="flex-1 flex flex-col gap-3">
        <section className="bg-white dark:bg-[#25252B] rounded-2xl border border-black/[0.08] dark:border-white/[0.06] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <PageUndoButton
                canUndo={canUndoCurrent}
                onUndo={handleActiveUndo}
                label={t.common.undo}
              />
              <h1 className="text-lg font-bold text-[#141418] dark:text-white truncate max-w-md">
                {pdfFile.name}
              </h1>
            </div>
            {pdfMeta.pageCount > 0 && (
              <span className="text-xs font-medium text-[#5A5A68] dark:text-[#A8A8B6] tabular-nums">
                {pdfMeta.pageCount} {t.common.pages}
              </span>
            )}
          </div>

          <DropZone
            accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,image/bmp,image/gif,.jpg,.jpeg,.png,.webp,.bmp,.gif"
            compact
            title={t.editor.changeImage}
            subtitle={t.editor.dropSubtitle}
            onFilesSelected={handleFiles}
          />

          {errorMsg && (
            <div className="rounded-xl bg-red-500/12 border border-red-500/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}
        </section>

        <PdfEditorWorkspace
          t={t}
          lang={lang}
          initialFile={pdfFile}
          onRegisterExporter={onRegisterExporter}
          onSendToTab={onSendToTab}
          onError={setErrorMsg}
          onMetaChange={setPdfMeta}
          onRegisterUndo={registerPdfUndo}
          onCanUndoChange={setPdfCanUndo}
        />

        <PageClearBar
          t={t}
          hasFile={hasLoadedFile}
          fileSummary={clearSummary}
          onClear={clearEditorFile}
        />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col gap-3">
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4 items-stretch min-w-0">
        {/* Main Canvas Stage */}
        <section className="flex flex-col h-full min-w-0 bg-white dark:bg-[#25252B] rounded-2xl border border-black/[0.08] dark:border-white/[0.06] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <PageUndoButton
                canUndo={canUndoCurrent}
                onUndo={handleActiveUndo}
                label={t.common.undo}
              />
              <h1 className="text-lg font-bold text-[#141418] dark:text-white truncate max-w-md">
                {imgEl ? imageName : t.editor.title}
              </h1>
            </div>
            {imgEl && (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!isCropping && !isErasing) setShowOriginal((v) => !v);
                  }}
                  disabled={isCropping || isErasing}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                    showOriginal
                      ? 'bg-[#FACC15] text-[#141418]'
                      : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#1D1D24] dark:text-[#E4E4EC] hover:bg-[#E0E4EE] dark:hover:bg-[#3A3A44]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{t.editor.showOriginal}</span>
                </button>
                <span className="text-xs text-[#5A5A68] dark:text-[#9E9EAC] tabular-nums">
                  {outputDims.width}×{outputDims.height} {t.common.pixels}
                </span>
              </div>
            )}
          </div>

          <DropZone
            accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,image/bmp,image/gif,.jpg,.jpeg,.png,.webp,.bmp,.gif"
            compact={Boolean(imgEl)}
            title={imgEl ? t.editor.changeImage : t.editor.dropTitle}
            subtitle={t.editor.dropSubtitle}
            onFilesSelected={handleFiles}
          />

          {errorMsg && (
            <div className="rounded-xl bg-red-500/12 border border-red-500/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {!imgEl ? (
            <div className="flex-1 flex flex-col items-center justify-center rounded-2xl bg-[#F5F6FA] dark:bg-[#1E1E24] border border-black/[0.06] dark:border-white/[0.04] py-12 px-6 text-center min-h-[260px]">
              <div className="w-12 h-12 rounded-2xl bg-[#E4E7F0] dark:bg-[#2E2E36] text-[#5A5A68] dark:text-[#9A9AA8] flex items-center justify-center mx-auto mb-3">
                <ImageIcon className="w-6 h-6" />
              </div>
              <h2 className="text-base font-semibold text-[#141418] dark:text-white">{t.editor.emptyTitle}</h2>
              <p className="text-sm text-[#5A5A68] dark:text-[#9A9AA8] mt-1 max-w-md mx-auto">
                {t.editor.emptyDesc}
              </p>
            </div>
          ) : (
          <div className="flex-1 flex flex-col space-y-3 min-w-0 min-h-0">
            {isErasing && (
              <div className="rounded-xl bg-[#FACC15]/12 dark:bg-[#FACC15]/[0.08] border border-[#F59E0B]/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-medium text-[#78350F] dark:text-[#FDE68A]">
                  <Eraser className="w-4 h-4 shrink-0" />
                  <span>{t.editor.eraserHint}</span>
                </div>
                <div className="flex items-center gap-2">
                  {settings.eraserStrokes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        pushImageHistory();
                        setSettings((s) => ({ ...s, eraserStrokes: [] }));
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.editor.eraserClear}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsErasing(false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#60CDFF] hover:bg-[#77D5FF] text-xs font-bold text-[#141418] cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{t.editor.eraserDone}</span>
                  </button>
                </div>
              </div>
            )}

            {isCropping && (
              <div className="rounded-xl bg-[#F5F6FA] dark:bg-[#1E1E24] border border-[#F59E0B]/45 dark:border-[#FACC15]/40 px-4 py-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-[#22222A] dark:text-[#D6D6E2]">
                    {t.editor.cropHint}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsCropping(false)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#3A3A44] text-xs font-medium text-[#141418] dark:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>{t.editor.cancelCrop}</span>
                    </button>
                    <button
                      type="button"
                      onClick={applyCrop}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] text-xs font-semibold text-[#141418] cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{t.editor.applyCrop}</span>
                    </button>
                  </div>
                </div>

                {/* Quick Tilt Controls inside Crop Mode */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
                  <span className="text-xs font-semibold text-[#B45309] dark:text-[#FACC15]">
                    {t.editor.tiltTitle}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => stepTilt('tiltX', -5)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FACC15]/15 hover:bg-[#FACC15]/30 border border-[#F59E0B]/35 dark:border-[#FACC15]/30 text-xs font-semibold text-[#92400E] dark:text-[#FDE047] cursor-pointer transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>{t.editor.tiltLeft}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => stepTilt('tiltX', 5)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FACC15]/15 hover:bg-[#FACC15]/30 border border-[#F59E0B]/35 dark:border-[#FACC15]/30 text-xs font-semibold text-[#92400E] dark:text-[#FDE047] cursor-pointer transition-colors"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      <span>{t.editor.tiltRight}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => stepTilt('tiltY', 5)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FACC15]/15 hover:bg-[#FACC15]/30 border border-[#F59E0B]/35 dark:border-[#FACC15]/30 text-xs font-semibold text-[#92400E] dark:text-[#FDE047] cursor-pointer transition-colors"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                      <span>{t.editor.tiltUp}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => stepTilt('tiltY', -5)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FACC15]/15 hover:bg-[#FACC15]/30 border border-[#F59E0B]/35 dark:border-[#FACC15]/30 text-xs font-semibold text-[#92400E] dark:text-[#FDE047] cursor-pointer transition-colors"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                      <span>{t.editor.tiltDown}</span>
                    </button>
                    {hasTilt && (
                      <button
                        type="button"
                        onClick={resetTilt}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#B45309] dark:text-[#FACC15] hover:underline cursor-pointer"
                      >
                        {t.editor.resetTilt}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            <ZoomHudBar
              zoom={stageZoom.zoom}
              onZoomIn={() => stageZoom.stepZoom('in')}
              onZoomOut={() => stageZoom.stepZoom('out')}
              onReset={stageZoom.resetZoom}
              zoomInLabel={t.enhance.zoomIn}
              zoomOutLabel={t.enhance.zoomOut}
              resetLabel={t.enhance.zoomFit}
              hint={stageZoom.canDragPan ? t.common.panZoomHint : t.common.wheelZoomHint}
            />

            <div
              ref={stageZoom.viewportFrameRef}
              className="relative w-full h-[clamp(400px,calc(100vh-270px),620px)] rounded-2xl bg-[#EAECEF] dark:bg-[#16161B] border border-black/[0.06] dark:border-white/[0.06] overflow-hidden shrink-0"
            >
              <div
                dir="ltr"
                ref={stageZoom.scrollContainerRef}
                {...stageZoom.panHandlers}
                className={`absolute inset-0 overflow-auto flex select-none ${
                  stageZoom.canDragPan
                    ? stageZoom.isPanning
                      ? 'cursor-grabbing touch-none'
                      : 'cursor-grab touch-none'
                    : ''
                }`}
              >
                <div className="m-auto shrink-0" style={stageZoom.stageWrapStyle}>
                  <div
                    ref={stageZoom.stageRef}
                    style={{
                      width: `${stageZoom.boxSize.width}px`,
                      height: `${stageZoom.boxSize.height}px`,
                    }}
                    className="relative inline-flex items-center justify-center"
                  >
                    <canvas
                      ref={canvasRef}
                      className="w-full h-full rounded-lg shadow-xl block"
                    />

                {(isCropping || isErasing) && (
                  <div
                    ref={overlayRef}
                    onPointerDown={handleOverlayPointerDown}
                    onPointerMove={handleOverlayPointerMove}
                    onPointerUp={handleOverlayPointerUp}
                    onPointerLeave={() => {
                      if (isErasing) setEraserCursorPos(null);
                    }}
                    className={`absolute inset-0 touch-none select-none ${
                      isErasing ? 'cursor-none' : 'cursor-crosshair'
                    }`}
                  >
                    {isErasing && draftEraserDisplayPoints && draftEraserDisplayPoints.length > 0 && (
                      <svg
                        viewBox={`0 0 ${Math.max(1, overlayBoxSize.w)} ${Math.max(1, overlayBoxSize.h)}`}
                        className="absolute inset-0 w-full h-full pointer-events-none"
                      >
                        {draftEraserDisplayPoints.length === 1 ? (
                          <circle
                            cx={draftEraserDisplayPoints[0].x * overlayBoxSize.w}
                            cy={draftEraserDisplayPoints[0].y * overlayBoxSize.h}
                            r={eraserDiameterPx / 2}
                            fill={draftEraserColor}
                          />
                        ) : (
                          <polyline
                            fill="none"
                            stroke={draftEraserColor}
                            strokeWidth={eraserDiameterPx}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={draftEraserDisplayPoints
                              .map(
                                (p) =>
                                  `${(p.x * overlayBoxSize.w).toFixed(1)},${(
                                    p.y * overlayBoxSize.h
                                  ).toFixed(1)}`
                              )
                              .join(' ')}
                          />
                        )}
                      </svg>
                    )}

                    {isErasing && eraserCursorPos && (
                      <div
                        className="absolute rounded-full border-2 border-[#141418] ring-2 ring-[#FACC15] pointer-events-none -translate-x-1/2 -translate-y-1/2 shadow-sm"
                        style={{
                          left: `${eraserCursorPos.x * 100}%`,
                          top: `${eraserCursorPos.y * 100}%`,
                          width: `${eraserDiameterPx}px`,
                          height: `${eraserDiameterPx}px`,
                          backgroundColor:
                            eraserFillMode === 'transparent'
                              ? 'rgba(250, 204, 21, 0.25)'
                              : 'rgba(255, 255, 255, 0.45)',
                        }}
                      />
                    )}

                    {isCropping && (
                      <div
                        className="absolute border-2 border-[#FACC15] shadow-[0_0_0_9999px_rgba(0,0,0,0.58)] cursor-move"
                        style={{
                          left: `${draftCrop.x * 100}%`,
                          top: `${draftCrop.y * 100}%`,
                          width: `${draftCrop.width * 100}%`,
                          height: `${draftCrop.height * 100}%`,
                        }}
                      >
                        <div className="absolute inset-x-0 top-1/3 border-t border-white/25 pointer-events-none" />
                        <div className="absolute inset-x-0 top-2/3 border-t border-white/25 pointer-events-none" />
                        <div className="absolute inset-y-0 left-1/3 border-l border-white/25 pointer-events-none" />
                        <div className="absolute inset-y-0 left-2/3 border-l border-white/25 pointer-events-none" />

                        <div
                          onPointerDown={(e) => handleCornerPointerDown('nw', e)}
                          className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-[#FACC15] border-2 border-[#141418] cursor-nwse-resize"
                        />
                        <div
                          onPointerDown={(e) => handleCornerPointerDown('ne', e)}
                          className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-[#FACC15] border-2 border-[#141418] cursor-nesw-resize"
                        />
                        <div
                          onPointerDown={(e) => handleCornerPointerDown('sw', e)}
                          className="absolute -bottom-2 -left-2 w-4 h-4 rounded-full bg-[#FACC15] border-2 border-[#141418] cursor-nesw-resize"
                        />
                        <div
                          onPointerDown={(e) => handleCornerPointerDown('se', e)}
                          className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-[#FACC15] border-2 border-[#141418] cursor-nwse-resize"
                        />
                      </div>
                    )}
                  </div>
                )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Controls Sidebar */}
      <aside className="h-full flex flex-col bg-white dark:bg-[#25252B] rounded-2xl border border-black/[0.08] dark:border-white/[0.06] p-4 sm:p-5 space-y-5">
        {/* Transform, Crop & Eraser */}
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-[#141418] dark:text-white">{t.editor.transformTitle}</h2>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!imgEl}
              onClick={rotateLeft}
              className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] text-xs font-medium text-[#1D1D24] dark:text-[#E4E4EC] transition-colors disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t.editor.rotateLeft}</span>
            </button>
            <button
              type="button"
              disabled={!imgEl}
              onClick={rotateRight}
              className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] text-xs font-medium text-[#1D1D24] dark:text-[#E4E4EC] transition-colors disabled:opacity-40 cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>{t.editor.rotateRight}</span>
            </button>
            <button
              type="button"
              disabled={!imgEl}
              onClick={toggleFlipH}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-medium transition-colors disabled:opacity-40 cursor-pointer ${
                settings.flipH
                  ? 'bg-[#60CDFF] text-[#141418] font-semibold'
                  : 'bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] text-[#1D1D24] dark:text-[#E4E4EC]'
              }`}
            >
              <FlipHorizontal className="w-4 h-4" />
              <span>{t.editor.flipH}</span>
            </button>
            <button
              type="button"
              disabled={!imgEl}
              onClick={toggleFlipV}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-medium transition-colors disabled:opacity-40 cursor-pointer ${
                settings.flipV
                  ? 'bg-[#60CDFF] text-[#141418] font-semibold'
                  : 'bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] text-[#1D1D24] dark:text-[#E4E4EC]'
              }`}
            >
              <FlipVertical className="w-4 h-4" />
              <span>{t.editor.flipV}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!imgEl}
              onClick={isCropping ? applyCrop : startCropping}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
                isCropping
                  ? 'bg-[#FACC15] hover:bg-[#FDE047] text-[#141418]'
                  : 'bg-[#FACC15]/18 hover:bg-[#FACC15]/30 border border-[#F59E0B]/35 dark:border-[#FACC15]/30 text-[#92400E] dark:text-[#FDE047]'
              }`}
            >
              <Crop className="w-4 h-4" />
              <span>{isCropping ? t.editor.applyCrop : t.editor.crop}</span>
            </button>

            <button
              type="button"
              disabled={!imgEl}
              onClick={toggleErasing}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
                isErasing
                  ? 'bg-[#FACC15] hover:bg-[#FDE047] text-[#141418]'
                  : 'bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] border border-black/[0.08] dark:border-white/[0.08] text-[#1D1D24] dark:text-[#E4E4EC]'
              }`}
            >
              <Eraser className="w-4 h-4" />
              <span>{isErasing ? t.editor.eraserDone : t.editor.eraser}</span>
            </button>
          </div>

          {settings.crop && (
            <button
              type="button"
              onClick={() => {
                pushImageHistory();
                setSettings((s) => ({ ...s, crop: null }));
              }}
              className="w-full px-3 py-2 rounded-xl bg-[#FACC15]/15 hover:bg-[#FACC15]/25 text-xs font-semibold text-[#92400E] dark:text-[#FDE047] cursor-pointer"
            >
              {t.editor.resetCrop}
            </button>
          )}

          {/* Eraser Options Panel */}
          {(isErasing || settings.eraserStrokes.length > 0) && imgEl && (
            <div className="rounded-xl bg-[#F5F6FA] dark:bg-[#1E1E24] border border-black/[0.08] dark:border-white/[0.08] p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#141418] dark:text-white flex items-center gap-1.5">
                  <Eraser className="w-3.5 h-3.5 text-[#EAB308] dark:text-[#FACC15]" />
                  <span>{t.editor.eraser}</span>
                </span>
                {settings.eraserStrokes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      pushImageHistory();
                      setSettings((s) => ({ ...s, eraserStrokes: [] }));
                    }}
                    className="text-[11px] font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                  >
                    {t.editor.eraserClear}
                  </button>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#353542] dark:text-[#C8C8D4]">{t.editor.eraserSize}</span>
                  <span className="font-mono tabular-nums text-[#0284C7] dark:text-[#60CDFF] font-semibold">
                    {eraserSize}px
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={8}
                    max={72}
                    step={2}
                    value={eraserSize}
                    onChange={(e) => setEraserSize(Number(e.target.value))}
                    className="flex-1 min-w-0 cp-slider"
                  />
                  <SliderResetButton
                    isModified={eraserSize !== 28}
                    accent="blue"
                    label={t.common.resetToDefault}
                    onReset={() => setEraserSize(28)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] font-medium text-[#525260] dark:text-[#B0B0BE]">
                  {t.editor.eraserMode}
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'auto', label: t.editor.eraserAuto },
                      { id: 'white', label: t.editor.eraserWhite },
                      { id: 'transparent', label: t.editor.eraserTransparent },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        setEraserFillMode(mode.id);
                        if (!isErasing) setIsErasing(true);
                      }}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        eraserFillMode === mode.id
                          ? 'bg-[#60CDFF] text-[#141418]'
                          : 'bg-white dark:bg-[#2A2A32] text-[#353542] dark:text-[#D4D4DE] hover:bg-[#ECEEF4] dark:hover:bg-[#353540]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Tilt & Perspective Sliders (expanded in Crop mode or when tilted) */}
          {(isCropping || hasTilt) && imgEl && (
            <div className="rounded-xl bg-[#F5F6FA] dark:bg-[#1E1E24] border border-[#F59E0B]/40 dark:border-[#FACC15]/30 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#B45309] dark:text-[#FACC15]">
                  {t.editor.tiltTitle}
                </span>
                {hasTilt && (
                  <button
                    type="button"
                    onClick={resetTilt}
                    className="text-[11px] font-semibold text-[#B45309] dark:text-[#FACC15] hover:underline cursor-pointer"
                  >
                    {t.editor.resetTilt}
                  </button>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#353542] dark:text-[#C8C8D4]">{t.editor.tiltAngle}</span>
                  <span className="font-mono tabular-nums text-[#B45309] dark:text-[#FACC15] font-semibold">
                    {settings.tiltAngle > 0 ? `+${settings.tiltAngle}°` : `${settings.tiltAngle}°`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={-30}
                    max={30}
                    step={1}
                    value={settings.tiltAngle}
                    onChange={(e) => {
                      pushImageHistory(true);
                      setSettings((s) => ({ ...s, tiltAngle: Number(e.target.value) }));
                    }}
                    className="flex-1 min-w-0 cp-slider cp-slider-yellow"
                  />
                  <SliderResetButton
                    isModified={settings.tiltAngle !== 0}
                    accent="yellow"
                    label={t.common.resetToDefault}
                    onReset={() => {
                      pushImageHistory();
                      setSettings((s) => ({ ...s, tiltAngle: 0 }));
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#353542] dark:text-[#C8C8D4]">
                    {t.editor.tiltHorizontal}
                  </span>
                  <span className="font-mono tabular-nums text-[#B45309] dark:text-[#FACC15] font-semibold">
                    {settings.tiltX > 0 ? `+${settings.tiltX}` : settings.tiltX}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={-30}
                    max={30}
                    step={1}
                    value={settings.tiltX}
                    onChange={(e) => {
                      pushImageHistory(true);
                      setSettings((s) => ({ ...s, tiltX: Number(e.target.value) }));
                    }}
                    className="flex-1 min-w-0 cp-slider cp-slider-yellow"
                  />
                  <SliderResetButton
                    isModified={settings.tiltX !== 0}
                    accent="yellow"
                    label={t.common.resetToDefault}
                    onReset={() => {
                      pushImageHistory();
                      setSettings((s) => ({ ...s, tiltX: 0 }));
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#353542] dark:text-[#C8C8D4]">
                    {t.editor.tiltVertical}
                  </span>
                  <span className="font-mono tabular-nums text-[#B45309] dark:text-[#FACC15] font-semibold">
                    {settings.tiltY > 0 ? `+${settings.tiltY}` : settings.tiltY}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={-30}
                    max={30}
                    step={1}
                    value={settings.tiltY}
                    onChange={(e) => {
                      pushImageHistory(true);
                      setSettings((s) => ({ ...s, tiltY: Number(e.target.value) }));
                    }}
                    className="flex-1 min-w-0 cp-slider cp-slider-yellow"
                  />
                  <SliderResetButton
                    isModified={settings.tiltY !== 0}
                    accent="yellow"
                    label={t.common.resetToDefault}
                    onReset={() => {
                      pushImageHistory();
                      setSettings((s) => ({ ...s, tiltY: 0 }));
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sliders */}
        <div className="space-y-4 pt-4 border-t border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#141418] dark:text-white">{t.editor.adjustmentsTitle}</h2>
            <button
              type="button"
              disabled={!imgEl}
              onClick={() => {
                pushImageHistory();
                setSettings(DEFAULT_SETTINGS);
                setIsCropping(false);
                setIsErasing(false);
                setShowOriginal(false);
              }}
              className="text-xs font-semibold text-[#B45309] dark:text-[#FACC15] hover:underline disabled:opacity-40 cursor-pointer"
            >
              {t.editor.resetAdjustments}
            </button>
          </div>

          {adjustmentSliders.map(({ key, label, min, max }) => {
            const val = settings[key];
            return (
              <div key={key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#353542] dark:text-[#C8C8D4]">{label}</span>
                  <span className="font-mono tabular-nums text-[#B45309] dark:text-[#FACC15] font-semibold">
                    {val > 0 && min < 0 ? `+${val}` : val}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={1}
                    disabled={!imgEl || showOriginal}
                    value={val}
                    onChange={(e) => {
                      pushImageHistory(true);
                      setSettings((s) => ({ ...s, [key]: Number(e.target.value) }));
                    }}
                    className="flex-1 min-w-0 cp-slider cp-slider-yellow disabled:opacity-40"
                  />
                  <SliderResetButton
                    isModified={val !== 0}
                    disabled={!imgEl || showOriginal}
                    accent="yellow"
                    label={t.common.resetToDefault}
                    onReset={() => {
                      pushImageHistory();
                      setSettings((s) => ({ ...s, [key]: 0 }));
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Export Controls */}
        <div className="space-y-4 pt-4 border-t border-black/[0.06] dark:border-white/[0.06]">
          <h2 className="text-sm font-bold text-[#141418] dark:text-white">{t.editor.exportTitle}</h2>

          {/* Save Size 25%-200% */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#353542] dark:text-[#C8C8D4]">{t.editor.saveSize}</span>
              <span className="font-mono tabular-nums text-[#0284C7] dark:text-[#60CDFF] font-semibold">
                {scalePercent}%
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={25}
                max={200}
                step={5}
                disabled={!imgEl}
                value={scalePercent}
                onChange={(e) => {
                  pushImageHistory(true);
                  setScalePercent(Number(e.target.value));
                }}
                className="flex-1 min-w-0 cp-slider disabled:opacity-40"
              />
              <SliderResetButton
                isModified={scalePercent !== 100}
                disabled={!imgEl}
                accent="blue"
                label={t.common.resetToDefault}
                onReset={() => {
                  pushImageHistory();
                  setScalePercent(100);
                }}
              />
            </div>
            {imgEl && (
              <p className="text-[11px] text-[#5A5A68] dark:text-[#9A9AA8] tabular-nums">
                {t.editor.outputDimensions}: {outputDims.width} × {outputDims.height}{' '}
                {t.common.pixels}
              </p>
            )}
          </div>

          {/* Output Format */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#525260] dark:text-[#B0B0BE]">
              {t.editor.format}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['png', 'jpg', 'webp'] as EditorExportFormat[]).map((fmt) => {
                const active = exportFormat === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => {
                      if (fmt !== exportFormat) {
                        pushImageHistory();
                        setExportFormat(fmt);
                      }
                    }}
                    className={`py-2 rounded-xl text-xs font-semibold uppercase transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#60CDFF] text-[#141418]'
                        : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#22222A] dark:text-[#D4D4DE] hover:bg-[#E0E4EE] dark:hover:bg-[#383842]'
                    }`}
                  >
                    {fmt}
                  </button>
                );
              })}
            </div>
          </div>

          {isExporting && (
            <ProgressBar progress={exportProgress} label={t.editor.saving} />
          )}

          <button
            type="button"
            disabled={!imgEl || isExporting}
            onClick={handleSave}
            className="w-full py-3 px-4 rounded-xl bg-[#60CDFF] hover:bg-[#77D5FF] text-[#141418] font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isExporting ? t.editor.saving : t.editor.saveButton}</span>
          </button>

          {imgEl && onSendToTab && (
            <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06] space-y-2">
              <p className="text-[11px] font-medium text-[#525260] dark:text-[#B0B0BE]">
                {t.editor.sendToTitle}
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => handleSendTo('images-to-pdf')}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] text-[11px] font-semibold text-[#1D1D24] dark:text-[#E4E4EC] transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <FileImage className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#60CDFF]" />
                  <span className="truncate max-w-full">{t.nav.imagesToPdf}</span>
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => handleSendTo('enhance')}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl bg-[#FACC15]/15 hover:bg-[#FACC15]/28 text-[11px] font-semibold text-[#1D1D24] dark:text-[#E4E4EC] transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FACC15]" />
                  <span className="truncate max-w-full">{t.nav.enhance}</span>
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => handleSendTo('translate')}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl bg-[#FACC15]/15 hover:bg-[#FACC15]/28 text-[11px] font-semibold text-[#1D1D24] dark:text-[#E4E4EC] transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <Languages className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FACC15]" />
                  <span className="truncate max-w-full">{t.nav.translate}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
      </div>

      <PageClearBar
        t={t}
        hasFile={hasLoadedFile}
        fileSummary={clearSummary}
        disabled={isExporting}
        onClear={clearEditorFile}
      />
    </div>
  );
};
