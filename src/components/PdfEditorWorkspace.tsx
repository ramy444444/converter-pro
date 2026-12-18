import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  Crop,
  Download,
  Droplets,
  Eraser,
  Eye,
  FileDown,
  FilePlus2,
  FlipHorizontal,
  FlipVertical,
  Highlighter,
  Image as ImageIcon,
  Languages,
  MousePointer,
  PenTool,
  RotateCcw,
  RotateCw,
  ScanLine,
  Sparkles,
  Square,
  Trash2,
  Type as TypeIcon,
  Undo2,
  X,
} from 'lucide-react';
import {
  CropRect,
  Language,
  PdfAnnotationTool,
  PdfPageEditState,
  WatermarkRemovalMode,
} from '../types';
import { TranslationDict } from '../i18n/translations';
import {
  isSupportedImageFile,
  loadImageElement,
  triggerDownload,
} from '../utils/imageProcessing';
import { loadPdfDocument } from '../utils/pdfUtils';
import {
  createDefaultPdfPageState,
  exportEditedPdfBytes,
  exportEditedPdfPageAsPngBlob,
  PdfSourceRecord,
  renderEditedPdfPageToCanvas,
  renderPdfSourceToCanvas,
  sampleCanvasRingBackgroundColor,
} from '../utils/pdfEditorUtils';
import { ProgressBar } from './ProgressBar';
import { SliderResetButton } from './SliderResetButton';
import { ZoomHudBar } from './ZoomHudBar';
import { useStageZoom } from '../hooks/useStageZoom';

interface PdfEditorWorkspaceProps {
  t: TranslationDict;
  lang: Language;
  initialFile: File;
  onRegisterExporter?: (fn: (() => Promise<File | null>) | null) => void;
  onSendToTab?: (
    tab: 'images-to-pdf' | 'enhance' | 'translate' | 'pdf-to-images',
    file: File
  ) => void;
  onError?: (msg: string | null) => void;
  onMetaChange?: (meta: { fileName: string; pageCount: number }) => void;
  onRegisterUndo?: (fn: (() => boolean) | null) => void;
  onCanUndoChange?: (canUndo: boolean) => void;
}

interface PdfHistorySnapshot {
  pages: PdfPageEditState[];
  activeIndex: number;
}

function clonePdfPages(list: PdfPageEditState[]): PdfPageEditState[] {
  return list.map((pg) => ({
    ...pg,
    crop: pg.crop ? { ...pg.crop } : null,
    boxes: pg.boxes.map((b) => ({ ...b })),
    texts: pg.texts.map((tItem) => ({ ...tItem })),
    strokes: pg.strokes.map((s) => ({
      ...s,
      points: s.points.map((p) => ({ ...p })),
    })),
    eraserStrokes: pg.eraserStrokes.map((s) => ({
      ...s,
      points: s.points.map((p) => ({ ...p })),
    })),
  }));
}

type CropDragMode =
  | { type: 'new'; startX: number; startY: number }
  | { type: 'move'; startX: number; startY: number; initial: CropRect }
  | { type: 'nw' | 'ne' | 'sw' | 'se'; startX: number; startY: number; initial: CropRect };

export const PdfEditorWorkspace: React.FC<PdfEditorWorkspaceProps> = ({
  t,
  lang,
  initialFile,
  onRegisterExporter,
  onSendToTab,
  onError,
  onMetaChange,
  onRegisterUndo,
  onCanUndoChange,
}) => {
  const [sources, setSources] = useState<Record<string, PdfSourceRecord>>({});
  const [pages, setPages] = useState<PdfPageEditState[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [undoStack, setUndoStack] = useState<PdfHistorySnapshot[]>([]);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(false);
  const [loadProgress, setLoadProgress] = useState<number>(0);

  const [tool, setTool] = useState<PdfAnnotationTool>('select');
  const [showOriginal, setShowOriginal] = useState<boolean>(false);
  const [exportDpi, setExportDpi] = useState<150 | 220 | 300>(220);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);

  // Text, drawing & eraser controls
  const [textDraft, setTextDraft] = useState<string>(
    lang === 'ar' ? 'نص جديد' : 'New text'
  );
  const [textSize, setTextSize] = useState<number>(28);
  const [inkColor, setInkColor] = useState<string>('#141418');
  const [penWidth, setPenWidth] = useState<number>(4);
  const [eraserSize, setEraserSize] = useState<number>(26);
  const [eraserFillMode, setEraserFillMode] = useState<'auto' | 'white'>('auto');

  // Interactive canvas overlay drafts
  const [draftCrop, setDraftCrop] = useState<CropRect>({
    x: 0.08,
    y: 0.08,
    width: 0.84,
    height: 0.84,
  });
  const [draftBox, setDraftBox] = useState<CropRect | null>(null);
  const [draftStroke, setDraftStroke] = useState<{ x: number; y: number }[] | null>(
    null
  );
  const [draftEraserStroke, setDraftEraserStroke] = useState<{ x: number; y: number }[] | null>(
    null
  );
  const [draftEraserColor, setDraftEraserColor] = useState<string>('#FFFFFF');
  const [eraserCursorPos, setEraserCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [overlayBoxSize, setOverlayBoxSize] = useState<{ w: number; h: number }>({
    w: 600,
    h: 800,
  });
  const [pageDims, setPageDims] = useState<{ width: number; height: number }>({
    width: 600,
    height: 800,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const mergeInputRef = useRef<HTMLInputElement | null>(null);

  // Cache rendered source page canvases keyed by `${sourceDocId}:${sourcePageIndex}`
  const sourceCanvasCacheRef = useRef<Record<string, HTMLCanvasElement>>({});
  const sourcesRef = useRef<Record<string, PdfSourceRecord>>({});
  sourcesRef.current = sources;
  const lastSliderHistoryTimeRef = useRef<number>(0);

  const cropDragRef = useRef<CropDragMode | null>(null);
  const boxDragStartRef = useRef<{ x: number; y: number } | null>(null);
  const textDragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    initX: number;
    initY: number;
  } | null>(null);
  const drawingActiveRef = useRef<boolean>(false);
  const erasingActiveRef = useRef<boolean>(false);
  const loadTokenRef = useRef<number>(0);

  const activePage = pages[activeIndex] ?? null;

  const stageZoom = useStageZoom({
    contentWidth: pageDims.width,
    contentHeight: pageDims.height,
    enabled: Boolean(activePage),
    canPan: tool === 'select',
  });

  const cleanupAllSources = useCallback(() => {
    Object.values(sourcesRef.current).forEach((src) => {
      src.pdfProxy?.cleanup();
      if (src.imgUrl) URL.revokeObjectURL(src.imgUrl);
    });
    Object.values(sourceCanvasCacheRef.current).forEach((c) => {
      c.width = 0;
      c.height = 0;
    });
    sourceCanvasCacheRef.current = {};
  }, []);

  useEffect(() => {
    return () => {
      cleanupAllSources();
    };
  }, [cleanupAllSources]);

  useEffect(() => {
    onMetaChange?.({
      fileName: initialFile.name,
      pageCount: pages.length,
    });
  }, [initialFile.name, pages.length, onMetaChange]);

  const appendFilesToWorkspace = useCallback(
    async (filesToLoad: File[], replaceAll: boolean) => {
      const token = replaceAll ? ++loadTokenRef.current : loadTokenRef.current;
      onError?.(null);
      setIsLoadingDoc(true);
      setLoadProgress(10);

      if (replaceAll) {
        cleanupAllSources();
        setSources({});
        setPages([]);
        setUndoStack([]);
        setThumbnails({});
        setActiveIndex(0);
      } else if (pages.length > 0) {
        setUndoStack((prev) => [
          ...prev.slice(-29),
          { pages: clonePdfPages(pages), activeIndex },
        ]);
      }

      const newSources: Record<string, PdfSourceRecord> = {};
      const newPages: PdfPageEditState[] = [];
      let nextLabelNum = replaceAll ? 1 : pages.length + 1;

      try {
        for (const file of filesToLoad) {
          const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
          const isImg = isSupportedImageFile(file);
          if (!isPdf && !isImg) continue;

          const docId = `src-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

          if (isPdf) {
            const bytes = new Uint8Array(await file.arrayBuffer());
            const proxy = await loadPdfDocument(file);
            if (replaceAll && loadTokenRef.current !== token) {
              proxy.cleanup();
              return;
            }
            newSources[docId] = {
              id: docId,
              kind: 'pdf',
              name: file.name,
              pdfBytes: bytes,
              pdfProxy: proxy,
            };
            for (let p = 0; p < proxy.numPages; p++) {
              newPages.push(createDefaultPdfPageState('pdf', docId, p, nextLabelNum++));
            }
          } else if (isImg) {
            const imgUrl = URL.createObjectURL(file);
            try {
              const imgEl = await loadImageElement(imgUrl);
              newSources[docId] = {
                id: docId,
                kind: 'image',
                name: file.name,
                imgEl,
                imgUrl,
              };
              newPages.push(createDefaultPdfPageState('image', docId, 0, nextLabelNum++));
            } catch {
              URL.revokeObjectURL(imgUrl);
            }
          }
        }

        if (replaceAll && loadTokenRef.current !== token) return;

        setSources((prev) => (replaceAll ? newSources : { ...prev, ...newSources }));
        setPages((prev) => (replaceAll ? newPages : [...prev, ...newPages]));
        setLoadProgress(35);

        // Render thumbnails asynchronously
        const mergedSources = replaceAll ? newSources : { ...sourcesRef.current, ...newSources };
        const createdThumbs: Record<string, string> = {};
        for (let i = 0; i < newPages.length; i++) {
          if (replaceAll && loadTokenRef.current !== token) return;
          const pg = newPages[i];
          const src = mergedSources[pg.sourceDocId];
          if (!src) continue;
          const thumbCanvas = await renderPdfSourceToCanvas(src, pg.sourcePageIndex, 180);
          createdThumbs[pg.id] = thumbCanvas.toDataURL('image/png');
          thumbCanvas.width = 0;
          thumbCanvas.height = 0;
          setThumbnails((prev) => ({ ...prev, ...createdThumbs }));
          setLoadProgress(35 + Math.round(((i + 1) / Math.max(1, newPages.length)) * 65));
        }
      } catch (err) {
        onError?.(err instanceof Error ? err.message : 'Failed to load PDF');
      } finally {
        if (!replaceAll || loadTokenRef.current === token) {
          setIsLoadingDoc(false);
          setLoadProgress(0);
        }
      }
    },
    [cleanupAllSources, onError, pages.length]
  );

  // Load initial file whenever initialFile changes
  useEffect(() => {
    void appendFilesToWorkspace([initialFile], true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  // Render active page preview canvas whenever active page settings change
  useEffect(() => {
    if (!activePage) return;
    const src = sources[activePage.sourceDocId];
    if (!src) return;

    let cancelled = false;
    const cacheKey = `${activePage.sourceDocId}:${activePage.sourcePageIndex}`;

    const drawFromSourceCanvas = (srcCanvas: HTMLCanvasElement) => {
      if (cancelled || !canvasRef.current) return;
      const effectiveState = showOriginal
        ? createDefaultPdfPageState(
            activePage.sourceKind,
            activePage.sourceDocId,
            activePage.sourcePageIndex,
            activePage.labelPageNum
          )
        : activePage;
      renderEditedPdfPageToCanvas(srcCanvas, canvasRef.current, effectiveState, 1800);
      if (canvasRef.current.width > 0 && canvasRef.current.height > 0) {
        const w = canvasRef.current.width;
        const h = canvasRef.current.height;
        setPageDims((prev) =>
          prev.width !== w || prev.height !== h ? { width: w, height: h } : prev
        );
      }
      const rect = canvasRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setOverlayBoxSize({ w: rect.width, h: rect.height });
      }
    };

    const cached = sourceCanvasCacheRef.current[cacheKey];
    if (cached && cached.width > 0) {
      const raf = requestAnimationFrame(() => drawFromSourceCanvas(cached));
      return () => {
        cancelled = true;
        cancelAnimationFrame(raf);
      };
    }

    renderPdfSourceToCanvas(src, activePage.sourcePageIndex, 1800)
      .then((rendered) => {
        if (cancelled) {
          rendered.width = 0;
          rendered.height = 0;
          return;
        }
        sourceCanvasCacheRef.current[cacheKey] = rendered;
        drawFromSourceCanvas(rendered);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [activePage, sources, showOriginal]);

  useEffect(() => {
    if (stageZoom.boxSize.width > 0 && stageZoom.boxSize.height > 0) {
      setOverlayBoxSize({ w: stageZoom.boxSize.width, h: stageZoom.boxSize.height });
    }
  }, [stageZoom.boxSize.width, stageZoom.boxSize.height]);

  // Register exporter for cross-tab handoff (exports full edited PDF!)
  const exporterRef = useRef<() => Promise<File | null>>(async () => null);
  exporterRef.current = async () => {
    if (pages.length === 0) return null;
    const bytes = await exportEditedPdfBytes(sourcesRef.current, pages, exportDpi);
    const base = initialFile.name.replace(/\.pdf$/i, '') || 'edited-document';
    return new File([bytes.buffer as ArrayBuffer], `${base}_edited.pdf`, {
      type: 'application/pdf',
    });
  };

  useEffect(() => {
    onRegisterExporter?.(() => exporterRef.current());
    return () => onRegisterExporter?.(null);
  }, [onRegisterExporter]);

  const pushPdfUndoSnapshot = useCallback(
    (debounce = false) => {
      const now = Date.now();
      if (debounce && now - lastSliderHistoryTimeRef.current < 400) {
        return;
      }
      lastSliderHistoryTimeRef.current = now;
      setUndoStack((prev) => [
        ...prev.slice(-29),
        {
          pages: clonePdfPages(pages),
          activeIndex,
        },
      ]);
    },
    [pages, activeIndex]
  );

  const handlePdfUndo = useCallback((): boolean => {
    if (undoStack.length === 0) return false;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setPages(clonePdfPages(prevSnapshot.pages));
    setActiveIndex(
      Math.max(0, Math.min(prevSnapshot.pages.length - 1, prevSnapshot.activeIndex))
    );
    setShowOriginal(false);
    return true;
  }, [undoStack]);

  const pdfUndoRef = useRef<() => boolean>(handlePdfUndo);
  pdfUndoRef.current = handlePdfUndo;

  useEffect(() => {
    onRegisterUndo?.(() => pdfUndoRef.current());
    return () => onRegisterUndo?.(null);
  }, [onRegisterUndo]);

  useEffect(() => {
    onCanUndoChange?.(undoStack.length > 0);
  }, [undoStack.length, onCanUndoChange]);

  const updateActivePage = useCallback(
    (updater: (prev: PdfPageEditState) => PdfPageEditState, debounce = false) => {
      pushPdfUndoSnapshot(debounce);
      setPages((prev) =>
        prev.map((pg, idx) => (idx === activeIndex ? updater(pg) : pg))
      );
    },
    [activeIndex, pushPdfUndoSnapshot]
  );

  // Page list management
  const movePage = (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to) return;
    pushPdfUndoSnapshot();
    setPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    if (activeIndex === from) setActiveIndex(to);
    else if (from < activeIndex && to >= activeIndex) setActiveIndex(activeIndex - 1);
    else if (from > activeIndex && to <= activeIndex) setActiveIndex(activeIndex + 1);
  };

  const duplicateActivePage = () => {
    if (!activePage) return;
    pushPdfUndoSnapshot();
    const copy: PdfPageEditState = {
      ...activePage,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      crop: activePage.crop ? { ...activePage.crop } : null,
      boxes: activePage.boxes.map((b) => ({ ...b })),
      texts: activePage.texts.map((tItem) => ({ ...tItem })),
      strokes: activePage.strokes.map((s) => ({
        ...s,
        points: s.points.map((p) => ({ ...p })),
      })),
      eraserStrokes: activePage.eraserStrokes.map((s) => ({
        ...s,
        points: s.points.map((p) => ({ ...p })),
      })),
    };
    const origThumb = thumbnails[activePage.id];
    if (origThumb) {
      setThumbnails((prev) => ({ ...prev, [copy.id]: origThumb }));
    }
    setPages((prev) => {
      const next = [...prev];
      next.splice(activeIndex + 1, 0, copy);
      return next;
    });
    setActiveIndex(activeIndex + 1);
  };

  const deletePageAt = (index: number) => {
    if (pages.length <= 1) return;
    pushPdfUndoSnapshot();
    setPages((prev) => prev.filter((_, i) => i !== index));
    if (activeIndex >= pages.length - 1) {
      setActiveIndex(Math.max(0, pages.length - 2));
    } else if (index < activeIndex) {
      setActiveIndex(activeIndex - 1);
    }
  };

  const handleMergePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void appendFilesToWorkspace(Array.from(e.target.files), false);
    }
    e.target.value = '';
  };

  // Batch operations across all pages
  const applyWatermarkToAllPages = () => {
    if (!activePage) return;
    pushPdfUndoSnapshot();
    setPages((prev) =>
      prev.map((pg) => ({
        ...pg,
        watermarkEnabled: activePage.watermarkEnabled,
        watermarkStrength: activePage.watermarkStrength,
        watermarkMode: activePage.watermarkMode,
        inkProtection: activePage.inkProtection,
      }))
    );
  };

  const applyRotationToAllPages = () => {
    if (!activePage) return;
    pushPdfUndoSnapshot();
    setPages((prev) =>
      prev.map((pg) => ({
        ...pg,
        rotation: activePage.rotation,
      }))
    );
  };

  const applyCropToAllPages = () => {
    if (!activePage) return;
    pushPdfUndoSnapshot();
    setPages((prev) =>
      prev.map((pg) => ({
        ...pg,
        crop: activePage.crop ? { ...activePage.crop } : null,
      }))
    );
  };

  const applyToneToAllPages = () => {
    if (!activePage) return;
    pushPdfUndoSnapshot();
    setPages((prev) =>
      prev.map((pg) => ({
        ...pg,
        brightness: activePage.brightness,
        contrast: activePage.contrast,
        saturation: activePage.saturation,
        sharpness: activePage.sharpness,
        cleanScanBw: activePage.cleanScanBw,
      }))
    );
  };

  const resetActivePage = () => {
    if (!activePage) return;
    setTool('select');
    setShowOriginal(false);
    updateActivePage((pg) => ({
      ...createDefaultPdfPageState(
        pg.sourceKind,
        pg.sourceDocId,
        pg.sourcePageIndex,
        pg.labelPageNum
      ),
      id: pg.id,
    }));
  };

  const undoLastAnnotation = () => {
    if (!activePage) return;
    updateActivePage((pg) => {
      if (pg.eraserStrokes.length > 0) {
        return { ...pg, eraserStrokes: pg.eraserStrokes.slice(0, -1) };
      }
      if (pg.strokes.length > 0) {
        return { ...pg, strokes: pg.strokes.slice(0, -1) };
      }
      if (pg.texts.length > 0) {
        return { ...pg, texts: pg.texts.slice(0, -1) };
      }
      if (pg.boxes.length > 0) {
        return { ...pg, boxes: pg.boxes.slice(0, -1) };
      }
      return pg;
    });
  };

  const clearPageAnnotations = () => {
    updateActivePage((pg) => ({
      ...pg,
      boxes: [],
      texts: [],
      strokes: [],
      eraserStrokes: [],
    }));
  };

  // Normalized coordinate helpers on interactive overlay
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

  const mapCropRect = (
    rect: CropRect,
    currentCrop: CropRect | null,
    rotation: 0 | 90 | 180 | 270,
    flipH: boolean,
    flipV: boolean
  ): CropRect => {
    const base = currentCrop ?? { x: 0, y: 0, width: 1, height: 1 };
    const mapPt = (u: number, v: number): [number, number] => {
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
      return [base.x + a * base.width, base.y + b * base.height];
    };
    const [x1, y1] = mapPt(rect.x, rect.y);
    const [x2, y2] = mapPt(rect.x + rect.width, rect.y + rect.height);
    const minX = Math.max(0, Math.min(x1, x2));
    const maxX = Math.min(1, Math.max(x1, x2));
    const minY = Math.max(0, Math.min(y1, y2));
    const maxY = Math.min(1, Math.max(y1, y2));
    return {
      x: minX,
      y: minY,
      width: Math.max(0.02, maxX - minX),
      height: Math.max(0.02, maxY - minY),
    };
  };

  const applyDraftCrop = () => {
    if (!activePage) return;
    const mapped = mapCropRect(
      draftCrop,
      activePage.crop,
      activePage.rotation,
      activePage.flipH,
      activePage.flipV
    );
    updateActivePage((pg) => ({ ...pg, crop: mapped }));
    setTool('select');
  };

  const handleOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePage || showOriginal) return;
    const [x, y] = getNormalizedCoords(e.clientX, e.clientY);

    if (tool === 'eraser') {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      const sampled =
        eraserFillMode === 'auto' && canvasRef.current
          ? sampleCanvasRingBackgroundColor(canvasRef.current, x, y)
          : '#FFFFFF';
      erasingActiveRef.current = true;
      setDraftEraserColor(sampled);
      setDraftEraserStroke([{ x, y }]);
      setEraserCursorPos({ x, y });
      return;
    }

    if (tool === 'crop') {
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
      return;
    }

    if (tool === 'watermark-erase' || tool === 'whiteout' || tool === 'highlight') {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      boxDragStartRef.current = { x, y };
      setDraftBox({ x, y, width: 0.01, height: 0.01 });
      return;
    }

    if (tool === 'draw') {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      drawingActiveRef.current = true;
      setDraftStroke([{ x, y }]);
      return;
    }

    if (tool === 'text') {
      if (!textDraft.trim()) return;
      e.preventDefault();
      updateActivePage((pg) => ({
        ...pg,
        texts: [
          ...pg.texts,
          {
            id: `txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            x,
            y,
            text: textDraft.trim(),
            fontSize: textSize,
            color: inkColor,
          },
        ],
      }));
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

  const handleTextHandlePointerDown = (
    id: string,
    initX: number,
    initY: number,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    e.preventDefault();
    pushPdfUndoSnapshot();
    overlayRef.current?.setPointerCapture(e.pointerId);
    const [x, y] = getNormalizedCoords(e.clientX, e.clientY);
    textDragRef.current = { id, startX: x, startY: y, initX, initY };
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const [x, y] = getNormalizedCoords(e.clientX, e.clientY);

    if (tool === 'eraser') {
      setEraserCursorPos({ x, y });
      if (erasingActiveRef.current) {
        setDraftEraserStroke((prev) => (prev ? [...prev, { x, y }] : [{ x, y }]));
        return;
      }
    }

    if (textDragRef.current) {
      const td = textDragRef.current;
      const dx = x - td.startX;
      const dy = y - td.startY;
      setPages((prev) =>
        prev.map((pg, idx) =>
          idx === activeIndex
            ? {
                ...pg,
                texts: pg.texts.map((item) =>
                  item.id === td.id
                    ? {
                        ...item,
                        x: Math.max(0.02, Math.min(0.98, td.initX + dx)),
                        y: Math.max(0.02, Math.min(0.96, td.initY + dy)),
                      }
                    : item
                ),
              }
            : pg
        )
      );
      return;
    }

    if (tool === 'crop' && cropDragRef.current) {
      const drag = cropDragRef.current;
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
        setDraftCrop({
          ...drag.initial,
          x: Math.max(0, Math.min(1 - drag.initial.width, drag.initial.x + dx)),
          y: Math.max(0, Math.min(1 - drag.initial.height, drag.initial.y + dy)),
        });
      } else {
        const init = drag.initial;
        let left = init.x;
        let top = init.y;
        let right = init.x + init.width;
        let bottom = init.y + init.height;
        if (drag.type === 'nw' || drag.type === 'sw') left = Math.min(x, right - minSize);
        if (drag.type === 'ne' || drag.type === 'se') right = Math.max(x, left + minSize);
        if (drag.type === 'nw' || drag.type === 'ne') top = Math.min(y, bottom - minSize);
        if (drag.type === 'sw' || drag.type === 'se') bottom = Math.max(y, top + minSize);
        setDraftCrop({
          x: Math.max(0, left),
          y: Math.max(0, top),
          width: Math.min(1, right) - Math.max(0, left),
          height: Math.min(1, bottom) - Math.max(0, top),
        });
      }
      return;
    }

    if (boxDragStartRef.current) {
      const s = boxDragStartRef.current;
      const left = Math.min(s.x, x);
      const top = Math.min(s.y, y);
      setDraftBox({
        x: left,
        y: top,
        width: Math.max(0.01, Math.abs(x - s.x)),
        height: Math.max(0.01, Math.abs(y - s.y)),
      });
      return;
    }

    if (drawingActiveRef.current) {
      setDraftStroke((prev) => (prev ? [...prev, { x, y }] : [{ x, y }]));
    }
  };

  const handleOverlayPointerUp = () => {
    textDragRef.current = null;
    cropDragRef.current = null;

    if (boxDragStartRef.current && draftBox) {
      boxDragStartRef.current = null;
      if (draftBox.width > 0.015 && draftBox.height > 0.012) {
        const kind =
          tool === 'watermark-erase'
            ? 'watermark-erase'
            : tool === 'whiteout'
            ? 'whiteout'
            : 'highlight';
        updateActivePage((pg) => ({
          ...pg,
          boxes: [
            ...pg.boxes,
            {
              id: `box-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              kind,
              ...draftBox,
              color: kind === 'highlight' ? 'rgba(250, 204, 21, 0.36)' : undefined,
            },
          ],
        }));
      }
      setDraftBox(null);
    }

    if (erasingActiveRef.current) {
      erasingActiveRef.current = false;
      if (draftEraserStroke && draftEraserStroke.length > 0) {
        const capturedStroke = draftEraserStroke;
        const capturedColor = draftEraserColor;
        updateActivePage((pg) => ({
          ...pg,
          eraserStrokes: [
            ...pg.eraserStrokes,
            {
              id: `per-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              size: eraserSize,
              fillMode: eraserFillMode,
              sampledColor: eraserFillMode === 'auto' ? capturedColor : undefined,
              points: capturedStroke,
            },
          ],
        }));
      }
      setDraftEraserStroke(null);
    }

    if (drawingActiveRef.current) {
      drawingActiveRef.current = false;
      if (draftStroke && draftStroke.length >= 2) {
        updateActivePage((pg) => ({
          ...pg,
          strokes: [
            ...pg.strokes,
            {
              id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              color: inkColor,
              width: penWidth,
              points: draftStroke,
            },
          ],
        }));
      }
      setDraftStroke(null);
    }
  };

  const handleExportPdf = async () => {
    if (pages.length === 0 || isExporting) return;
    setIsExporting(true);
    setExportProgress(5);
    onError?.(null);
    try {
      const bytes = await exportEditedPdfBytes(
        sources,
        pages,
        exportDpi,
        setExportProgress
      );
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const base = initialFile.name.replace(/\.pdf$/i, '') || 'document';
      triggerDownload(blob, `${base}_edited.pdf`);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'PDF export failed');
    } finally {
      setTimeout(() => {
        setIsExporting(false);
        setExportProgress(0);
      }, 400);
    }
  };

  const handleSaveCurrentPagePng = async () => {
    if (!activePage || isExporting) return;
    const src = sources[activePage.sourceDocId];
    if (!src) return;
    setIsExporting(true);
    setExportProgress(25);
    onError?.(null);
    try {
      const blob = await exportEditedPdfPageAsPngBlob(src, activePage, exportDpi);
      setExportProgress(100);
      const base = initialFile.name.replace(/\.pdf$/i, '') || 'document';
      triggerDownload(blob, `${base}_page_${activeIndex + 1}.png`);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Page PNG export failed');
    } finally {
      setTimeout(() => {
        setIsExporting(false);
        setExportProgress(0);
      }, 350);
    }
  };

  const handleSendTo = async (
    target: 'images-to-pdf' | 'enhance' | 'translate' | 'pdf-to-images'
  ) => {
    if (!onSendToTab || pages.length === 0 || isExporting) return;
    setIsExporting(true);
    setExportProgress(10);
    onError?.(null);
    try {
      const base = initialFile.name.replace(/\.pdf$/i, '') || 'document';
      if ((target === 'enhance' || target === 'images-to-pdf') && activePage) {
        const src = sources[activePage.sourceDocId];
        if (!src) return;
        const blob = await exportEditedPdfPageAsPngBlob(src, activePage, exportDpi);
        const file = new File([blob], `${base}_page_${activeIndex + 1}.png`, {
          type: 'image/png',
        });
        onSendToTab(target, file);
      } else {
        const bytes = await exportEditedPdfBytes(
          sources,
          pages,
          exportDpi,
          setExportProgress
        );
        const file = new File([bytes.buffer as ArrayBuffer], `${base}_edited.pdf`, {
          type: 'application/pdf',
        });
        onSendToTab(target, file);
      }
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setIsExporting(false);
      setExportProgress(0);
    }
  };

  const stepTilt = (axis: 'tiltX' | 'tiltY' | 'tiltAngle', delta: number) => {
    updateActivePage((pg) => ({
      ...pg,
      [axis]: Math.max(-30, Math.min(30, pg[axis] + delta)),
    }));
  };

  const watermarkModes: { id: WatermarkRemovalMode; label: string }[] = [
    { id: 'all', label: t.pdfEditor.watermarkModeAll },
    { id: 'gray', label: t.pdfEditor.watermarkModeGray },
    { id: 'colored', label: t.pdfEditor.watermarkModeColored },
  ];

  const toolbarItems: {
    id: PdfAnnotationTool;
    label: string;
    icon: React.ReactNode;
    yellow?: boolean;
  }[] = [
    { id: 'select', label: t.pdfEditor.toolView, icon: <MousePointer className="w-3.5 h-3.5" /> },
    { id: 'crop', label: t.pdfEditor.toolCrop, icon: <Crop className="w-3.5 h-3.5" />, yellow: true },
    { id: 'eraser', label: t.pdfEditor.toolEraser, icon: <Eraser className="w-3.5 h-3.5" />, yellow: true },
    {
      id: 'watermark-erase',
      label: t.pdfEditor.toolEraseWatermark,
      icon: <Droplets className="w-3.5 h-3.5" />,
      yellow: true,
    },
    { id: 'whiteout', label: t.pdfEditor.toolWhiteout, icon: <Square className="w-3.5 h-3.5" /> },
    { id: 'text', label: t.pdfEditor.toolText, icon: <TypeIcon className="w-3.5 h-3.5" /> },
    {
      id: 'highlight',
      label: t.pdfEditor.toolHighlight,
      icon: <Highlighter className="w-3.5 h-3.5" />,
      yellow: true,
    },
    { id: 'draw', label: t.pdfEditor.toolDraw, icon: <PenTool className="w-3.5 h-3.5" /> },
  ];

  const activeToolHint = useMemo(() => {
    if (tool === 'eraser') return t.pdfEditor.hintEraser;
    if (tool === 'watermark-erase') return t.pdfEditor.hintEraseWatermark;
    if (tool === 'whiteout') return t.pdfEditor.hintWhiteout;
    if (tool === 'highlight') return t.pdfEditor.hintHighlight;
    if (tool === 'text') return t.pdfEditor.hintText;
    if (tool === 'draw') return t.pdfEditor.hintDraw;
    return null;
  }, [tool, t.pdfEditor]);

  const hasAnnotationsOnActive = Boolean(
    activePage &&
      (activePage.boxes.length > 0 ||
        activePage.texts.length > 0 ||
        activePage.strokes.length > 0 ||
        activePage.eraserStrokes.length > 0)
  );
  const hasTilt = Boolean(
    activePage &&
      (activePage.tiltAngle !== 0 || activePage.tiltX !== 0 || activePage.tiltY !== 0)
  );
  const pdfEraserCursorPx = Math.max(6, (eraserSize / 800) * overlayBoxSize.w);

  return (
    <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-4 items-stretch">
      {/* Hidden input to merge/add extra PDFs or Images */}
      <input
        ref={mergeInputRef}
        type="file"
        multiple
        accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,image/bmp,image/gif"
        onChange={handleMergePick}
        className="hidden"
      />

      {/* Main Stage: Tools Toolbar + Pages Strip + Page Editor Canvas */}
      <div className="flex flex-col space-y-3 min-w-0">
        {isLoadingDoc && <ProgressBar progress={loadProgress} label={t.pdfToImages.loadingPdf} />}

        {/* Top PDF Tool Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F5F6FA] dark:bg-[#1E1E24] border border-black/[0.06] dark:border-white/[0.05] p-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {toolbarItems.map((item) => {
              const active = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!activePage}
                  onClick={() => {
                    setShowOriginal(false);
                    if (item.id === 'crop') {
                      setDraftCrop({ x: 0.08, y: 0.08, width: 0.84, height: 0.84 });
                    }
                    setTool(item.id);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                    active
                      ? item.yellow
                        ? 'bg-[#FACC15] text-[#141418]'
                        : 'bg-[#60CDFF] text-[#141418]'
                      : 'bg-white dark:bg-[#2A2A32] text-[#353542] dark:text-[#D4D4DE] hover:bg-[#ECEEF4] dark:hover:bg-[#353540]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {hasAnnotationsOnActive && (
              <>
                <button
                  type="button"
                  onClick={undoLastAnnotation}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#2A2A32] hover:bg-[#ECEEF4] dark:hover:bg-[#353540] text-xs font-medium text-[#353542] dark:text-[#D4D4DE] cursor-pointer whitespace-nowrap"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>{t.pdfEditor.undoAnnotation}</span>
                </button>
                <button
                  type="button"
                  onClick={clearPageAnnotations}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/12 hover:bg-red-500/20 text-xs font-medium text-red-700 dark:text-red-300 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.pdfEditor.clearAnnotations}</span>
                </button>
              </>
            )}

            <button
              type="button"
              disabled={!activePage || tool === 'crop'}
              onClick={() => setShowOriginal((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                showOriginal
                  ? 'bg-[#FACC15] text-[#141418]'
                  : 'bg-white dark:bg-[#2A2A32] text-[#1D1D24] dark:text-[#E4E4EC] hover:bg-[#ECEEF4] dark:hover:bg-[#3A3A44]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{t.editor.showOriginal}</span>
            </button>
          </div>
        </div>

        {/* Active Tool Helper Banner (Crop Apply OR Tool Hint) */}
        {tool === 'crop' && activePage && (
          <div className="rounded-xl bg-[#F5F6FA] dark:bg-[#1E1E24] border border-[#F59E0B]/45 dark:border-[#FACC15]/40 px-4 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#22222A] dark:text-[#D6D6E2]">
                {t.editor.cropHint}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTool('select')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#3A3A44] text-xs font-medium text-[#141418] dark:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t.editor.cancelCrop}</span>
                </button>
                <button
                  type="button"
                  onClick={applyDraftCrop}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] text-xs font-semibold text-[#141418] cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{t.editor.applyCrop}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
              <span className="text-xs font-semibold text-[#B45309] dark:text-[#FACC15]">
                {t.editor.tiltTitle}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => stepTilt('tiltX', -5)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FACC15]/15 hover:bg-[#FACC15]/30 text-xs font-semibold text-[#92400E] dark:text-[#FDE047] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t.editor.tiltLeft}</span>
                </button>
                <button
                  type="button"
                  onClick={() => stepTilt('tiltX', 5)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FACC15]/15 hover:bg-[#FACC15]/30 text-xs font-semibold text-[#92400E] dark:text-[#FDE047] cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>{t.editor.tiltRight}</span>
                </button>
                <button
                  type="button"
                  onClick={() => stepTilt('tiltY', 5)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FACC15]/15 hover:bg-[#FACC15]/30 text-xs font-semibold text-[#92400E] dark:text-[#FDE047] cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                  <span>{t.editor.tiltUp}</span>
                </button>
                <button
                  type="button"
                  onClick={() => stepTilt('tiltY', -5)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FACC15]/15 hover:bg-[#FACC15]/30 text-xs font-semibold text-[#92400E] dark:text-[#FDE047] cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                  <span>{t.editor.tiltDown}</span>
                </button>
                {hasTilt && (
                  <button
                    type="button"
                    onClick={() =>
                      updateActivePage((pg) => ({
                        ...pg,
                        tiltAngle: 0,
                        tiltX: 0,
                        tiltY: 0,
                      }))
                    }
                    className="px-2.5 py-1.5 text-xs font-semibold text-[#B45309] dark:text-[#FACC15] hover:underline cursor-pointer"
                  >
                    {t.editor.resetTilt}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {activeToolHint && (
          <div className="rounded-xl bg-[#FACC15]/12 border border-[#F59E0B]/35 px-3.5 py-2.5 text-xs font-medium text-[#78350F] dark:text-[#FDE68A] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span>{activeToolHint}</span>
              <button
                type="button"
                onClick={() => setTool('select')}
                className="text-xs font-bold underline cursor-pointer shrink-0"
              >
                {t.pdfEditor.toolView}
              </button>
            </div>
            {tool === 'eraser' && (
              <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#F59E0B]/25">
                <div className="flex items-center gap-2 min-w-[200px] flex-1 max-w-sm">
                  <span className="text-[11px] font-semibold whitespace-nowrap">
                    {t.editor.eraserSize}:
                  </span>
                  <input
                    type="range"
                    min={8}
                    max={72}
                    step={2}
                    value={eraserSize}
                    onChange={(e) => setEraserSize(Number(e.target.value))}
                    className="flex-1 min-w-0 cp-slider cp-slider-yellow"
                  />
                  <span className="font-mono text-[11px] font-bold tabular-nums">
                    {eraserSize}
                  </span>
                  <SliderResetButton
                    isModified={eraserSize !== 26}
                    accent="yellow"
                    label={t.common.resetToDefault}
                    onReset={() => setEraserSize(26)}
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold">{t.editor.eraserMode}:</span>
                  {(['auto', 'white'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setEraserFillMode(m)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        eraserFillMode === m
                          ? 'bg-[#FACC15] text-[#141418]'
                          : 'bg-white/75 dark:bg-[#2A2A32] text-[#353542] dark:text-[#D4D4DE]'
                      }`}
                    >
                      {m === 'auto' ? t.editor.eraserAuto : t.editor.eraserWhite}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Pages Strip + Main Interactive Canvas */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-[164px_1fr] gap-3 items-stretch">
          {/* Pages Strip */}
          <div className="rounded-2xl bg-[#F5F6FA] dark:bg-[#1E1E24] border border-black/[0.06] dark:border-white/[0.05] p-2.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-1 px-1">
              <span className="text-xs font-bold text-[#141418] dark:text-white">
                {t.pdfEditor.pagesTitle} ({pages.length})
              </span>
              <button
                type="button"
                onClick={() => mergeInputRef.current?.click()}
                title={t.pdfEditor.addPages}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#60CDFF] hover:bg-[#77D5FF] text-[#141418] text-[11px] font-bold cursor-pointer shrink-0"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>+</span>
              </button>
            </div>

            <div className="flex md:flex-col gap-2.5 overflow-x-auto md:overflow-y-auto md:max-h-[calc(100vh-330px)] pb-1 md:pb-0">
              {pages.map((pg, idx) => {
                const isSelected = idx === activeIndex;
                const thumbUrl = thumbnails[pg.id];
                const isWatermarkCleaned =
                  pg.watermarkEnabled || pg.boxes.some((b) => b.kind === 'watermark-erase');

                return (
                  <div
                    key={pg.id}
                    className={`shrink-0 w-28 md:w-full rounded-xl overflow-hidden border-2 transition-all bg-white dark:bg-[#26262E] flex flex-col ${
                      isSelected
                        ? 'border-[#60CDFF] shadow-[0_0_0_2px_rgba(96,205,255,0.2)]'
                        : 'border-black/[0.08] dark:border-white/[0.06] opacity-90 hover:opacity-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className="w-full aspect-[3/4] bg-white flex items-center justify-center overflow-hidden cursor-pointer relative"
                    >
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={`${t.common.page} ${idx + 1}`}
                          style={{
                            transform: `rotate(${pg.rotation}deg) scaleX(${
                              pg.flipH ? -1 : 1
                            }) scaleY(${pg.flipV ? -1 : 1})`,
                          }}
                          className="w-full h-full object-contain transition-transform duration-150"
                        />
                      ) : (
                        <div className="w-full h-full bg-[#E4E4EA] animate-pulse" />
                      )}
                      {isWatermarkCleaned && (
                        <span
                          title={t.pdfEditor.watermarkTitle}
                          className="absolute top-1.5 end-1.5 w-5 h-5 rounded-md bg-[#FACC15] text-[#141418] flex items-center justify-center shadow"
                        >
                          <Droplets className="w-3 h-3" />
                        </span>
                      )}
                    </button>

                    <div
                      className={`px-1.5 py-1 flex items-center justify-between gap-1 text-[11px] font-semibold tabular-nums ${
                        isSelected
                          ? 'bg-[#60CDFF] text-[#141418]'
                          : 'bg-[#EFF1F6] dark:bg-[#202027] text-[#2C2C38] dark:text-[#C8C8D4]'
                      }`}
                    >
                      <span>{idx + 1}</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePage(idx, idx - 1)}
                          aria-label={t.pdfEditor.moveEarlier}
                          title={t.pdfEditor.moveEarlier}
                          className="p-0.5 rounded hover:bg-black/10 disabled:opacity-30 cursor-pointer"
                        >
                          {lang === 'ar' ? (
                            <ArrowRight className="w-3 h-3" />
                          ) : (
                            <ArrowUp className="w-3 h-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={idx === pages.length - 1}
                          onClick={() => movePage(idx, idx + 1)}
                          aria-label={t.pdfEditor.moveLater}
                          title={t.pdfEditor.moveLater}
                          className="p-0.5 rounded hover:bg-black/10 disabled:opacity-30 cursor-pointer"
                        >
                          {lang === 'ar' ? (
                            <ArrowLeft className="w-3 h-3" />
                          ) : (
                            <ArrowDown className="w-3 h-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={pages.length <= 1}
                          onClick={() => deletePageAt(idx)}
                          aria-label={t.pdfEditor.deletePage}
                          title={t.pdfEditor.deletePage}
                          className="p-0.5 rounded hover:bg-red-500/20 hover:text-red-700 disabled:opacity-25 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-black/[0.06] dark:border-white/[0.06]">
              <button
                type="button"
                disabled={!activePage}
                onClick={duplicateActivePage}
                title={t.pdfEditor.duplicatePage}
                className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-white dark:bg-[#2A2A32] hover:bg-[#ECEEF4] dark:hover:bg-[#353540] text-[11px] font-semibold text-[#22222A] dark:text-[#E4E4EC] cursor-pointer disabled:opacity-40"
              >
                <Copy className="w-3 h-3" />
                <span className="truncate">{t.pdfEditor.duplicatePage}</span>
              </button>
              <button
                type="button"
                onClick={() => mergeInputRef.current?.click()}
                title={t.pdfEditor.addPages}
                className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-[#FACC15]/20 hover:bg-[#FACC15]/35 text-[11px] font-semibold text-[#92400E] dark:text-[#FDE047] cursor-pointer"
              >
                <FilePlus2 className="w-3 h-3" />
                <span className="truncate">{t.pdfEditor.addPages}</span>
              </button>
            </div>
          </div>

          {/* Interactive PDF Page Canvas Stage */}
          <div className="flex-1 flex flex-col space-y-2.5 min-w-0 min-h-0">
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
              className="relative w-full h-[clamp(420px,calc(100vh-270px),640px)] rounded-2xl bg-[#EAECEF] dark:bg-[#16161B] border border-black/[0.06] dark:border-white/[0.06] overflow-hidden shrink-0"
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
                  {activePage && (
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
                        className="w-full h-full rounded-lg shadow-xl block bg-white"
                      />

                      {/* Interactive Overlay for Crop / Boxes / Draw / Eraser / Text */}
                      <div
                        ref={overlayRef}
                        onPointerDown={handleOverlayPointerDown}
                        onPointerMove={handleOverlayPointerMove}
                        onPointerUp={handleOverlayPointerUp}
                        onPointerLeave={() => {
                          if (tool === 'eraser') setEraserCursorPos(null);
                        }}
                        className={`absolute inset-0 touch-none select-none ${
                          tool === 'eraser'
                            ? 'cursor-none'
                            : tool === 'crop' ||
                              tool === 'watermark-erase' ||
                              tool === 'whiteout' ||
                              tool === 'highlight' ||
                              tool === 'draw'
                            ? 'cursor-crosshair'
                            : tool === 'text'
                            ? 'cursor-text'
                            : stageZoom.canDragPan
                            ? stageZoom.isPanning
                              ? 'cursor-grabbing'
                              : 'cursor-grab'
                            : 'cursor-default'
                        }`}
                      >
                  {/* Crop Box */}
                  {tool === 'crop' && (
                    <div
                      className="absolute border-2 border-[#FACC15] shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] cursor-move"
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

                  {/* Draft Box Preview while dragging watermark-erase / whiteout / highlight */}
                  {draftBox && (
                    <div
                      className={`absolute border-2 pointer-events-none ${
                        tool === 'watermark-erase'
                          ? 'border-[#FACC15] bg-[#FACC15]/25'
                          : tool === 'highlight'
                          ? 'border-amber-400 bg-yellow-300/35'
                          : 'border-[#60CDFF] bg-white/75'
                      }`}
                      style={{
                        left: `${draftBox.x * 100}%`,
                        top: `${draftBox.y * 100}%`,
                        width: `${draftBox.width * 100}%`,
                        height: `${draftBox.height * 100}%`,
                      }}
                    />
                  )}

                  {/* Live SVG preview of active drawing stroke */}
                  {draftStroke && draftStroke.length > 1 && (
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <polyline
                        fill="none"
                        stroke={inkColor}
                        strokeWidth={Math.max(0.4, penWidth * 0.18)}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={draftStroke
                          .map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`)
                          .join(' ')}
                      />
                    </svg>
                  )}

                  {/* Live SVG preview of active PDF eraser stroke */}
                  {draftEraserStroke && draftEraserStroke.length > 0 && (
                    <svg
                      viewBox={`0 0 ${Math.max(1, overlayBoxSize.w)} ${Math.max(1, overlayBoxSize.h)}`}
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      {draftEraserStroke.length === 1 ? (
                        <circle
                          cx={draftEraserStroke[0].x * overlayBoxSize.w}
                          cy={draftEraserStroke[0].y * overlayBoxSize.h}
                          r={pdfEraserCursorPx / 2}
                          fill={draftEraserColor}
                        />
                      ) : (
                        <polyline
                          fill="none"
                          stroke={draftEraserColor}
                          strokeWidth={pdfEraserCursorPx}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={draftEraserStroke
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

                  {/* Live circular cursor ring for PDF eraser */}
                  {tool === 'eraser' && eraserCursorPos && (
                    <div
                      className="absolute rounded-full border-2 border-[#141418] ring-2 ring-[#FACC15] bg-white/45 pointer-events-none -translate-x-1/2 -translate-y-1/2 shadow-sm"
                      style={{
                        left: `${eraserCursorPos.x * 100}%`,
                        top: `${eraserCursorPos.y * 100}%`,
                        width: `${pdfEraserCursorPx}px`,
                        height: `${pdfEraserCursorPx}px`,
                      }}
                    />
                  )}

                  {/* Draggable Text Handles in select/text mode */}
                  {!showOriginal &&
                    (tool === 'select' || tool === 'text') &&
                    activePage.texts.map((txt) => (
                      <div
                        key={txt.id}
                        onPointerDown={(e) =>
                          handleTextHandlePointerDown(txt.id, txt.x, txt.y, e)
                        }
                        title={txt.text}
                        style={{
                          left: `${txt.x * 100}%`,
                          top: `${txt.y * 100}%`,
                        }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-[#60CDFF]/90 text-[#141418] text-[10px] font-bold shadow cursor-move flex items-center gap-1"
                      >
                        <Square className="w-2.5 h-2.5" />
                        <span className="max-w-[70px] truncate">{txt.text}</span>
                        <button
                          type="button"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            updateActivePage((pg) => ({
                              ...pg,
                              texts: pg.texts.filter((tItem) => tItem.id !== txt.id),
                            }));
                          }}
                          className="hover:text-red-700 cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right PDF Controls Sidebar */}
      <aside className="h-full flex flex-col bg-white dark:bg-[#25252B] rounded-2xl border border-black/[0.08] dark:border-white/[0.06] p-4 sm:p-5 space-y-5 overflow-y-auto max-h-[calc(100vh-140px)]">
        {/* 1. Watermark Removal Section (Featured Yellow Accent) */}
        <div className="space-y-3 rounded-2xl bg-[#FACC15]/10 dark:bg-[#FACC15]/[0.07] border border-[#F59E0B]/35 dark:border-[#FACC15]/25 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Droplets className="w-4 h-4 text-[#B45309] dark:text-[#FACC15]" />
              <h2 className="text-sm font-bold text-[#141418] dark:text-white">
                {t.pdfEditor.watermarkTitle}
              </h2>
            </div>
            <button
              type="button"
              disabled={!activePage}
              onClick={() =>
                updateActivePage((pg) => ({
                  ...pg,
                  watermarkEnabled: !pg.watermarkEnabled,
                }))
              }
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activePage?.watermarkEnabled
                  ? 'bg-[#FACC15] text-[#141418]'
                  : 'bg-white dark:bg-[#2E2E36] text-[#353542] dark:text-[#D4D4DE]'
              }`}
            >
              {activePage?.watermarkEnabled ? t.common.apply : t.pdfEditor.watermarkAutoToggle}
            </button>
          </div>

          {/* Toggle button full-width for unmistakable activation */}
          <button
            type="button"
            disabled={!activePage}
            onClick={() =>
              updateActivePage((pg) => ({
                ...pg,
                watermarkEnabled: !pg.watermarkEnabled,
              }))
            }
            className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              activePage?.watermarkEnabled
                ? 'bg-[#FACC15] text-[#141418]'
                : 'bg-white dark:bg-[#2E2E36] hover:bg-[#ECEEF4] dark:hover:bg-[#383842] text-[#141418] dark:text-white border border-[#F59E0B]/40'
            }`}
          >
            <Droplets className="w-4 h-4" />
            <span>{t.pdfEditor.watermarkAutoToggle}</span>
          </button>

          {activePage && (
            <>
              <div className="space-y-1.5">
                <span className="block text-[11px] font-medium text-[#525260] dark:text-[#C8C8D4]">
                  {t.pdfEditor.watermarkModeLabel}
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {watermarkModes.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        updateActivePage((pg) => ({
                          ...pg,
                          watermarkEnabled: true,
                          watermarkMode: m.id,
                        }))
                      }
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        activePage.watermarkMode === m.id && activePage.watermarkEnabled
                          ? 'bg-[#FACC15] text-[#141418]'
                          : 'bg-white dark:bg-[#2E2E36] text-[#353542] dark:text-[#D4D4DE]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#353542] dark:text-[#C8C8D4]">
                    {t.pdfEditor.watermarkStrength}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#B45309] dark:text-[#FACC15]">
                    {activePage.watermarkStrength}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={2}
                    value={activePage.watermarkStrength}
                    onChange={(e) =>
                      updateActivePage(
                        (pg) => ({
                          ...pg,
                          watermarkEnabled: true,
                          watermarkStrength: Number(e.target.value),
                        }),
                        true
                      )
                    }
                    className="flex-1 min-w-0 cp-slider cp-slider-yellow"
                  />
                  <SliderResetButton
                    isModified={activePage.watermarkStrength !== 68}
                    accent="yellow"
                    label={t.common.resetToDefault}
                    onReset={() =>
                      updateActivePage((pg) => ({
                        ...pg,
                        watermarkStrength: 68,
                      }))
                    }
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#353542] dark:text-[#C8C8D4]">
                    {t.pdfEditor.inkProtection}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#B45309] dark:text-[#FACC15]">
                    {activePage.inkProtection}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={activePage.inkProtection}
                    onChange={(e) =>
                      updateActivePage(
                        (pg) => ({
                          ...pg,
                          watermarkEnabled: true,
                          inkProtection: Number(e.target.value),
                        }),
                        true
                      )
                    }
                    className="flex-1 min-w-0 cp-slider cp-slider-yellow"
                  />
                  <SliderResetButton
                    isModified={activePage.inkProtection !== 55}
                    accent="yellow"
                    label={t.common.resetToDefault}
                    onReset={() =>
                      updateActivePage((pg) => ({
                        ...pg,
                        inkProtection: 55,
                      }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setTool('watermark-erase')}
                  className={`w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    tool === 'watermark-erase'
                      ? 'bg-[#FACC15] text-[#141418]'
                      : 'bg-white dark:bg-[#2E2E36] hover:bg-[#ECEEF4] dark:hover:bg-[#383842] text-[#141418] dark:text-white'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>{t.pdfEditor.drawWatermarkBox}</span>
                </button>

                {pages.length > 1 && (
                  <button
                    type="button"
                    onClick={applyWatermarkToAllPages}
                    className="w-full py-2 px-3 rounded-xl bg-[#FACC15]/25 hover:bg-[#FACC15]/40 text-xs font-bold text-[#92400E] dark:text-[#FDE047] transition-colors cursor-pointer"
                  >
                    {t.pdfEditor.applyWatermarkAll}
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* 2. Page Transform & Crop */}
        <div className="space-y-2.5 pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#141418] dark:text-white">
              {t.editor.transformTitle}
            </h2>
            <button
              type="button"
              disabled={!activePage}
              onClick={resetActivePage}
              className="text-[11px] font-semibold text-[#B45309] dark:text-[#FACC15] hover:underline cursor-pointer disabled:opacity-40"
            >
              {t.pdfEditor.resetPage}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!activePage}
              onClick={() =>
                updateActivePage((pg) => ({
                  ...pg,
                  rotation: ((pg.rotation + 270) % 360) as 0 | 90 | 180 | 270,
                }))
              }
              className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] text-xs font-medium text-[#1D1D24] dark:text-[#E4E4EC] cursor-pointer disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.editor.rotateLeft}</span>
            </button>
            <button
              type="button"
              disabled={!activePage}
              onClick={() =>
                updateActivePage((pg) => ({
                  ...pg,
                  rotation: ((pg.rotation + 90) % 360) as 0 | 90 | 180 | 270,
                }))
              }
              className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] text-xs font-medium text-[#1D1D24] dark:text-[#E4E4EC] cursor-pointer disabled:opacity-40"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>{t.editor.rotateRight}</span>
            </button>
            <button
              type="button"
              disabled={!activePage}
              onClick={() =>
                updateActivePage((pg) => ({ ...pg, flipH: !pg.flipH }))
              }
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40 ${
                activePage?.flipH
                  ? 'bg-[#60CDFF] text-[#141418] font-semibold'
                  : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#1D1D24] dark:text-[#E4E4EC]'
              }`}
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
              <span>{t.editor.flipH}</span>
            </button>
            <button
              type="button"
              disabled={!activePage}
              onClick={() =>
                updateActivePage((pg) => ({ ...pg, flipV: !pg.flipV }))
              }
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40 ${
                activePage?.flipV
                  ? 'bg-[#60CDFF] text-[#141418] font-semibold'
                  : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#1D1D24] dark:text-[#E4E4EC]'
              }`}
            >
              <FlipVertical className="w-3.5 h-3.5" />
              <span>{t.editor.flipV}</span>
            </button>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={!activePage}
              onClick={() => {
                if (tool === 'crop') applyDraftCrop();
                else {
                  setDraftCrop({ x: 0.08, y: 0.08, width: 0.84, height: 0.84 });
                  setTool('crop');
                }
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                tool === 'crop'
                  ? 'bg-[#FACC15] text-[#141418]'
                  : 'bg-[#FACC15]/18 text-[#92400E] dark:text-[#FDE047]'
              }`}
            >
              <Crop className="w-3.5 h-3.5" />
              <span>{tool === 'crop' ? t.editor.applyCrop : t.editor.crop}</span>
            </button>
            {activePage?.crop && (
              <button
                type="button"
                onClick={() => updateActivePage((pg) => ({ ...pg, crop: null }))}
                className="px-3 py-2 rounded-xl bg-[#ECEEF4] dark:bg-[#2E2E36] text-xs font-semibold text-[#92400E] dark:text-[#FDE047] cursor-pointer"
              >
                {t.editor.resetCrop}
              </button>
            )}
          </div>

          {pages.length > 1 && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={applyRotationToAllPages}
                className="py-1.5 px-2 rounded-lg bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] text-[11px] font-medium text-[#353542] dark:text-[#D4D4DE] cursor-pointer"
              >
                {t.pdfEditor.applyRotationAll}
              </button>
              <button
                type="button"
                onClick={applyCropToAllPages}
                className="py-1.5 px-2 rounded-lg bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] text-[11px] font-medium text-[#353542] dark:text-[#D4D4DE] cursor-pointer"
              >
                {t.pdfEditor.applyCropAll}
              </button>
            </div>
          )}
        </div>

        {/* 3. Text, Whiteout & Drawing Settings */}
        <div className="space-y-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
          <h2 className="text-sm font-bold text-[#141418] dark:text-white">
            {t.pdfEditor.annotationsTitle}
          </h2>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#525260] dark:text-[#B0B0BE]">
              {t.pdfEditor.textInputLabel}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                onFocus={() => setTool('text')}
                placeholder={t.pdfEditor.textPlaceholder}
                className="flex-1 rounded-xl bg-[#F3F4F8] dark:bg-[#2E2E36] border border-black/[0.10] dark:border-white/[0.07] focus:border-[#60CDFF] focus:outline-none px-3 py-2 text-xs text-[#141418] dark:text-white"
              />
              <button
                type="button"
                onClick={() => setTool('text')}
                className={`px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  tool === 'text'
                    ? 'bg-[#60CDFF] text-[#141418]'
                    : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#1D1D24] dark:text-[#E4E4EC]'
                }`}
              >
                <TypeIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#525260] dark:text-[#B0B0BE]">
                  {t.pdfEditor.fontSize}
                </span>
                <span className="font-mono tabular-nums text-[#0284C7] dark:text-[#60CDFF]">
                  {textSize}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="range"
                  min={14}
                  max={64}
                  step={2}
                  value={textSize}
                  onChange={(e) => setTextSize(Number(e.target.value))}
                  className="flex-1 min-w-0 cp-slider"
                />
                <SliderResetButton
                  isModified={textSize !== 28}
                  accent="blue"
                  label={t.common.resetToDefault}
                  onReset={() => setTextSize(28)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#525260] dark:text-[#B0B0BE]">
                  {t.pdfEditor.penSize}
                </span>
                <span className="font-mono tabular-nums text-[#0284C7] dark:text-[#60CDFF]">
                  {penWidth}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="range"
                  min={2}
                  max={12}
                  step={1}
                  value={penWidth}
                  onChange={(e) => setPenWidth(Number(e.target.value))}
                  className="flex-1 min-w-0 cp-slider"
                />
                <SliderResetButton
                  isModified={penWidth !== 4}
                  accent="blue"
                  label={t.common.resetToDefault}
                  onReset={() => setPenWidth(4)}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#525260] dark:text-[#B0B0BE]">
              {t.pdfEditor.color}
            </span>
            <div className="flex items-center gap-2">
              {['#141418', '#0284C7', '#DC2626', '#15803D', '#B45309'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setInkColor(c)}
                  style={{ backgroundColor: c }}
                  aria-label={c}
                  className={`w-6 h-6 rounded-full cursor-pointer border-2 transition-transform ${
                    inkColor === c
                      ? 'border-[#FACC15] scale-110'
                      : 'border-white/70 dark:border-black/40'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* 4. Cleanup & Tone Adjustments */}
        <div className="space-y-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#141418] dark:text-white">
              {t.editor.adjustmentsTitle}
            </h2>
            {pages.length > 1 && (
              <button
                type="button"
                onClick={applyToneToAllPages}
                className="text-[11px] font-semibold text-[#0284C7] dark:text-[#60CDFF] hover:underline cursor-pointer"
              >
                {t.pdfEditor.applyToneAll}
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={!activePage}
            onClick={() =>
              updateActivePage((pg) => ({ ...pg, cleanScanBw: !pg.cleanScanBw }))
            }
            className={`w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              activePage?.cleanScanBw
                ? 'bg-[#60CDFF] text-[#141418]'
                : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#22222A] dark:text-[#D4D4DE]'
            }`}
          >
            <ScanLine className="w-3.5 h-3.5" />
            <span>{t.pdfEditor.cleanScanBw}</span>
          </button>

          {activePage &&
            (
              [
                { key: 'brightness', label: t.editor.brightness, min: -100, max: 100 },
                { key: 'contrast', label: t.editor.contrast, min: -100, max: 100 },
                { key: 'sharpness', label: t.editor.sharpness, min: 0, max: 100 },
              ] as const
            ).map(({ key, label, min, max }) => {
              const val = activePage[key];
              return (
                <div key={key} className="space-y-1">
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
                      step={2}
                      value={val}
                      onChange={(e) =>
                        updateActivePage(
                          (pg) => ({ ...pg, [key]: Number(e.target.value) }),
                          true
                        )
                      }
                      className="flex-1 min-w-0 cp-slider cp-slider-yellow"
                    />
                    <SliderResetButton
                      isModified={val !== 0}
                      accent="yellow"
                      label={t.common.resetToDefault}
                      onReset={() =>
                        updateActivePage((pg) => ({ ...pg, [key]: 0 }))
                      }
                    />
                  </div>
                </div>
              );
            })}
        </div>

        {/* 5. Export Edited PDF & Send To */}
        <div className="space-y-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#525260] dark:text-[#B0B0BE]">
              {t.pdfEditor.exportDpi}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {([150, 220, 300] as const).map((dpiVal) => (
                <button
                  key={dpiVal}
                  type="button"
                  onClick={() => setExportDpi(dpiVal)}
                  className={`py-2 rounded-xl text-xs font-semibold tabular-nums cursor-pointer ${
                    exportDpi === dpiVal
                      ? 'bg-[#FACC15] text-[#141418]'
                      : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#22222A] dark:text-[#D4D4DE]'
                  }`}
                >
                  {dpiVal}
                </button>
              ))}
            </div>
          </div>

          {isExporting && (
            <ProgressBar progress={exportProgress} label={t.pdfEditor.savingPdf} />
          )}

          <button
            type="button"
            disabled={pages.length === 0 || isExporting}
            onClick={handleExportPdf}
            className="w-full py-3 px-4 rounded-xl bg-[#60CDFF] hover:bg-[#77D5FF] text-[#141418] font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>{isExporting ? t.pdfEditor.savingPdf : t.pdfEditor.savePdfButton}</span>
          </button>

          <button
            type="button"
            disabled={!activePage || isExporting}
            onClick={handleSaveCurrentPagePng}
            className="w-full py-2.5 px-4 rounded-xl bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] text-[#141418] dark:text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.pdfEditor.savePagePng}</span>
          </button>

          {onSendToTab && pages.length > 0 && (
            <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] space-y-2">
              <p className="text-[11px] font-medium text-[#525260] dark:text-[#B0B0BE]">
                {t.editor.sendToTitle}
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => handleSendTo('pdf-to-images')}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] text-[11px] font-semibold text-[#1D1D24] dark:text-[#E4E4EC] cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#60CDFF]" />
                  <span className="truncate max-w-full">{t.pdfEditor.sendToPdfToImages}</span>
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => handleSendTo('enhance')}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl bg-[#FACC15]/15 hover:bg-[#FACC15]/28 text-[11px] font-semibold text-[#1D1D24] dark:text-[#E4E4EC] cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FACC15]" />
                  <span className="truncate max-w-full">{t.nav.enhance}</span>
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => handleSendTo('translate')}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl bg-[#FACC15]/15 hover:bg-[#FACC15]/28 text-[11px] font-semibold text-[#1D1D24] dark:text-[#E4E4EC] cursor-pointer"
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
  );
};
