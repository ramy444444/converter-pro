import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Download,
  FileImage,
  Languages,
  Maximize2,
  MoveHorizontal,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AiEnhancePreset, EditorExportFormat, Language } from '../types';
import { TranslationDict } from '../i18n/translations';
import {
  createAnalysisThumbnailBase64,
  enhanceImage2x,
  isSupportedImageFile,
  loadImageElement,
  renderEnhancePreviewToCanvas,
  triggerDownload,
} from '../utils/imageProcessing';
import {
  analyzeImageForEnhanceWithGemini,
  hasStoredGeminiApiKey,
  MissingApiKeyError,
} from '../utils/geminiClient';
import { DropZone } from './DropZone';
import { PageClearBar } from './PageClearBar';
import { PageUndoButton } from './PageUndoButton';
import { ProgressBar } from './ProgressBar';
import { SliderResetButton } from './SliderResetButton';

interface EnhanceViewProps {
  t: TranslationDict;
  lang: Language;
  jpgQuality: number;
  apiKeyNonce?: number;
  incomingFile?: { file: File; nonce: number } | null;
  onHasImageChange?: (has: boolean) => void;
  onRegisterExporter?: (fn: (() => Promise<File | null>) | null) => void;
  onSendToTab?: (tab: 'images-to-pdf' | 'editor' | 'translate', file: File) => void;
  onOpenSettings?: () => void;
  onRegisterUndo?: (fn: (() => boolean) | null) => void;
}

interface EnhanceSnapshot {
  denoise: number;
  sharpen: number;
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  aiPreset: AiEnhancePreset;
  aiSummary: string | null;
  format: EditorExportFormat;
  zoom: number;
}

const ZOOM_STEPS = [50, 75, 100, 125, 150, 200, 250, 300, 400];

export const EnhanceView: React.FC<EnhanceViewProps> = ({
  t,
  lang,
  jpgQuality,
  apiKeyNonce,
  incomingFile,
  onHasImageChange,
  onRegisterExporter,
  onSendToTab,
  onOpenSettings,
  onRegisterUndo,
}) => {
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [originalName, setOriginalName] = useState<string>('');
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [enhancedUrl, setEnhancedUrl] = useState<string | null>(null);
  const [enhancedDims, setEnhancedDims] = useState<{ width: number; height: number } | null>(
    null
  );
  const [isFullResSynced, setIsFullResSynced] = useState(false);

  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const enhancedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [aiPreset, setAiPreset] = useState<AiEnhancePreset>('auto');
  const [aiSummary, setAiSummary] = useState<string | null>(null);

  const [denoise, setDenoise] = useState<number>(45);
  const [sharpen, setSharpen] = useState<number>(60);
  const [brightness, setBrightness] = useState<number>(0);
  const [contrast, setContrast] = useState<number>(0);
  const [saturation, setSaturation] = useState<number>(0);
  const [warmth, setWarmth] = useState<number>(0);

  const [format, setFormat] = useState<EditorExportFormat>('png');
  const [splitPos, setSplitPos] = useState<number>(50);
  const [zoom, setZoom] = useState<number>(100);
  const [viewportWidth, setViewportWidth] = useState<number>(720);
  const [viewportHeight, setViewportHeight] = useState<number>(560);

  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [missingKeyError, setMissingKeyError] = useState(false);

  const viewportFrameRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const compareRef = useRef<HTMLDivElement | null>(null);
  const pendingZoomAnchorRef = useRef<{
    fx: number;
    fy: number;
    viewportOffsetX?: number;
    viewportOffsetY?: number;
  } | null>(null);
  const wheelDeltaAccumRef = useRef<number>(0);
  const lastWheelTsRef = useRef<number>(0);
  const lastPreviewSliderSignatureRef = useRef<string>('');
  const dragModeRef = useRef<'none' | 'split' | 'pan'>('none');
  const [isPanning, setIsPanning] = useState(false);
  const panPointerIdRef = useRef<number | null>(null);
  const panStartRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number }>({
    x: 0,
    y: 0,
    scrollLeft: 0,
    scrollTop: 0,
  });

  const [undoStack, setUndoStack] = useState<EnhanceSnapshot[]>([]);
  const lastSliderHistoryTimeRef = useRef<number>(0);

  const origUrlRef = useRef<string | null>(null);
  origUrlRef.current = originalUrl;
  const enhUrlRef = useRef<string | null>(null);
  enhUrlRef.current = enhancedUrl;
  const lastIncomingNonceRef = useRef<number>(-1);

  const pushHistory = useCallback(
    (debounce = false) => {
      const now = Date.now();
      if (debounce && now - lastSliderHistoryTimeRef.current < 400) {
        return;
      }
      lastSliderHistoryTimeRef.current = now;
      setUndoStack((prev) => [
        ...prev.slice(-29),
        {
          denoise,
          sharpen,
          brightness,
          contrast,
          saturation,
          warmth,
          aiPreset,
          aiSummary,
          format,
          zoom,
        },
      ]);
    },
    [denoise, sharpen, brightness, contrast, saturation, warmth, aiPreset, aiSummary, format, zoom]
  );

  const handleUndo = useCallback((): boolean => {
    if (undoStack.length === 0) return false;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setDenoise(prevSnapshot.denoise);
    setSharpen(prevSnapshot.sharpen);
    setBrightness(prevSnapshot.brightness);
    setContrast(prevSnapshot.contrast);
    setSaturation(prevSnapshot.saturation);
    setWarmth(prevSnapshot.warmth);
    setAiPreset(prevSnapshot.aiPreset);
    setAiSummary(prevSnapshot.aiSummary);
    setFormat(prevSnapshot.format);
    pendingZoomAnchorRef.current = { fx: 0.5, fy: 0.5 };
    setZoom(prevSnapshot.zoom);
    setIsFullResSynced(false);
    setErrorMsg(null);
    return true;
  }, [undoStack]);

  const undoRef = useRef<() => boolean>(handleUndo);
  undoRef.current = handleUndo;

  useEffect(() => {
    onRegisterUndo?.(() => undoRef.current());
    return () => onRegisterUndo?.(null);
  }, [onRegisterUndo]);

  useEffect(() => {
    return () => {
      if (origUrlRef.current) URL.revokeObjectURL(origUrlRef.current);
      if (enhUrlRef.current) URL.revokeObjectURL(enhUrlRef.current);
      if (enhancedCanvasRef.current) {
        enhancedCanvasRef.current.width = 0;
        enhancedCanvasRef.current.height = 0;
      }
    };
  }, []);

  useEffect(() => {
    const el = viewportFrameRef.current;
    if (!el) return;
    const updateSize = () => {
      if (el.clientWidth > 0) setViewportWidth(el.clientWidth);
      if (el.clientHeight > 0) setViewportHeight(el.clientHeight);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [imgEl, enhancedUrl]);

  const getDisplayBoxSize = useCallback(() => {
    if (!imgEl) return { width: 400, height: 300 };
    const availW = Math.max(200, viewportWidth - 36);
    const availH = Math.max(200, viewportHeight - 36);
    const fitScale = Math.min(availW / imgEl.naturalWidth, availH / imgEl.naturalHeight);
    const scale = fitScale * (zoom / 100);
    return {
      width: Math.max(1, Math.round(imgEl.naturalWidth * scale)),
      height: Math.max(1, Math.round(imgEl.naturalHeight * scale)),
    };
  }, [imgEl, viewportWidth, viewportHeight, zoom]);

  const boxSize = getDisplayBoxSize();

  // Real-time live canvas update that stays sharp across 100%, 200%, 300%, and 400% zoom
  useEffect(() => {
    if (!imgEl || isFullResSynced) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const displayLongEdge = Math.round(Math.max(boxSize.width, boxSize.height) * dpr);
    const maxSafeUpscaleEdge = Math.max(imgEl.naturalWidth, imgEl.naturalHeight) * 2;
    const targetDim = Math.min(
      3000,
      Math.max(1280, Math.min(maxSafeUpscaleEdge, displayLongEdge))
    );

    const sliderSignature = `${denoise}|${sharpen}|${brightness}|${contrast}|${saturation}|${warmth}`;
    const slidersChanged = lastPreviewSliderSignatureRef.current !== sliderSignature;
    lastPreviewSliderSignatureRef.current = sliderSignature;

    const needsTwoStage = slidersChanged && targetDim > 1400;
    const immediateDim = needsTwoStage ? 1150 : targetDim;

    let refineTimer: number | null = null;
    const frame = requestAnimationFrame(() => {
      if (!liveCanvasRef.current) return;
      renderEnhancePreviewToCanvas(
        imgEl,
        liveCanvasRef.current,
        { denoise, sharpen, brightness, contrast, saturation, warmth },
        immediateDim,
        2
      );

      if (needsTwoStage) {
        refineTimer = window.setTimeout(() => {
          if (!liveCanvasRef.current) return;
          renderEnhancePreviewToCanvas(
            imgEl,
            liveCanvasRef.current,
            { denoise, sharpen, brightness, contrast, saturation, warmth },
            targetDim,
            2
          );
        }, 85);
      }
    });

    return () => {
      cancelAnimationFrame(frame);
      if (refineTimer !== null) {
        window.clearTimeout(refineTimer);
      }
    };
  }, [
    imgEl,
    denoise,
    sharpen,
    brightness,
    contrast,
    saturation,
    warmth,
    isFullResSynced,
    boxSize.width,
    boxSize.height,
  ]);

  const clearEnhanceFile = useCallback(() => {
    if (origUrlRef.current) URL.revokeObjectURL(origUrlRef.current);
    if (enhUrlRef.current) URL.revokeObjectURL(enhUrlRef.current);
    if (enhancedCanvasRef.current) {
      enhancedCanvasRef.current.width = 0;
      enhancedCanvasRef.current.height = 0;
      enhancedCanvasRef.current = null;
    }
    setOriginalUrl(null);
    setOriginalName('');
    setImgEl(null);
    setEnhancedUrl(null);
    setEnhancedDims(null);
    setIsFullResSynced(false);
    setAiSummary(null);
    setErrorMsg(null);
    setMissingKeyError(false);
    setBrightness(0);
    setContrast(0);
    setSaturation(0);
    setWarmth(0);
    setDenoise(45);
    setSharpen(60);
    setSplitPos(50);
    setZoom(100);
    setUndoStack([]);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollLeft = 0;
      scrollContainerRef.current.scrollTop = 0;
    }
  }, []);

  const loadSelectedFile = useCallback(
    async (file: File) => {
      if (!isSupportedImageFile(file)) {
        setErrorMsg(t.common.errorInvalidFile);
        return;
      }

      setErrorMsg(null);
      setMissingKeyError(false);
      setAiSummary(null);
      const nextUrl = URL.createObjectURL(file);
      try {
        const loaded = await loadImageElement(nextUrl);
        if (origUrlRef.current) URL.revokeObjectURL(origUrlRef.current);
        if (enhUrlRef.current) URL.revokeObjectURL(enhUrlRef.current);
        if (enhancedCanvasRef.current) {
          enhancedCanvasRef.current.width = 0;
          enhancedCanvasRef.current.height = 0;
          enhancedCanvasRef.current = null;
        }
        setOriginalUrl(nextUrl);
        setOriginalName(file.name);
        setImgEl(loaded);
        setEnhancedUrl(null);
        setEnhancedDims({
          width: loaded.naturalWidth * 2,
          height: loaded.naturalHeight * 2,
        });
        setIsFullResSynced(false);
        setSplitPos(50);
        setZoom(100);
        setUndoStack([]);
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollLeft = 0;
          scrollContainerRef.current.scrollTop = 0;
        }
      } catch {
        URL.revokeObjectURL(nextUrl);
        setErrorMsg(t.common.errorInvalidFile);
      }
    },
    [t.common.errorInvalidFile]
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

  useEffect(() => {
    onHasImageChange?.(Boolean(imgEl));
  }, [imgEl, onHasImageChange]);

  useEffect(() => {
    if (missingKeyError && hasStoredGeminiApiKey()) {
      setMissingKeyError(false);
      setErrorMsg(null);
    }
  }, [apiKeyNonce, missingKeyError]);

  const executeEnhanceWithValues = async (params: {
    denoise: number;
    sharpen: number;
    brightness: number;
    contrast: number;
    saturation: number;
    warmth: number;
  }): Promise<HTMLCanvasElement | null> => {
    if (!imgEl) return null;
    setIsEnhancing(true);
    setProgress(5);
    setErrorMsg(null);
    setMissingKeyError(false);
    try {
      const result = await enhanceImage2x(imgEl, params, setProgress);
      if (enhUrlRef.current) URL.revokeObjectURL(enhUrlRef.current);
      if (enhancedCanvasRef.current) {
        enhancedCanvasRef.current.width = 0;
        enhancedCanvasRef.current.height = 0;
      }
      enhancedCanvasRef.current = result.canvas;
      setEnhancedUrl(result.previewUrl);
      setEnhancedDims({ width: result.width, height: result.height });
      setIsFullResSynced(true);
      return result.canvas;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Enhancement failed');
      return null;
    } finally {
      setTimeout(() => {
        setIsEnhancing(false);
        setProgress(0);
      }, 350);
    }
  };

  const runEnhance = async () => {
    if (!imgEl || isEnhancing || isAnalyzingAi) return;
    await executeEnhanceWithValues({
      denoise,
      sharpen,
      brightness,
      contrast,
      saturation,
      warmth,
    });
  };

  const runAiAutoAdjust = async (presetOverride?: AiEnhancePreset) => {
    if (!imgEl || isEnhancing || isAnalyzingAi) return;
    const chosenPreset = presetOverride ?? aiPreset;
    if (presetOverride) setAiPreset(presetOverride);

    if (!hasStoredGeminiApiKey()) {
      setMissingKeyError(true);
      setErrorMsg(t.common.missingApiKeyError);
      return;
    }

    setIsAnalyzingAi(true);
    setErrorMsg(null);
    setMissingKeyError(false);
    setAiSummary(null);
    setProgress(8);

    try {
      const { base64, mimeType } = createAnalysisThumbnailBase64(imgEl, 768);
      const data = await analyzeImageForEnhanceWithGemini({
        imageBase64: base64,
        mimeType,
        preset: chosenPreset,
        uiLang: lang,
      });

      const nextParams = {
        denoise: data.denoise,
        sharpen: data.sharpen,
        brightness: data.brightness,
        contrast: data.contrast,
        saturation: data.saturation,
        warmth: data.warmth,
      };

      pushHistory();
      setDenoise(nextParams.denoise);
      setSharpen(nextParams.sharpen);
      setBrightness(nextParams.brightness);
      setContrast(nextParams.contrast);
      setSaturation(nextParams.saturation);
      setWarmth(nextParams.warmth);
      setIsFullResSynced(false);
      if (data.summary) setAiSummary(data.summary);

      setIsAnalyzingAi(false);
      await executeEnhanceWithValues(nextParams);
    } catch (err) {
      setIsAnalyzingAi(false);
      setProgress(0);
      if (err instanceof MissingApiKeyError) {
        setMissingKeyError(true);
        setErrorMsg(t.common.missingApiKeyError);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'AI analysis failed');
      }
    }
  };

  const handleSliderChange = (setter: (val: number) => void, value: number) => {
    pushHistory(true);
    setIsFullResSynced(false);
    setter(value);
  };

  const resetToneValues = () => {
    pushHistory();
    setBrightness(0);
    setContrast(0);
    setSaturation(0);
    setWarmth(0);
    setDenoise(45);
    setSharpen(60);
    setIsFullResSynced(false);
    setAiSummary(null);
  };

  const exportCurrentAsFile = async (): Promise<File | null> => {
    if (!imgEl) return null;
    let canvas = isFullResSynced ? enhancedCanvasRef.current : null;
    if (!canvas) {
      canvas = await executeEnhanceWithValues({
        denoise,
        sharpen,
        brightness,
        contrast,
        saturation,
        warmth,
      });
    }
    if (!canvas) return null;
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/png');
    });
    if (!blob) return null;
    const base = originalName.replace(/\.[^.]+$/, '') || 'enhanced-image';
    return new File([blob], `${base}_2x.png`, { type: 'image/png' });
  };

  const exporterRef = useRef<() => Promise<File | null>>(async () => null);
  exporterRef.current = exportCurrentAsFile;

  useEffect(() => {
    onRegisterExporter?.(() => exporterRef.current());
    return () => onRegisterExporter?.(null);
  }, [onRegisterExporter]);

  const handleDownload = async () => {
    if (!imgEl || isBusy) return;
    let canvas = isFullResSynced ? enhancedCanvasRef.current : null;
    if (!canvas) {
      canvas = await executeEnhanceWithValues({
        denoise,
        sharpen,
        brightness,
        contrast,
        saturation,
        warmth,
      });
    }
    if (!canvas) return;

    const mime =
      format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, mime, format === 'png' ? undefined : jpgQuality);
    });
    if (!blob) return;

    const base = originalName.replace(/\.[^.]+$/, '') || 'enhanced-image';
    triggerDownload(blob, `${base}_2x.${format}`);
  };

  const handleSendTo = async (target: 'images-to-pdf' | 'editor' | 'translate') => {
    if (!imgEl || !onSendToTab || isBusy) return;
    const file = await exportCurrentAsFile();
    if (file) {
      onSendToTab(target, file);
    }
  };

  const updateSplitFromClientX = (clientX: number) => {
    const el = compareRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPos(Math.max(2, Math.min(98, pct)));
  };

  const captureZoomFocalPoint = useCallback((clientX?: number, clientY?: number) => {
    const scroller = scrollContainerRef.current;
    const stage = compareRef.current;
    if (!scroller || !stage || stage.clientWidth === 0 || stage.clientHeight === 0) {
      pendingZoomAnchorRef.current = { fx: 0.5, fy: 0.5 };
      return;
    }

    const stageW = stage.clientWidth;
    const stageH = stage.clientHeight;
    const scrollerRect = scroller.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const targetClientX =
      typeof clientX === 'number' ? clientX : scrollerRect.left + scroller.clientWidth / 2;
    const targetClientY =
      typeof clientY === 'number' ? clientY : scrollerRect.top + scroller.clientHeight / 2;

    const fx = Math.max(0, Math.min(1, (targetClientX - stageRect.left) / stageW));
    const fy = Math.max(0, Math.min(1, (targetClientY - stageRect.top) / stageH));

    pendingZoomAnchorRef.current = {
      fx,
      fy,
      viewportOffsetX: Math.max(0, Math.min(scroller.clientWidth, targetClientX - scrollerRect.left)),
      viewportOffsetY: Math.max(0, Math.min(scroller.clientHeight, targetClientY - scrollerRect.top)),
    };
  }, []);

  const applyZoom = useCallback(
    (
      nextZoomOrUpdater: number | ((current: number) => number),
      clientX?: number,
      clientY?: number
    ) => {
      captureZoomFocalPoint(clientX, clientY);
      setZoom((current) => {
        const raw =
          typeof nextZoomOrUpdater === 'function'
            ? nextZoomOrUpdater(current)
            : nextZoomOrUpdater;
        return Math.max(50, Math.min(400, raw));
      });
    },
    [captureZoomFocalPoint]
  );

  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current;
    if (!anchor) return;
    pendingZoomAnchorRef.current = null;
    const scroller = scrollContainerRef.current;
    const stage = compareRef.current;
    if (!scroller || !stage) return;

    const maxLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    if (maxLeft === 0 && maxTop === 0) {
      scroller.scrollLeft = 0;
      scroller.scrollTop = 0;
      return;
    }

    const scrollerRect = scroller.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const stageLeftInContent = stageRect.left - scrollerRect.left + scroller.scrollLeft;
    const stageTopInContent = stageRect.top - scrollerRect.top + scroller.scrollTop;

    const targetCenterX = stageLeftInContent + anchor.fx * stage.clientWidth;
    const targetCenterY = stageTopInContent + anchor.fy * stage.clientHeight;
    const offsetX = anchor.viewportOffsetX ?? scroller.clientWidth / 2;
    const offsetY = anchor.viewportOffsetY ?? scroller.clientHeight / 2;
    scroller.scrollLeft = Math.max(0, Math.min(maxLeft, targetCenterX - offsetX));
    scroller.scrollTop = Math.max(0, Math.min(maxTop, targetCenterY - offsetY));
  }, [zoom, boxSize.width, boxSize.height]);

  const stepZoom = useCallback(
    (direction: 'in' | 'out', clientX?: number, clientY?: number) => {
      applyZoom(
        (current) => {
          if (direction === 'in') {
            const next = ZOOM_STEPS.find((z) => z > current);
            return next ?? 400;
          }
          const prev = [...ZOOM_STEPS].reverse().find((z) => z < current);
          return prev ?? 50;
        },
        clientX,
        clientY
      );
    },
    [applyZoom]
  );

  useEffect(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller || !imgEl) return;

    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 0.5 && Math.abs(e.deltaX) < 0.5) return;
      e.preventDefault();
      e.stopPropagation();

      const now = Date.now();
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta === 0) return;

      if (
        now - lastWheelTsRef.current > 180 ||
        (wheelDeltaAccumRef.current !== 0 &&
          Math.sign(delta) !== Math.sign(wheelDeltaAccumRef.current))
      ) {
        wheelDeltaAccumRef.current = 0;
      }
      lastWheelTsRef.current = now;
      wheelDeltaAccumRef.current += delta;

      if (Math.abs(wheelDeltaAccumRef.current) >= 32) {
        const dir = wheelDeltaAccumRef.current < 0 ? 'in' : 'out';
        wheelDeltaAccumRef.current = 0;
        stepZoom(dir, e.clientX, e.clientY);
      }
    };

    scroller.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      scroller.removeEventListener('wheel', handleWheel);
    };
  }, [imgEl, stepZoom]);

  const stopEnhancePan = useCallback(() => {
    if (dragModeRef.current === 'pan') {
      dragModeRef.current = 'none';
    }
    panPointerIdRef.current = null;
    setIsPanning(false);
  }, []);

  useEffect(() => {
    if (!isPanning) return;

    const handleWindowPointerMove = (e: PointerEvent) => {
      if (dragModeRef.current !== 'pan') return;
      if (panPointerIdRef.current !== null && e.pointerId !== panPointerIdRef.current) return;
      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        stopEnhancePan();
        return;
      }
      const scroller = scrollContainerRef.current;
      if (!scroller) return;
      scroller.scrollLeft = panStartRef.current.scrollLeft - (e.clientX - panStartRef.current.x);
      scroller.scrollTop = panStartRef.current.scrollTop - (e.clientY - panStartRef.current.y);
    };

    const handleWindowEnd = (e: PointerEvent) => {
      if (panPointerIdRef.current !== null && e.pointerId !== panPointerIdRef.current) return;
      stopEnhancePan();
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowEnd);
    window.addEventListener('pointercancel', handleWindowEnd);
    window.addEventListener('blur', stopEnhancePan);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowEnd);
      window.removeEventListener('pointercancel', handleWindowEnd);
      window.removeEventListener('blur', stopEnhancePan);
    };
  }, [isPanning, stopEnhancePan]);

  const startEnhancePan = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return false;
      const scroller = scrollContainerRef.current;
      if (!scroller) return false;

      const isPannable =
        zoom > 100 ||
        scroller.scrollWidth > scroller.clientWidth + 1 ||
        scroller.scrollHeight > scroller.clientHeight + 1;
      if (!isPannable) return false;

      // Ignore clicks on native scrollbar tracks/thumbs
      const rect = scroller.getBoundingClientRect();
      if (
        e.clientX - rect.left >= scroller.clientWidth ||
        e.clientY - rect.top >= scroller.clientHeight
      ) {
        return false;
      }

      e.preventDefault();
      dragModeRef.current = 'pan';
      panPointerIdRef.current = e.pointerId;
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        scrollLeft: scroller.scrollLeft,
        scrollTop: scroller.scrollTop,
      };
      setIsPanning(true);
      return true;
    },
    [zoom]
  );

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (startEnhancePan(e)) {
      e.stopPropagation();
      return;
    }

    dragModeRef.current = 'split';
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    updateSplitFromClientX(e.clientX);
  };

  const handleScrollerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    startEnhancePan(e);
  };

  const handleDividerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    dragModeRef.current = 'split';
    compareRef.current?.setPointerCapture(e.pointerId);
    updateSplitFromClientX(e.clientX);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragModeRef.current === 'split') {
      updateSplitFromClientX(e.clientX);
    }
  };

  const handleStagePointerUp = () => {
    if (dragModeRef.current === 'split') {
      dragModeRef.current = 'none';
    }
  };

  const aiPresets: { id: AiEnhancePreset; label: string }[] = [
    { id: 'auto', label: t.enhance.aiPresetAuto },
    { id: 'vivid', label: t.enhance.aiPresetVivid },
    { id: 'portrait', label: t.enhance.aiPresetPortrait },
    { id: 'lowlight', label: t.enhance.aiPresetLowlight },
    { id: 'document', label: t.enhance.aiPresetDocument },
  ];

  const isBusy = isAnalyzingAi || isEnhancing;
  const showFullResLayer = Boolean(enhancedUrl) && isFullResSynced;

  return (
    <div className="flex-1 flex flex-col gap-3">
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4 items-stretch min-w-0">
        {/* Main Live Before / After Workspace */}
      <section className="flex flex-col h-full min-w-0 bg-white dark:bg-[#25252B] rounded-2xl border border-black/[0.08] dark:border-white/[0.06] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <PageUndoButton
              canUndo={undoStack.length > 0}
              onUndo={handleUndo}
              label={t.common.undo}
            />
            <h1 className="text-lg font-bold text-[#141418] dark:text-white truncate max-w-md">
              {imgEl ? originalName : t.enhance.title}
            </h1>
          </div>
          {imgEl && (
            <div className="flex items-center gap-2 text-xs text-[#5A5A68] dark:text-[#A8A8B6] tabular-nums">
              <span>
                {t.enhance.originalSize}: {imgEl.naturalWidth}×{imgEl.naturalHeight}
              </span>
              {enhancedDims && (
                <>
                  <span>·</span>
                  <span className="text-[#0284C7] dark:text-[#60CDFF] font-semibold">
                    {t.enhance.enhancedSize}: {enhancedDims.width}×{enhancedDims.height}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        <DropZone
          accept="image/jpeg,image/png,image/webp,image/bmp,image/gif,.jpg,.jpeg,.png,.webp,.bmp,.gif"
          compact={Boolean(imgEl)}
          title={imgEl ? t.enhance.changeImage : t.enhance.dropTitle}
          subtitle={t.enhance.dropSubtitle}
          onFilesSelected={handleFiles}
        />

        {errorMsg && (
          <div className="rounded-xl bg-red-500/12 border border-red-500/30 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex flex-wrap items-center justify-between gap-3">
            <span>{errorMsg}</span>
            {missingKeyError && onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-3 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] text-[#141418] text-xs font-bold transition-colors cursor-pointer shrink-0"
              >
                {t.common.openSettings}
              </button>
            )}
          </div>
        )}

        {aiSummary && (
          <div className="rounded-xl bg-[#FACC15]/14 border border-[#F59E0B]/40 px-4 py-3 text-sm text-[#141418] dark:text-[#FEF3C7]">
            {aiSummary}
          </div>
        )}

        {!imgEl || !originalUrl ? (
          <div className="flex-1 flex flex-col items-center justify-center rounded-2xl bg-[#F5F6FA] dark:bg-[#1E1E24] border border-black/[0.06] dark:border-white/[0.04] py-12 px-6 text-center min-h-[260px]">
            <div className="w-12 h-12 rounded-2xl bg-[#E4E7F0] dark:bg-[#2E2E36] text-[#5A5A68] dark:text-[#9A9AA8] flex items-center justify-center mx-auto mb-3">
              <Sparkles className="w-6 h-6" />
            </div>
            <h2 className="text-base font-semibold text-[#141418] dark:text-white">
              {t.enhance.emptyTitle}
            </h2>
            <p className="text-sm text-[#5A5A68] dark:text-[#9A9AA8] mt-1 max-w-md mx-auto">
              {t.enhance.emptyDesc}
            </p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col space-y-3 min-w-0 min-h-0">
            {/* Zoom & Comparison Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F5F6FA] dark:bg-[#1E1E24] border border-black/[0.06] dark:border-white/[0.05] px-3.5 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => stepZoom('out')}
                  disabled={zoom <= 50}
                  aria-label={t.enhance.zoomOut}
                  title={t.enhance.zoomOut}
                  className="p-1.5 rounded-lg bg-white dark:bg-[#2A2A32] hover:bg-[#ECEEF4] dark:hover:bg-[#353540] text-[#141418] dark:text-white disabled:opacity-35 cursor-pointer"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="min-w-[52px] text-center text-xs font-mono tabular-nums font-semibold text-[#0284C7] dark:text-[#60CDFF]">
                  {zoom}%
                </span>
                <button
                  type="button"
                  onClick={() => stepZoom('in')}
                  disabled={zoom >= 400}
                  aria-label={t.enhance.zoomIn}
                  title={t.enhance.zoomIn}
                  className="p-1.5 rounded-lg bg-white dark:bg-[#2A2A32] hover:bg-[#ECEEF4] dark:hover:bg-[#353540] text-[#141418] dark:text-white disabled:opacity-35 cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-1 ms-1">
                  {[100, 200, 300, 400].map((presetZoom) => (
                    <button
                      key={presetZoom}
                      type="button"
                      onClick={() => applyZoom(presetZoom)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                        zoom === presetZoom
                          ? 'bg-[#60CDFF] text-[#141418]'
                          : 'bg-white dark:bg-[#2A2A32] text-[#444452] dark:text-[#C8C8D4] hover:bg-[#ECEEF4] dark:hover:bg-[#353540]'
                      }`}
                    >
                      {presetZoom}%
                    </button>
                  ))}
                </div>
                {zoom !== 100 && (
                  <button
                    type="button"
                    onClick={() => applyZoom(100)}
                    aria-label={t.enhance.zoomFit}
                    title={t.enhance.zoomFit}
                    className="p-1.5 rounded-lg bg-white dark:bg-[#2A2A32] hover:bg-[#ECEEF4] dark:hover:bg-[#353540] text-[#444452] dark:text-[#C8C8D4] cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-[#5A5A68] dark:text-[#A8A8B6]">
                <span>{zoom > 100 ? t.enhance.panHint : t.enhance.sliderHint}</span>
                <span className="font-mono tabular-nums text-[#0284C7] dark:text-[#60CDFF] font-semibold">
                  {Math.round(splitPos)}%
                </span>
              </div>
            </div>

            {/* Scrollable & Pannable Live Before / After Viewport */}
            <div
              ref={viewportFrameRef}
              className="relative w-full h-[clamp(400px,calc(100vh-270px),620px)] rounded-2xl bg-[#EAECEF] dark:bg-[#16161B] border border-black/[0.06] dark:border-white/[0.06] overflow-hidden shrink-0"
            >
              <div
                dir="ltr"
                ref={scrollContainerRef}
                onPointerDown={handleScrollerPointerDown}
                className={`absolute inset-0 overflow-auto flex select-none ${
                  zoom > 100
                    ? isPanning
                      ? 'cursor-grabbing touch-none'
                      : 'cursor-grab touch-none'
                    : ''
                }`}
              >
                <div
                  className="m-auto shrink-0"
                  style={
                    zoom > 100
                      ? {
                          paddingLeft: `${
                            boxSize.width + 32 <= viewportWidth
                              ? Math.max(16, Math.round((viewportWidth - boxSize.width) / 2) + 80)
                              : 16
                          }px`,
                          paddingRight: `${
                            boxSize.width + 32 <= viewportWidth
                              ? Math.max(16, Math.round((viewportWidth - boxSize.width) / 2) + 80)
                              : 16
                          }px`,
                          paddingTop: `${
                            boxSize.height + 32 <= viewportHeight
                              ? Math.max(16, Math.round((viewportHeight - boxSize.height) / 2) + 80)
                              : 16
                          }px`,
                          paddingBottom: `${
                            boxSize.height + 32 <= viewportHeight
                              ? Math.max(16, Math.round((viewportHeight - boxSize.height) / 2) + 80)
                              : 16
                          }px`,
                        }
                      : { padding: '16px' }
                  }
                >
                  <div
                    ref={compareRef}
                    onPointerDown={handleStagePointerDown}
                    onPointerMove={handleStagePointerMove}
                    onPointerUp={handleStagePointerUp}
                    onPointerCancel={handleStagePointerUp}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft') setSplitPos((p) => Math.max(2, p - 4));
                      if (e.key === 'ArrowRight') setSplitPos((p) => Math.min(98, p + 4));
                    }}
                    style={{
                      width: `${boxSize.width}px`,
                      height: `${boxSize.height}px`,
                    }}
                    className={`relative shrink-0 select-none touch-none rounded-lg overflow-hidden shadow-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF] ${
                      zoom > 100
                        ? isPanning
                          ? 'cursor-grabbing'
                          : 'cursor-grab'
                        : 'cursor-ew-resize'
                    }`}
                  >
                    {/* Before (Original) */}
                    <img
                      src={originalUrl}
                      alt={t.enhance.beforeLabel}
                      draggable={false}
                      className="absolute inset-0 w-full h-full object-fill block pointer-events-none"
                    />

                    {/* After (Live Canvas OR Full-Res 2x Image) */}
                    {showFullResLayer && enhancedUrl ? (
                      <img
                        src={enhancedUrl}
                        alt={t.enhance.afterLabel}
                        draggable={false}
                        className="absolute inset-0 w-full h-full object-fill block pointer-events-none"
                        style={{
                          clipPath: `inset(0 0 0 ${splitPos}%)`,
                        }}
                      />
                    ) : (
                      <canvas
                        ref={liveCanvasRef}
                        className="absolute inset-0 w-full h-full object-fill block pointer-events-none"
                        style={{
                          clipPath: `inset(0 0 0 ${splitPos}%)`,
                        }}
                      />
                    )}

                    {/* Labels */}
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-black/70 text-[11px] font-medium text-white backdrop-blur-sm pointer-events-none">
                      {t.enhance.beforeLabel}
                    </span>
                    <span className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-[#60CDFF] text-[11px] font-semibold text-[#141418] pointer-events-none">
                      {t.enhance.afterLabel}
                    </span>

                    {/* Vertical Divider & Draggable Handle */}
                    <div
                      onPointerDown={handleDividerPointerDown}
                      className="absolute inset-y-0 -translate-x-1/2 w-8 flex items-center justify-center cursor-ew-resize z-10"
                      style={{ left: `${splitPos}%` }}
                    >
                      <div className="w-0.5 h-full bg-[#60CDFF] shadow-[0_0_8px_rgba(96,205,255,0.75)] pointer-events-none" />
                      <div className="absolute top-1/2 -translate-x-0 -translate-y-1/2 w-9 h-9 rounded-full bg-[#60CDFF] text-[#141418] shadow-lg flex items-center justify-center border-2 border-white dark:border-[#1C1C21]">
                        <MoveHorizontal className="w-4 h-4" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Controls Sidebar */}
      <aside className="h-full flex flex-col bg-white dark:bg-[#25252B] rounded-2xl border border-black/[0.08] dark:border-white/[0.06] p-4 sm:p-5 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#141418] dark:text-white">
            {t.enhance.controlsTitle}
          </h2>
          <span className="text-xs font-semibold text-[#0284C7] dark:text-[#60CDFF]">
            {t.enhance.upscaleBadge}
          </span>
        </div>

        {/* AI Auto Adjustments Section */}
        <div className="space-y-3 pb-4 border-b border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[#B45309] dark:text-[#FACC15]">
              {t.enhance.aiSectionTitle}
            </h3>
            <button
              type="button"
              disabled={!imgEl || isBusy}
              onClick={resetToneValues}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B45309] dark:text-[#FACC15] hover:underline disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t.enhance.aiResetTone}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {aiPresets.map((preset) => {
              const active = aiPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={!imgEl || isBusy}
                  onClick={() => {
                    if (aiPreset !== preset.id) {
                      pushHistory();
                      setAiPreset(preset.id);
                    }
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                    preset.id === 'auto' ? 'col-span-2' : ''
                  } ${
                    active
                      ? 'bg-[#FACC15] text-[#141418] font-semibold'
                      : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#22222A] dark:text-[#D4D4DE] hover:bg-[#E0E4EE] dark:hover:bg-[#383842]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={!imgEl || isBusy}
            onClick={() => runAiAutoAdjust()}
            className="w-full py-2.5 px-4 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#141418] font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Wand2 className="w-4 h-4" />
            <span>
              {isAnalyzingAi ? t.enhance.aiAnalyzing : t.enhance.aiAnalyzeButton}
            </span>
          </button>
        </div>

        {/* Live-reactive Adjustment Sliders */}
        <div className="space-y-3.5">
          {[
            {
              label: t.enhance.denoiseStrength,
              value: denoise,
              defaultValue: 45,
              set: setDenoise,
              min: 0,
              max: 100,
              step: 5,
              suffix: '%',
              isTone: false,
            },
            {
              label: t.enhance.sharpenStrength,
              value: sharpen,
              defaultValue: 60,
              set: setSharpen,
              min: 0,
              max: 100,
              step: 5,
              suffix: '%',
              isTone: false,
            },
            {
              label: t.enhance.brightness,
              value: brightness,
              defaultValue: 0,
              set: setBrightness,
              min: -50,
              max: 50,
              step: 1,
              suffix: '',
              isTone: true,
            },
            {
              label: t.enhance.contrast,
              value: contrast,
              defaultValue: 0,
              set: setContrast,
              min: -50,
              max: 50,
              step: 1,
              suffix: '',
              isTone: true,
            },
            {
              label: t.enhance.saturation,
              value: saturation,
              defaultValue: 0,
              set: setSaturation,
              min: -50,
              max: 50,
              step: 1,
              suffix: '',
              isTone: true,
            },
            {
              label: t.enhance.warmth,
              value: warmth,
              defaultValue: 0,
              set: setWarmth,
              min: -50,
              max: 50,
              step: 1,
              suffix: '',
              isTone: true,
            },
          ].map((item) => (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#353542] dark:text-[#C8C8D4]">{item.label}</span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    item.isTone
                      ? 'text-[#B45309] dark:text-[#FACC15]'
                      : 'text-[#0284C7] dark:text-[#60CDFF]'
                  }`}
                >
                  {item.value > 0 && item.min < 0 ? `+${item.value}` : item.value}
                  {item.suffix}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={item.min}
                  max={item.max}
                  step={item.step}
                  disabled={!imgEl || isBusy}
                  value={item.value}
                  onChange={(e) =>
                    handleSliderChange(item.set, Number(e.target.value))
                  }
                  className={`flex-1 min-w-0 cp-slider ${item.isTone ? 'cp-slider-yellow' : ''} disabled:opacity-40`}
                />
                <SliderResetButton
                  isModified={item.value !== item.defaultValue}
                  disabled={!imgEl || isBusy}
                  accent={item.isTone ? 'yellow' : 'blue'}
                  label={t.common.resetToDefault}
                  onReset={() => {
                    pushHistory();
                    setIsFullResSynced(false);
                    item.set(item.defaultValue);
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        {isBusy && (
          <ProgressBar
            progress={progress}
            label={isAnalyzingAi ? t.enhance.aiAnalyzing : t.enhance.enhancing}
          />
        )}

        <button
          type="button"
          disabled={!imgEl || isBusy}
          onClick={runEnhance}
          className="w-full py-2.5 px-4 rounded-xl bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#3A3A44] text-[#141418] dark:text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          <span>{isEnhancing ? t.enhance.enhancing : t.enhance.enhanceButton}</span>
        </button>

        {imgEl && (
          <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.06] space-y-3">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#525260] dark:text-[#B0B0BE]">
                {t.enhance.downloadFormat}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['png', 'jpg', 'webp'] as EditorExportFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => {
                      if (format !== fmt) {
                        pushHistory();
                        setFormat(fmt);
                      }
                    }}
                    className={`py-2 rounded-xl text-xs font-semibold uppercase transition-colors cursor-pointer ${
                      format === fmt
                        ? 'bg-[#60CDFF] text-[#141418]'
                        : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#22222A] dark:text-[#D4D4DE] hover:bg-[#E0E4EE] dark:hover:bg-[#383842]'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={handleDownload}
              className="w-full py-3 px-4 rounded-xl bg-[#60CDFF] hover:bg-[#77D5FF] text-[#141418] font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{t.enhance.downloadButton}</span>
            </button>

            {onSendToTab && (
              <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06] space-y-2">
                <p className="text-[11px] font-medium text-[#525260] dark:text-[#B0B0BE]">
                  {t.editor.sendToTitle}
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleSendTo('images-to-pdf')}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] text-[11px] font-semibold text-[#1D1D24] dark:text-[#E4E4EC] transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    <FileImage className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#60CDFF]" />
                    <span className="truncate max-w-full">{t.nav.imagesToPdf}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleSendTo('editor')}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-[#E0E4EE] dark:hover:bg-[#383842] text-[11px] font-semibold text-[#1D1D24] dark:text-[#E4E4EC] transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#60CDFF]" />
                    <span className="truncate max-w-full">{t.nav.editor}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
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
        )}
      </aside>
      </div>

      <PageClearBar
        t={t}
        hasFile={Boolean(imgEl)}
        fileSummary={
          imgEl
            ? `${originalName} · ${imgEl.naturalWidth}×${imgEl.naturalHeight} ${t.common.pixels}`
            : undefined
        }
        disabled={isBusy}
        onClear={clearEnhanceFile}
      />
    </div>
  );
};
