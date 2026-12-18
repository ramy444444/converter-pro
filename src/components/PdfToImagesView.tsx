import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileText, PackageCheck } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PdfDpiOption, PdfExportFormat } from '../types';
import { TranslationDict } from '../i18n/translations';
import { triggerDownload } from '../utils/imageProcessing';
import {
  exportPdfPagesToZip,
  loadPdfDocument,
  parsePageRange,
  renderPdfPageDataUrl,
} from '../utils/pdfUtils';
import { DropZone } from './DropZone';
import { PageClearBar } from './PageClearBar';
import { PageUndoButton } from './PageUndoButton';
import { ProgressBar } from './ProgressBar';
import { ZoomHudBar } from './ZoomHudBar';
import { useStageZoom } from '../hooks/useStageZoom';

interface PdfToImagesViewProps {
  t: TranslationDict;
  jpgQuality: number;
  incomingFile?: { file: File; nonce: number } | null;
  onHasFileChange?: (has: boolean) => void;
  onRegisterUndo?: (fn: (() => boolean) | null) => void;
}

interface PdfToImagesSnapshot {
  format: PdfExportFormat;
  dpi: PdfDpiOption;
  pageRangeInput: string;
  selectedPage: number;
  restoredDoc?: {
    pdfDoc: PDFDocumentProxy;
    fileName: string;
    numPages: number;
    thumbnails: Record<number, string>;
    largePreviewUrl: string;
  } | null;
}

export const PdfToImagesView: React.FC<PdfToImagesViewProps> = ({
  t,
  jpgQuality,
  incomingFile,
  onHasFileChange,
  onRegisterUndo,
}) => {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [numPages, setNumPages] = useState<number>(0);
  const [selectedPage, setSelectedPage] = useState<number>(1);
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});
  const [largePreviewUrl, setLargePreviewUrl] = useState<string>('');

  const [format, setFormat] = useState<PdfExportFormat>('png');
  const [dpi, setDpi] = useState<PdfDpiOption>(300);
  const [pageRangeInput, setPageRangeInput] = useState<string>('');

  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [undoStack, setUndoStack] = useState<PdfToImagesSnapshot[]>([]);
  const [previewDims, setPreviewDims] = useState<{ width: number; height: number }>({
    width: 600,
    height: 800,
  });
  const loadTokenRef = useRef(0);
  const lastIncomingNonceRef = useRef(-1);
  const lastRangeHistoryTimeRef = useRef(0);
  const trackedDocsRef = useRef<Set<PDFDocumentProxy>>(new Set());

  const stageZoom = useStageZoom({
    contentWidth: previewDims.width,
    contentHeight: previewDims.height,
    enabled: Boolean(pdfDoc && largePreviewUrl),
  });
  const resetStageZoom = stageZoom.resetZoom;

  useEffect(() => {
    return () => {
      trackedDocsRef.current.forEach((doc) => doc.cleanup());
      trackedDocsRef.current.clear();
    };
  }, []);

  useEffect(() => {
    onHasFileChange?.(Boolean(pdfDoc));
  }, [pdfDoc, onHasFileChange]);

  const parsedRange = useMemo(() => {
    if (numPages === 0) return { pages: [], valid: true };
    return parsePageRange(pageRangeInput, numPages);
  }, [pageRangeInput, numPages]);

  const pushHistory = useCallback(
    (includeDoc = false, debounce = false) => {
      const now = Date.now();
      if (debounce && now - lastRangeHistoryTimeRef.current < 450) {
        return;
      }
      lastRangeHistoryTimeRef.current = now;
      setUndoStack((prev) => [
        ...prev.slice(-29),
        {
          format,
          dpi,
          pageRangeInput,
          selectedPage,
          restoredDoc:
            includeDoc && pdfDoc
              ? {
                  pdfDoc,
                  fileName,
                  numPages,
                  thumbnails,
                  largePreviewUrl,
                }
              : null,
        },
      ]);
    },
    [format, dpi, pageRangeInput, selectedPage, pdfDoc, fileName, numPages, thumbnails, largePreviewUrl]
  );

  const handleUndo = useCallback((): boolean => {
    if (undoStack.length === 0) return false;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setFormat(prevSnapshot.format);
    setDpi(prevSnapshot.dpi);
    setPageRangeInput(prevSnapshot.pageRangeInput);
    setSelectedPage(prevSnapshot.selectedPage);
    if (prevSnapshot.restoredDoc) {
      setPdfDoc(prevSnapshot.restoredDoc.pdfDoc);
      setFileName(prevSnapshot.restoredDoc.fileName);
      setNumPages(prevSnapshot.restoredDoc.numPages);
      setThumbnails(prevSnapshot.restoredDoc.thumbnails);
      setLargePreviewUrl(prevSnapshot.restoredDoc.largePreviewUrl);
    }
    setErrorMsg(null);
    return true;
  }, [undoStack]);

  const undoRef = useRef<() => boolean>(handleUndo);
  undoRef.current = handleUndo;

  useEffect(() => {
    onRegisterUndo?.(() => undoRef.current());
    return () => onRegisterUndo?.(null);
  }, [onRegisterUndo]);

  const clearPdfFile = useCallback(() => {
    loadTokenRef.current += 1;
    if (pdfDoc) {
      pushHistory(true);
    }
    setPdfDoc(null);
    setFileName('');
    setNumPages(0);
    setSelectedPage(1);
    setThumbnails({});
    setLargePreviewUrl('');
    setPageRangeInput('');
    setErrorMsg(null);
    resetStageZoom();
  }, [pdfDoc, pushHistory, resetStageZoom]);

  const handleFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const file = fileList[0];
      if (!file) return;
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      if (!isPdf) {
        setErrorMsg(t.common.errorInvalidFile);
        return;
      }

      const token = ++loadTokenRef.current;
      setErrorMsg(null);
      setIsLoadingPdf(true);
      setLoadProgress(10);
      setThumbnails({});
      setLargePreviewUrl('');
      setPageRangeInput('');

      try {
        const doc = await loadPdfDocument(file);
        if (loadTokenRef.current !== token) {
          doc.cleanup();
          return;
        }
        trackedDocsRef.current.add(doc);

        setPdfDoc(doc);
        setFileName(file.name);
        setNumPages(doc.numPages);
        setSelectedPage(1);

        // Render large preview for page 1 immediately
        const firstPreview = await renderPdfPageDataUrl(doc, 1, 1500);
        if (loadTokenRef.current !== token) return;
        setLargePreviewUrl(firstPreview);
        resetStageZoom();
        setLoadProgress(25);

        // Progressively render page thumbnails
        const thumbs: Record<number, string> = {};
        for (let p = 1; p <= doc.numPages; p++) {
          if (loadTokenRef.current !== token) return;
          const thumbUrl = await renderPdfPageDataUrl(doc, p, 180);
          thumbs[p] = thumbUrl;
          setThumbnails({ ...thumbs });
          setLoadProgress(25 + Math.round((p / doc.numPages) * 75));
        }
      } catch (err) {
        if (loadTokenRef.current === token) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to load PDF');
        }
      } finally {
        if (loadTokenRef.current === token) {
          setIsLoadingPdf(false);
          setLoadProgress(0);
        }
      }
    },
    [t.common.errorInvalidFile, resetStageZoom]
  );

  useEffect(() => {
    if (!incomingFile || incomingFile.nonce === lastIncomingNonceRef.current) return;
    lastIncomingNonceRef.current = incomingFile.nonce;
    void handleFiles([incomingFile.file]);
  }, [incomingFile, handleFiles]);

  useEffect(() => {
    if (!pdfDoc || selectedPage < 1 || selectedPage > numPages) return;
    let cancelled = false;
    renderPdfPageDataUrl(pdfDoc, selectedPage, 1500)
      .then((url) => {
        if (!cancelled) setLargePreviewUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, selectedPage, numPages]);

  const handleExport = async () => {
    if (!pdfDoc || !parsedRange.valid || parsedRange.pages.length === 0 || isExporting) {
      return;
    }
    setIsExporting(true);
    setExportProgress(2);
    setErrorMsg(null);

    try {
      const baseName = fileName.replace(/\.pdf$/i, '') || 'pdf-pages';
      const zipBlob = await exportPdfPagesToZip(
        pdfDoc,
        parsedRange.pages,
        format,
        dpi,
        jpgQuality,
        baseName,
        setExportProgress
      );
      triggerDownload(zipBlob, `${baseName}_${dpi}dpi_${format}.zip`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to export images');
    } finally {
      setTimeout(() => {
        setIsExporting(false);
        setExportProgress(0);
      }, 400);
    }
  };

  const dpiOptions: PdfDpiOption[] = [150, 300, 600];

  return (
    <div className="flex-1 flex flex-col gap-3">
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4 items-stretch">
        {/* Main Preview & Thumbnails Card */}
      <section className="flex flex-col h-full bg-white dark:bg-[#25252B] rounded-2xl border border-black/[0.08] dark:border-white/[0.06] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <PageUndoButton
              canUndo={undoStack.length > 0}
              onUndo={handleUndo}
              label={t.common.undo}
            />
            <h1 className="text-base sm:text-lg font-bold text-[#141418] dark:text-white truncate max-w-full">
              {pdfDoc ? fileName : t.pdfToImages.title}
            </h1>
          </div>
          {pdfDoc && (
            <span className="text-sm text-[#5A5A68] dark:text-[#A8A8B6] tabular-nums shrink-0">
              {numPages} {t.common.pages}
            </span>
          )}
        </div>

        <DropZone
          accept="application/pdf,.pdf"
          compact={Boolean(pdfDoc)}
          title={t.pdfToImages.dropTitle}
          subtitle={t.pdfToImages.dropSubtitle}
          onFilesSelected={handleFiles}
        />

        {isLoadingPdf && (
          <ProgressBar progress={loadProgress} label={t.pdfToImages.loadingPdf} />
        )}

        {errorMsg && (
          <div className="rounded-xl bg-red-500/12 border border-red-500/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {!pdfDoc && !isLoadingPdf ? (
          <div className="flex-1 flex flex-col items-center justify-center rounded-2xl bg-[#F5F6FA] dark:bg-[#1E1E24] border border-black/[0.06] dark:border-white/[0.04] py-12 px-6 text-center min-h-[260px]">
            <div className="w-12 h-12 rounded-2xl bg-[#E4E7F0] dark:bg-[#2E2E36] text-[#5A5A68] dark:text-[#9A9AA8] flex items-center justify-center mx-auto mb-3">
              <FileText className="w-6 h-6" />
            </div>
            <h2 className="text-base font-semibold text-[#141418] dark:text-white">{t.pdfToImages.emptyTitle}</h2>
            <p className="text-sm text-[#5A5A68] dark:text-[#9A9AA8] mt-1 max-w-md mx-auto">
              {t.pdfToImages.emptyDesc}
            </p>
          </div>
        ) : pdfDoc ? (
          <div className="flex-1 grid grid-cols-1 md:grid-cols-[148px_1fr] gap-4 items-stretch">
            {/* Thumbnails Column */}
            <div className="flex md:flex-col gap-3 overflow-x-auto md:overflow-y-auto md:max-h-[calc(100vh-230px)] pb-2 md:pb-0 md:pe-1">
              {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => {
                const isSelected = selectedPage === pageNum;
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
                    className={`group shrink-0 w-24 md:w-full rounded-xl overflow-hidden border-2 transition-all cursor-pointer bg-[#EAEAEF] flex flex-col ${
                      isSelected
                        ? 'border-[#60CDFF] shadow-[0_0_0_2px_rgba(96,205,255,0.25)]'
                        : 'border-black/[0.08] dark:border-transparent hover:border-black/25 dark:hover:border-white/30 opacity-85 hover:opacity-100'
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
                      className={`w-full py-1 text-center text-[11px] font-semibold tabular-nums ${
                        isSelected
                          ? 'bg-[#60CDFF] text-[#141418]'
                          : 'bg-[#E9ECF4] dark:bg-[#1E1E24] text-[#2C2C38] dark:text-[#C8C8D4]'
                      }`}
                    >
                      {pageNum}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Large Page Preview */}
            <div className="flex-1 flex flex-col gap-2.5 min-w-0 min-h-0">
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
                className="relative w-full h-[clamp(400px,calc(100vh-270px),620px)] rounded-2xl bg-[#EAECEF] dark:bg-[#18181D] border border-black/[0.06] dark:border-white/[0.06] overflow-hidden shrink-0"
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
                        className="rounded-xl overflow-hidden shadow-2xl bg-white"
                      >
                        <img
                          src={largePreviewUrl}
                          alt={`${t.pdfToImages.previewLabel} ${selectedPage}`}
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
                    <div className="w-64 h-80 rounded-xl bg-[#D8DCE6] dark:bg-[#2A2A32] animate-pulse" />
                  </div>
                )}

                {largePreviewUrl && (
                  <span className="absolute bottom-3 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-lg bg-black/65 text-[11px] font-medium text-white backdrop-blur-sm pointer-events-none tabular-nums">
                    {t.common.page} {selectedPage} / {numPages}
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* Export Options Card */}
      <aside className="h-full flex flex-col bg-white dark:bg-[#25252B] rounded-2xl border border-black/[0.08] dark:border-white/[0.06] p-4 sm:p-5 space-y-5">
        <h2 className="text-lg font-bold text-[#141418] dark:text-white">{t.pdfToImages.exportOptions}</h2>

        {/* Format */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#525260] dark:text-[#B0B0BE]">
            {t.pdfToImages.format}
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            {(['png', 'jpg'] as PdfExportFormat[]).map((fmt) => {
              const active = format === fmt;
              return (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => {
                    if (format !== fmt) {
                      pushHistory();
                      setFormat(fmt);
                    }
                  }}
                  className={`py-2.5 px-4 rounded-xl text-sm font-semibold uppercase transition-colors cursor-pointer ${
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

        {/* DPI */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#525260] dark:text-[#B0B0BE]">
            {t.pdfToImages.dpi}
          </label>
          <div className="grid grid-cols-3 gap-2.5">
            {dpiOptions.map((val) => {
              const active = dpi === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    if (dpi !== val) {
                      pushHistory();
                      setDpi(val);
                    }
                  }}
                  className={`py-2.5 px-3 rounded-xl text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FACC15] text-[#141418]'
                      : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#22222A] dark:text-[#D4D4DE] hover:bg-[#E0E4EE] dark:hover:bg-[#383842]'
                  }`}
                >
                  {val}
                </button>
              );
            })}
          </div>
        </div>

        {/* Page Range */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="pdf-page-range"
              className="block text-xs font-medium text-[#525260] dark:text-[#B0B0BE]"
            >
              {t.pdfToImages.pageRange}
            </label>
            {pdfDoc && parsedRange.valid && (
              <span className="text-[11px] text-[#0284C7] dark:text-[#60CDFF] tabular-nums font-medium">
                {parsedRange.pages.length} {t.pdfToImages.selectedPagesCount}
              </span>
            )}
          </div>
          <input
            id="pdf-page-range"
            type="text"
            dir="ltr"
            value={pageRangeInput}
            onChange={(e) => {
              pushHistory(false, true);
              setPageRangeInput(e.target.value);
            }}
            placeholder={
              pdfDoc
                ? `${t.pdfToImages.pageRangeAll} (1–${numPages})`
                : t.pdfToImages.pageRangePlaceholder
            }
            disabled={!pdfDoc}
            className="w-full rounded-xl bg-[#F3F4F8] dark:bg-[#2E2E36] border border-black/[0.10] dark:border-white/[0.07] focus:border-[#60CDFF] focus:outline-none px-3.5 py-2.5 text-sm text-[#141418] dark:text-white placeholder:text-[#848494] tabular-nums disabled:opacity-50"
          />
          {pdfDoc && !parsedRange.valid ? (
            <p className="text-xs text-red-600 dark:text-red-400">
              {t.pdfToImages.pageRangeError} {numPages}
            </p>
          ) : (
            <p className="text-xs text-[#646474] dark:text-[#8E8E9E]">{t.pdfToImages.pageRangeHint}</p>
          )}
        </div>

        {isExporting && (
          <ProgressBar progress={exportProgress} label={t.pdfToImages.exporting} />
        )}

        <button
          type="button"
          onClick={handleExport}
          disabled={!pdfDoc || !parsedRange.valid || parsedRange.pages.length === 0 || isExporting}
          className="w-full py-3 px-4 rounded-xl bg-[#60CDFF] hover:bg-[#77D5FF] text-[#141418] font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <PackageCheck className="w-4 h-4" />
          <span>{isExporting ? t.pdfToImages.exporting : t.pdfToImages.exportButton}</span>
        </button>
      </aside>
      </div>

      <PageClearBar
        t={t}
        hasFile={Boolean(pdfDoc)}
        fileSummary={pdfDoc ? `${fileName} · ${numPages} ${t.common.pages}` : undefined}
        disabled={isExporting || isLoadingPdf}
        onClear={clearPdfFile}
      />
    </div>
  );
};
