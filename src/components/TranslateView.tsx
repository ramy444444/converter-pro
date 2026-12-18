import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  FileDown,
  FileText,
  Languages,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Language,
  TranslateSourceLang,
  TranslateTargetLang,
  TranslateTone,
} from '../types';
import { TranslationDict } from '../i18n/translations';
import {
  createAnalysisThumbnailBase64,
  isSupportedImageFile,
  loadImageElement,
  triggerDownload,
} from '../utils/imageProcessing';
import {
  loadPdfDocument,
  parsePageRange,
  renderPdfPageDataUrl,
  renderPdfPageForAi,
  translatedPagesToPdfBytes,
} from '../utils/pdfUtils';
import {
  hasStoredGeminiApiKey,
  MissingApiKeyError,
  translateDocumentWithGemini,
} from '../utils/geminiClient';
import { DropZone } from './DropZone';
import { PageClearBar } from './PageClearBar';
import { PageUndoButton } from './PageUndoButton';
import { ProgressBar } from './ProgressBar';
import { ZoomHudBar } from './ZoomHudBar';
import { useStageZoom } from '../hooks/useStageZoom';

interface TranslateViewProps {
  t: TranslationDict;
  lang: Language;
  apiKeyNonce?: number;
  incomingFile?: { file: File; nonce: number } | null;
  onHasFileChange?: (has: boolean) => void;
  onOpenSettings?: () => void;
  onRegisterUndo?: (fn: (() => boolean) | null) => void;
}

interface TranslatedPageResult {
  pageNumber: number;
  text: string;
}

interface TranslateHistorySnapshot {
  sourceLang: TranslateSourceLang;
  targetLang: TranslateTargetLang;
  tone: TranslateTone;
  pageRangeInput: string;
  selectedPage: number;
  translatedPages: TranslatedPageResult[];
  detectedSource: 'ar' | 'en' | null;
}

export const TranslateView: React.FC<TranslateViewProps> = ({
  t,
  lang,
  apiKeyNonce,
  incomingFile,
  onHasFileChange,
  onOpenSettings,
  onRegisterUndo,
}) => {
  const [docType, setDocType] = useState<'none' | 'image' | 'pdf'>('none');
  const [fileName, setFileName] = useState('');

  // Image state
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);

  // PDF state
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [selectedPage, setSelectedPage] = useState(1);
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});
  const [largePreviewUrl, setLargePreviewUrl] = useState('');
  const [pageRangeInput, setPageRangeInput] = useState('');

  // Translation options
  const [sourceLang, setSourceLang] = useState<TranslateSourceLang>('auto');
  const [targetLang, setTargetLang] = useState<TranslateTargetLang>(
    lang === 'ar' ? 'en' : 'ar'
  );
  const [tone, setTone] = useState<TranslateTone>('natural');

  // Results
  const [translatedPages, setTranslatedPages] = useState<TranslatedPageResult[]>([]);
  const [detectedSource, setDetectedSource] = useState<'ar' | 'en' | null>(null);

  // Loading & UI state
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [missingKeyError, setMissingKeyError] = useState(false);
  const [copied, setCopied] = useState(false);

  const [undoStack, setUndoStack] = useState<TranslateHistorySnapshot[]>([]);
  const [previewDims, setPreviewDims] = useState<{ width: number; height: number }>({
    width: 600,
    height: 800,
  });
  const lastRangeHistoryTimeRef = useRef(0);

  const imageUrlRef = useRef<string | null>(null);
  imageUrlRef.current = imageUrl;
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  pdfDocRef.current = pdfDoc;
  const loadTokenRef = useRef(0);
  const lastIncomingNonceRef = useRef<number>(-1);

  const stageZoom = useStageZoom({
    contentWidth: previewDims.width,
    contentHeight: previewDims.height,
    enabled:
      docType === 'image'
        ? Boolean(imageUrl)
        : docType === 'pdf' && Boolean(largePreviewUrl),
  });
  const resetStageZoom = stageZoom.resetZoom;

  const pushHistory = useCallback(
    (debounce = false) => {
      const now = Date.now();
      if (debounce && now - lastRangeHistoryTimeRef.current < 450) {
        return;
      }
      lastRangeHistoryTimeRef.current = now;
      setUndoStack((prev) => [
        ...prev.slice(-29),
        {
          sourceLang,
          targetLang,
          tone,
          pageRangeInput,
          selectedPage,
          translatedPages: translatedPages.map((p) => ({ ...p })),
          detectedSource,
        },
      ]);
    },
    [sourceLang, targetLang, tone, pageRangeInput, selectedPage, translatedPages, detectedSource]
  );

  const handleUndo = useCallback((): boolean => {
    if (undoStack.length === 0) return false;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setSourceLang(prevSnapshot.sourceLang);
    setTargetLang(prevSnapshot.targetLang);
    setTone(prevSnapshot.tone);
    setPageRangeInput(prevSnapshot.pageRangeInput);
    setSelectedPage(prevSnapshot.selectedPage);
    setTranslatedPages(prevSnapshot.translatedPages);
    setDetectedSource(prevSnapshot.detectedSource);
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
      if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
      pdfDoc?.cleanup();
    };
  }, [pdfDoc]);

  useEffect(() => {
    onHasFileChange?.(docType !== 'none');
  }, [docType, onHasFileChange]);

  const parsedRange = useMemo(() => {
    if (docType !== 'pdf' || numPages === 0) return { pages: [], valid: true };
    return parsePageRange(pageRangeInput, numPages);
  }, [docType, pageRangeInput, numPages]);

  const combinedTranslatedText = useMemo(() => {
    if (translatedPages.length === 0) return '';
    if (translatedPages.length === 1) return translatedPages[0].text;
    return translatedPages
      .map((p) => `--- ${t.common.page} ${p.pageNumber} ---\n${p.text}`)
      .join('\n\n');
  }, [translatedPages, t.common.page]);

  const activeTranslatedPage = useMemo(() => {
    if (translatedPages.length === 0) return null;
    if (docType === 'image') return translatedPages[0];
    return (
      translatedPages.find((p) => p.pageNumber === selectedPage) ??
      translatedPages[0]
    );
  }, [translatedPages, docType, selectedPage]);

  const clearTranslateFile = useCallback(() => {
    loadTokenRef.current += 1;
    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current);
    }
    pdfDocRef.current?.cleanup();
    setDocType('none');
    setFileName('');
    setImageUrl(null);
    setImgEl(null);
    setPdfDoc(null);
    setNumPages(0);
    setSelectedPage(1);
    setThumbnails({});
    setLargePreviewUrl('');
    setPageRangeInput('');
    setTranslatedPages([]);
    setDetectedSource(null);
    setErrorMsg(null);
    setMissingKeyError(false);
    setCopied(false);
    setUndoStack([]);
    resetStageZoom();
  }, [resetStageZoom]);

  const handleFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const file = fileList[0];
      if (!file) return;

      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      const isImg = isSupportedImageFile(file);

    if (!isPdf && !isImg) {
      setErrorMsg(t.common.errorInvalidFile);
      return;
    }

    const token = ++loadTokenRef.current;
    setErrorMsg(null);
    setMissingKeyError(false);
    setTranslatedPages([]);
    setDetectedSource(null);

      if (isImg) {
        setIsLoadingFile(true);
        setProgress(20);
        setProgressLabel(t.translate.loadingFile);
        const nextUrl = URL.createObjectURL(file);
        try {
          const loaded = await loadImageElement(nextUrl);
          if (loadTokenRef.current !== token) {
            URL.revokeObjectURL(nextUrl);
            return;
          }
          if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
          pdfDocRef.current?.cleanup();
          setPdfDoc(null);
          setNumPages(0);
          setThumbnails({});
          setLargePreviewUrl('');
          setPageRangeInput('');

          setImageUrl(nextUrl);
          setImgEl(loaded);
          setPreviewDims({ width: loaded.naturalWidth, height: loaded.naturalHeight });
          setFileName(file.name);
          setDocType('image');
          resetStageZoom();
        } catch {
          URL.revokeObjectURL(nextUrl);
          setErrorMsg(t.common.errorInvalidFile);
        } finally {
          if (loadTokenRef.current === token) {
            setIsLoadingFile(false);
            setProgress(0);
          }
        }
        return;
      }

      // PDF handling
      setIsLoadingFile(true);
      setProgress(10);
      setProgressLabel(t.translate.loadingFile);
      setThumbnails({});
      setLargePreviewUrl('');
      setPageRangeInput('');

      try {
        const doc = await loadPdfDocument(file);
        if (loadTokenRef.current !== token) {
          doc.cleanup();
          return;
        }

        if (imageUrlRef.current) {
          URL.revokeObjectURL(imageUrlRef.current);
          setImageUrl(null);
        }
        setImgEl(null);
        setPdfDoc(doc);
        setFileName(file.name);
        setNumPages(doc.numPages);
        setSelectedPage(1);
        setDocType('pdf');
        resetStageZoom();

        const firstPreview = await renderPdfPageDataUrl(doc, 1, 1500);
        if (loadTokenRef.current !== token) return;
        setLargePreviewUrl(firstPreview);
        setProgress(30);

        const thumbs: Record<number, string> = {};
        for (let p = 1; p <= doc.numPages; p++) {
          if (loadTokenRef.current !== token) return;
          const thumbUrl = await renderPdfPageDataUrl(doc, p, 160);
          thumbs[p] = thumbUrl;
          setThumbnails({ ...thumbs });
          setProgress(30 + Math.round((p / doc.numPages) * 70));
        }
      } catch (err) {
        if (loadTokenRef.current === token) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to load PDF');
        }
      } finally {
        if (loadTokenRef.current === token) {
          setIsLoadingFile(false);
          setProgress(0);
        }
      }
    },
    [t.common.errorInvalidFile, t.translate.loadingFile, resetStageZoom]
  );

  useEffect(() => {
    if (!incomingFile || incomingFile.nonce === lastIncomingNonceRef.current) return;
    lastIncomingNonceRef.current = incomingFile.nonce;
    void handleFiles([incomingFile.file]);
  }, [incomingFile, handleFiles]);

  useEffect(() => {
    if (docType !== 'pdf' || !pdfDoc || selectedPage < 1 || selectedPage > numPages) {
      return;
    }
    let cancelled = false;
    renderPdfPageDataUrl(pdfDoc, selectedPage, 1500)
      .then((url) => {
        if (!cancelled) setLargePreviewUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [docType, pdfDoc, selectedPage, numPages]);

  const handleSourceLangChange = (next: TranslateSourceLang) => {
    if (next === sourceLang) return;
    pushHistory();
    setSourceLang(next);
    if (next === 'ar') setTargetLang('en');
    if (next === 'en') setTargetLang('ar');
  };

  const handleTargetLangChange = (next: TranslateTargetLang) => {
    if (next === targetLang) return;
    pushHistory();
    setTargetLang(next);
    if (sourceLang !== 'auto') {
      setSourceLang(next === 'ar' ? 'en' : 'ar');
    }
  };

  const handleSwap = () => {
    pushHistory();
    const effectiveSource: TranslateTargetLang =
      sourceLang === 'auto'
        ? detectedSource ?? (targetLang === 'ar' ? 'en' : 'ar')
        : sourceLang;
    setSourceLang(targetLang);
    setTargetLang(effectiveSource);
    setDetectedSource(null);
  };

  useEffect(() => {
    if (missingKeyError && hasStoredGeminiApiKey()) {
      setMissingKeyError(false);
      setErrorMsg(null);
    }
  }, [apiKeyNonce, missingKeyError]);

  const callDocumentTranslateApi = async (
    imageBase64: string,
    mimeType: string
  ): Promise<{ translatedText: string; detectedSourceLang: 'ar' | 'en' }> => {
    return translateDocumentWithGemini({
      imageBase64,
      mimeType,
      sourceLang,
      targetLang,
      tone,
      uiLang: lang,
    });
  };

  const handleTranslateDocument = async () => {
    if (docType === 'none' || isTranslating || isLoadingFile) return;
    if (docType === 'pdf' && (!parsedRange.valid || parsedRange.pages.length === 0)) {
      return;
    }

    if (!hasStoredGeminiApiKey()) {
      setMissingKeyError(true);
      setErrorMsg(t.common.missingApiKeyError);
      return;
    }

    if (translatedPages.length > 0) {
      pushHistory();
    }
    setIsTranslating(true);
    setErrorMsg(null);
    setMissingKeyError(false);
    setTranslatedPages([]);
    setDetectedSource(null);

    try {
      if (docType === 'image' && imgEl) {
        setProgress(25);
        setProgressLabel(t.translate.translating);
        const { base64, mimeType } = createAnalysisThumbnailBase64(imgEl, 1600);
        setProgress(45);
        const result = await callDocumentTranslateApi(base64, mimeType);
        setDetectedSource(result.detectedSourceLang);
        setTranslatedPages([
          {
            pageNumber: 1,
            text: result.translatedText || t.translate.noTextFound,
          },
        ]);
        setProgress(100);
      } else if (docType === 'pdf' && pdfDoc) {
        const pagesToTranslate = parsedRange.pages;
        const collected: TranslatedPageResult[] = [];

        for (let i = 0; i < pagesToTranslate.length; i++) {
          const pageNum = pagesToTranslate[i];
          setProgressLabel(
            `${t.translate.translatingPage} ${pageNum} (${i + 1}/${pagesToTranslate.length})`
          );
          setProgress(Math.max(5, Math.round((i / pagesToTranslate.length) * 95)));

          const { base64, mimeType } = await renderPdfPageForAi(pdfDoc, pageNum);
          const result = await callDocumentTranslateApi(base64, mimeType);

          if (i === 0) {
            setDetectedSource(result.detectedSourceLang);
            setSelectedPage(pageNum);
          }

          collected.push({
            pageNumber: pageNum,
            text: result.translatedText || t.translate.noTextFound,
          });
          setTranslatedPages([...collected]);
          setProgress(Math.round(((i + 1) / pagesToTranslate.length) * 100));
        }
      }
    } catch (err) {
      if (err instanceof MissingApiKeyError) {
        setMissingKeyError(true);
        setErrorMsg(t.common.missingApiKeyError);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Document translation failed');
      }
    } finally {
      setTimeout(() => {
        setIsTranslating(false);
        setProgress(0);
        setProgressLabel('');
      }, 350);
    }
  };

  const handleCopy = async () => {
    if (!combinedTranslatedText) return;
    try {
      await navigator.clipboard.writeText(combinedTranslatedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadTxt = () => {
    if (!combinedTranslatedText) return;
    const base = fileName.replace(/\.[^.]+$/, '') || 'document';
    const blob = new Blob([combinedTranslatedText], {
      type: 'text/plain;charset=utf-8',
    });
    triggerDownload(blob, `${base}_${targetLang}.txt`);
  };

  const handleDownloadPdf = async () => {
    if (translatedPages.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const bytes = await translatedPagesToPdfBytes(
        translatedPages,
        targetLang,
        t.common.page
      );
      const base = fileName.replace(/\.[^.]+$/, '') || 'document';
      const blob = new Blob([bytes.buffer as ArrayBuffer], {
        type: 'application/pdf',
      });
      triggerDownload(blob, `${base}_${targetLang}.pdf`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF export failed');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const sourceOptions: { value: TranslateSourceLang; label: string }[] = [
    { value: 'auto', label: t.translate.sourceAuto },
    { value: 'ar', label: t.translate.arabic },
    { value: 'en', label: t.translate.english },
  ];

  const targetOptions: { value: TranslateTargetLang; label: string }[] = [
    { value: 'en', label: t.translate.english },
    { value: 'ar', label: t.translate.arabic },
  ];

  const toneOptions: { value: TranslateTone; label: string }[] = [
    { value: 'natural', label: t.translate.toneNatural },
    { value: 'formal', label: t.translate.toneFormal },
    { value: 'concise', label: t.translate.toneConcise },
  ];

  const isBusy = isLoadingFile || isTranslating;

  return (
    <div className="flex-1 flex flex-col gap-3">
      <section className="flex-1 flex flex-col bg-white dark:bg-[#25252B] rounded-2xl border border-black/[0.08] dark:border-white/[0.06] p-4 sm:p-5 space-y-4">
        {/* Header & Tone */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <PageUndoButton
              canUndo={undoStack.length > 0}
              onUndo={handleUndo}
              label={t.common.undo}
            />
            <div>
              <h1 className="text-xl font-bold text-[#141418] dark:text-white">
                {t.translate.title}
              </h1>
              <p className="text-sm text-[#5A5A68] dark:text-[#A6A6B4] mt-0.5">
                {t.translate.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium text-[#525260] dark:text-[#B0B0BE]">
              {t.translate.toneLabel}:
            </span>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#ECEEF4] dark:bg-[#1C1C22]">
              {toneOptions.map((opt) => {
                const active = tone === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      if (tone !== opt.value) {
                        pushHistory();
                        setTone(opt.value);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#FACC15] text-[#141418]'
                        : 'text-[#444452] dark:text-[#B8B8C4] hover:text-[#141418] dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Upload DropZone */}
        <DropZone
          accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,image/bmp,image/gif,.jpg,.jpeg,.png,.webp,.bmp,.gif"
          compact={docType !== 'none'}
          title={docType !== 'none' ? t.translate.changeFile : t.translate.dropTitle}
          subtitle={t.translate.dropSubtitle}
          onFilesSelected={handleFiles}
        />

        {/* Language Direction Bar */}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-center bg-[#F5F6FA] dark:bg-[#1E1E24] rounded-2xl p-3 border border-black/[0.06] dark:border-white/[0.05]">
          <div className="flex items-center gap-1.5 flex-wrap">
            {sourceOptions.map((opt) => {
              const active = sourceLang === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSourceLangChange(opt.value)}
                  className={`flex-1 min-w-[90px] py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#60CDFF] text-[#141418]'
                      : 'bg-white dark:bg-[#2A2A32] text-[#353542] dark:text-[#D4D4DE] hover:bg-[#ECEEF4] dark:hover:bg-[#353540]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleSwap}
            aria-label={t.translate.swapLanguages}
            title={t.translate.swapLanguages}
            className="w-10 h-10 mx-auto rounded-xl bg-[#FACC15]/18 hover:bg-[#FACC15]/32 border border-[#F59E0B]/35 dark:border-[#FACC15]/30 text-[#B45309] dark:text-[#FACC15] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5">
            {targetOptions.map((opt) => {
              const active = targetLang === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleTargetLangChange(opt.value)}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#60CDFF] text-[#141418]'
                      : 'bg-white dark:bg-[#2A2A32] text-[#353542] dark:text-[#D4D4DE] hover:bg-[#ECEEF4] dark:hover:bg-[#353540]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* PDF Page Range & Translate Action Row */}
        {docType !== 'none' && (
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 bg-[#F5F6FA] dark:bg-[#1E1E24] rounded-2xl p-4 border border-black/[0.06] dark:border-white/[0.05]">
            <div className="flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#141418] dark:text-white truncate">
                  {fileName}
                </span>
                {docType === 'pdf' && parsedRange.valid && (
                  <span className="text-xs text-[#0284C7] dark:text-[#60CDFF] font-medium tabular-nums shrink-0">
                    {parsedRange.pages.length} / {numPages} {t.translate.selectedPages}
                  </span>
                )}
              </div>

              {docType === 'pdf' ? (
                <div className="space-y-1">
                  <input
                    type="text"
                    dir="ltr"
                    value={pageRangeInput}
                    onChange={(e) => {
                      pushHistory(true);
                      setPageRangeInput(e.target.value);
                    }}
                    placeholder={t.translate.pageRangePlaceholder}
                    disabled={isBusy}
                    className="w-full rounded-xl bg-white dark:bg-[#2E2E36] border border-black/[0.10] dark:border-white/[0.07] focus:border-[#60CDFF] focus:outline-none px-3.5 py-2 text-sm text-[#141418] dark:text-white placeholder:text-[#848494] tabular-nums"
                  />
                  {!parsedRange.valid ? (
                    <p className="text-xs text-red-600 dark:text-red-400">
                      {t.translate.pageRangeError} {numPages}
                    </p>
                  ) : (
                    <p className="text-xs text-[#646474] dark:text-[#8E8E9E]">
                      {t.translate.pageRangeHint}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#646474] dark:text-[#8E8E9E]">
                  {t.translate.readyToTranslate}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={
                isBusy ||
                (docType === 'pdf' && (!parsedRange.valid || parsedRange.pages.length === 0))
              }
              onClick={handleTranslateDocument}
              className="sm:min-w-[210px] py-3 px-5 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#141418] font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              <Languages className="w-4 h-4" />
              <span>
                {isTranslating ? t.translate.translating : t.translate.translateButton}
              </span>
            </button>
          </div>
        )}

        {isBusy && <ProgressBar progress={progress} label={progressLabel} />}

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

        {/* Empty State or Side-by-Side Document Workspace */}
        {docType === 'none' && !isLoadingFile ? (
          <div className="flex-1 flex flex-col items-center justify-center rounded-2xl bg-[#F5F6FA] dark:bg-[#1E1E24] border border-black/[0.06] dark:border-white/[0.04] py-12 px-6 text-center min-h-[260px]">
            <div className="w-12 h-12 rounded-2xl bg-[#E4E7F0] dark:bg-[#2E2E36] text-[#5A5A68] dark:text-[#9A9AA8] flex items-center justify-center mx-auto mb-3">
              <FileText className="w-6 h-6" />
            </div>
            <h2 className="text-base font-semibold text-[#141418] dark:text-white">
              {t.translate.emptyTitle}
            </h2>
            <p className="text-sm text-[#5A5A68] dark:text-[#9A9AA8] mt-1 max-w-md mx-auto">
              {t.translate.emptyDesc}
            </p>
          </div>
        ) : docType !== 'none' ? (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            {/* Original Document Preview */}
            <div className="rounded-2xl bg-[#F7F8FB] dark:bg-[#1C1C22] border border-black/[0.08] dark:border-white/[0.07] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-black/[0.06] dark:border-white/[0.06] bg-[#EFF1F6] dark:bg-[#212128]">
                <span className="text-xs font-semibold text-[#353542] dark:text-[#D6D6E0]">
                  {t.translate.originalDocument}
                  {detectedSource
                    ? ` · ${t.translate.detectedLabel}: ${
                        detectedSource === 'ar' ? t.translate.arabic : t.translate.english
                      }`
                    : ''}
                </span>
                {docType === 'pdf' && (
                  <span className="text-xs text-[#5A5A68] dark:text-[#9E9EAC] tabular-nums">
                    {t.common.page} {selectedPage} / {numPages}
                  </span>
                )}
              </div>

              <div className="p-3 sm:p-4 flex-1 flex flex-col gap-2.5 bg-[#EAECEF] dark:bg-[#16161B] min-h-[460px] min-w-0">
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

                {docType === 'image' && imageUrl && (
                  <div
                    ref={stageZoom.viewportFrameRef}
                    className="relative w-full h-[clamp(380px,calc(100vh-310px),600px)] rounded-xl bg-[#E1E4EB] dark:bg-[#121216] border border-black/[0.05] dark:border-white/[0.05] overflow-hidden shrink-0"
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
                          className="rounded-lg overflow-hidden shadow-lg bg-white"
                        >
                          <img
                            src={imageUrl}
                            alt={fileName}
                            draggable={false}
                            onLoad={(e) => {
                              const nw = e.currentTarget.naturalWidth;
                              const nh = e.currentTarget.naturalHeight;
                              if (nw > 0 && nh > 0) {
                                setPreviewDims((prev) =>
                                  prev.width !== nw || prev.height !== nh
                                    ? { width: nw, height: nh }
                                    : prev
                                );
                              }
                            }}
                            className="w-full h-full object-fill block pointer-events-none"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {docType === 'pdf' && (
                  <div className="grid grid-cols-1 sm:grid-cols-[108px_1fr] gap-3 flex-1 min-h-0">
                    {/* PDF Thumbnails */}
                    <div className="flex sm:flex-col gap-2.5 overflow-x-auto sm:overflow-y-auto sm:max-h-[calc(100vh-340px)] pb-1 sm:pb-0">
                      {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => {
                        const isSelected = selectedPage === pageNum;
                        const hasTranslated = translatedPages.some(
                          (p) => p.pageNumber === pageNum
                        );
                        const thumbUrl = thumbnails[pageNum];
                        return (
                          <button
                            key={pageNum}
                            type="button"
                            onClick={() => {
                              if (selectedPage !== pageNum) {
                                pushHistory();
                                setSelectedPage(pageNum);
                              }
                            }}
                            className={`shrink-0 w-20 sm:w-full rounded-xl overflow-hidden border-2 transition-all cursor-pointer bg-white flex flex-col ${
                              isSelected
                                ? 'border-[#60CDFF]'
                                : 'border-black/[0.08] dark:border-transparent opacity-80 hover:opacity-100'
                            }`}
                          >
                            <div className="aspect-[3/4] w-full bg-white flex items-center justify-center overflow-hidden">
                              {thumbUrl ? (
                                <img
                                  src={thumbUrl}
                                  alt={`${t.common.page} ${pageNum}`}
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <div className="w-full h-full bg-[#E4E4EA] animate-pulse" />
                              )}
                            </div>
                            <div
                              className={`w-full py-0.5 text-center text-[11px] font-semibold tabular-nums ${
                                isSelected
                                  ? 'bg-[#60CDFF] text-[#141418]'
                                  : hasTranslated
                                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-[#E9ECF4] dark:bg-[#1E1E24] text-[#2C2C38] dark:text-[#C8C8D4]'
                              }`}
                            >
                              {pageNum}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Selected PDF Page Preview */}
                    <div
                      ref={stageZoom.viewportFrameRef}
                      className="relative w-full h-[clamp(380px,calc(100vh-310px),600px)] rounded-xl bg-[#E1E4EB] dark:bg-[#121216] border border-black/[0.05] dark:border-white/[0.05] overflow-hidden shrink-0"
                    >
                      {largePreviewUrl ? (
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
                              className="rounded-lg overflow-hidden shadow-xl bg-white"
                            >
                              <img
                                src={largePreviewUrl}
                                alt={`${t.common.page} ${selectedPage}`}
                                draggable={false}
                                onLoad={(e) => {
                                  const nw = e.currentTarget.naturalWidth;
                                  const nh = e.currentTarget.naturalHeight;
                                  if (nw > 0 && nh > 0) {
                                    setPreviewDims((prev) =>
                                      prev.width !== nw || prev.height !== nh
                                        ? { width: nw, height: nh }
                                        : prev
                                    );
                                  }
                                }}
                                className="w-full h-full object-fill block pointer-events-none"
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <div className="w-56 h-72 rounded-xl bg-[#D8DCE6] dark:bg-[#2A2A32] animate-pulse" />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Translated Document Output */}
            <div className="rounded-2xl bg-[#F7F8FB] dark:bg-[#1C1C22] border border-black/[0.08] dark:border-white/[0.07] flex flex-col overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-black/[0.06] dark:border-white/[0.06] bg-[#EFF1F6] dark:bg-[#212128]">
                <span className="text-xs font-semibold text-[#0284C7] dark:text-[#60CDFF]">
                  {t.translate.translatedDocument} (
                  {targetLang === 'ar' ? t.translate.arabic : t.translate.english})
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    disabled={!combinedTranslatedText}
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-[#444452] dark:text-[#C8C8D4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-35 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>{t.translate.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{t.translate.copyTranslation}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={!combinedTranslatedText}
                    onClick={handleDownloadTxt}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-[#444452] dark:text-[#C8C8D4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-35 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t.translate.downloadTxt}</span>
                  </button>
                  <button
                    type="button"
                    disabled={translatedPages.length === 0 || isExportingPdf}
                    onClick={handleDownloadPdf}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#60CDFF] text-[#141418] hover:bg-[#77D5FF] disabled:opacity-35 cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>{t.translate.downloadPdf}</span>
                  </button>
                </div>
              </div>

              {/* Translated Pages Tabs when multi-page */}
              {translatedPages.length > 1 && (
                <div className="flex items-center gap-1.5 px-4 py-2 border-b border-black/[0.06] dark:border-white/[0.06] overflow-x-auto bg-[#F1F3F8] dark:bg-[#1A1A20]">
                  {translatedPages.map((p) => {
                    const active = selectedPage === p.pageNumber;
                    return (
                      <button
                        key={p.pageNumber}
                        type="button"
                        onClick={() => setSelectedPage(p.pageNumber)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold tabular-nums whitespace-nowrap cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#60CDFF] text-[#141418]'
                            : 'bg-white dark:bg-[#2A2A32] text-[#444452] dark:text-[#C8C8D4]'
                        }`}
                      >
                        {t.common.page} {p.pageNumber}
                      </button>
                    );
                  })}
                </div>
              )}

              <div
                dir={targetLang === 'ar' ? 'rtl' : 'ltr'}
                className={`flex-1 p-5 text-sm sm:text-base leading-relaxed whitespace-pre-wrap break-words overflow-y-auto max-h-[calc(100vh-320px)] min-h-[440px] ${
                  targetLang === 'ar' ? 'font-cairo' : 'font-inter'
                } ${
                  activeTranslatedPage
                    ? 'text-[#141418] dark:text-white'
                    : 'text-[#8A8A9A]'
                }`}
              >
                {activeTranslatedPage
                  ? activeTranslatedPage.text
                  : t.translate.readyToTranslate}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      <PageClearBar
        t={t}
        hasFile={docType !== 'none'}
        fileSummary={
          docType === 'pdf'
            ? `${fileName} · ${numPages} ${t.common.pages}`
            : docType === 'image'
            ? fileName
            : undefined
        }
        disabled={isBusy || isExportingPdf}
        onClear={clearTranslateFile}
      />
    </div>
  );
};
