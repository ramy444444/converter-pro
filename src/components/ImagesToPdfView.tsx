import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  FileDown,
  GripVertical,
  ImagePlus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ImageFileItem,
  Language,
  MarginOption,
  OrientationOption,
  PageSizeOption,
} from '../types';
import { TranslationDict } from '../i18n/translations';
import {
  formatFileSize,
  isSupportedImageFile,
  loadImageElement,
  triggerDownload,
} from '../utils/imageProcessing';
import { imagesToPdfBytes } from '../utils/pdfUtils';
import { DropZone } from './DropZone';
import { PageClearBar } from './PageClearBar';
import { PageUndoButton } from './PageUndoButton';
import { ProgressBar } from './ProgressBar';

interface ImagesToPdfViewProps {
  t: TranslationDict;
  lang: Language;
  incomingFile?: { file: File; nonce: number } | null;
  onHasFilesChange?: (has: boolean) => void;
  onRegisterUndo?: (fn: (() => boolean) | null) => void;
}

interface ImagesToPdfSnapshot {
  images: ImageFileItem[];
  pageSize: PageSizeOption;
  orientation: OrientationOption;
  margin: MarginOption;
}

export const ImagesToPdfView: React.FC<ImagesToPdfViewProps> = ({
  t,
  lang,
  incomingFile,
  onHasFilesChange,
  onRegisterUndo,
}) => {
  const [images, setImages] = useState<ImageFileItem[]>([]);
  const [pageSize, setPageSize] = useState<PageSizeOption>('A4');
  const [orientation, setOrientation] = useState<OrientationOption>('auto');
  const [margin, setMargin] = useState<MarginOption>('small');
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [isConverting, setIsConverting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [undoStack, setUndoStack] = useState<ImagesToPdfSnapshot[]>([]);

  const allAllocatedUrlsRef = useRef<Set<string>>(new Set());
  const lastIncomingNonceRef = useRef<number>(-1);

  useEffect(() => {
    return () => {
      allAllocatedUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      allAllocatedUrlsRef.current.clear();
    };
  }, []);

  useEffect(() => {
    onHasFilesChange?.(images.length > 0);
  }, [images.length, onHasFilesChange]);

  const pushHistory = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-29),
      {
        images: [...images],
        pageSize,
        orientation,
        margin,
      },
    ]);
  }, [images, pageSize, orientation, margin]);

  const handleUndo = useCallback((): boolean => {
    if (undoStack.length === 0) return false;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setImages(prevSnapshot.images);
    setPageSize(prevSnapshot.pageSize);
    setOrientation(prevSnapshot.orientation);
    setMargin(prevSnapshot.margin);
    setErrorMsg(null);
    return true;
  }, [undoStack]);

  const undoRef = useRef<() => boolean>(handleUndo);
  undoRef.current = handleUndo;

  useEffect(() => {
    onRegisterUndo?.(() => undoRef.current());
    return () => onRegisterUndo?.(null);
  }, [onRegisterUndo]);

  const handleFiles = useCallback(
    async (fileList: FileList | File[]) => {
      setErrorMsg(null);
      const files = Array.from(fileList);
      const validFiles = files.filter(isSupportedImageFile);

      if (validFiles.length === 0) {
        setErrorMsg(t.common.errorInvalidFile);
        return;
      }

      const loaded: ImageFileItem[] = [];
      for (const file of validFiles) {
        const url = URL.createObjectURL(file);
        try {
          const img = await loadImageElement(url);
          allAllocatedUrlsRef.current.add(url);
          loaded.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            file,
            name: file.name,
            url,
            width: img.naturalWidth,
            height: img.naturalHeight,
            sizeBytes: file.size,
          });
        } catch {
          URL.revokeObjectURL(url);
        }
      }

      if (loaded.length > 0) {
        pushHistory();
        setImages((prev) => [...prev, ...loaded]);
      }
    },
    [t.common.errorInvalidFile, pushHistory]
  );

  useEffect(() => {
    if (!incomingFile || incomingFile.nonce === lastIncomingNonceRef.current) return;
    lastIncomingNonceRef.current = incomingFile.nonce;
    void handleFiles([incomingFile.file]);
  }, [incomingFile, handleFiles]);

  const removeImage = (id: string) => {
    pushHistory();
    setImages((prev) => prev.filter((item) => item.id !== id));
  };

  const clearAll = () => {
    if (images.length === 0) return;
    pushHistory();
    setImages([]);
    setErrorMsg(null);
  };

  const moveImage = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= images.length || fromIndex === toIndex) return;
    pushHistory();
    setImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragOverItem = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDropItem = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    if (draggedIndex !== null && draggedIndex !== dropIndex) {
      moveImage(draggedIndex, dropIndex);
    }
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleConvert = async () => {
    if (images.length === 0 || isConverting) return;
    setIsConverting(true);
    setProgress(5);
    setErrorMsg(null);
    try {
      const bytes = await imagesToPdfBytes(
        images,
        { pageSize, orientation, margin },
        setProgress
      );
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const filename =
        images.length === 1
          ? `${images[0].name.replace(/\.[^.]+$/, '')}.pdf`
          : `converter-pro-${images.length}-pages.pdf`;
      triggerDownload(blob, filename);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF conversion failed');
    } finally {
      setTimeout(() => {
        setIsConverting(false);
        setProgress(0);
      }, 400);
    }
  };

  const pageSizeOptions: { value: PageSizeOption; label: string }[] = [
    { value: 'A4', label: 'A4' },
    { value: 'A3', label: 'A3' },
    { value: 'A5', label: 'A5' },
    { value: 'Letter', label: 'Letter' },
    { value: 'fit', label: t.imagesToPdf.pageSizeFit },
  ];

  const orientationOptions: { value: OrientationOption; label: string }[] = [
    { value: 'auto', label: t.imagesToPdf.orientationAuto },
    { value: 'portrait', label: t.imagesToPdf.orientationPortrait },
    { value: 'landscape', label: t.imagesToPdf.orientationLandscape },
  ];

  const marginOptions: { value: MarginOption; label: string }[] = [
    { value: 'none', label: t.imagesToPdf.marginNone },
    { value: 'small', label: t.imagesToPdf.marginSmall },
    { value: 'medium', label: t.imagesToPdf.marginMedium },
    { value: 'large', label: t.imagesToPdf.marginLarge },
  ];

  return (
    <div className="flex-1 flex flex-col gap-3">
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4 items-stretch">
        {/* Main Workspace Card */}
      <section className="flex flex-col h-full bg-white dark:bg-[#25252B] rounded-2xl border border-black/[0.08] dark:border-white/[0.06] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <PageUndoButton
              canUndo={undoStack.length > 0}
              onUndo={handleUndo}
              label={t.common.undo}
            />
            <div>
              <h1 className="text-xl font-bold text-[#141418] dark:text-white">{t.imagesToPdf.title}</h1>
              <p className="text-sm text-[#5A5A68] dark:text-[#A6A6B4] mt-0.5">{t.imagesToPdf.subtitle}</p>
            </div>
          </div>
          {images.length > 0 && (
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-[#525260] dark:text-[#B8B8C4] tabular-nums">
                {images.length} {t.imagesToPdf.imagesCount}
              </span>
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FACC15]/20 hover:bg-[#FACC15]/35 text-xs font-semibold text-[#92400E] dark:text-[#FDE047] transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.common.clearAll}</span>
              </button>
            </div>
          )}
        </div>

        <DropZone
          accept="image/jpeg,image/png,image/webp,image/bmp,image/gif,.jpg,.jpeg,.png,.webp,.bmp,.gif"
          multiple
          compact={images.length > 0}
          title={images.length > 0 ? t.imagesToPdf.addMore : t.imagesToPdf.dropTitle}
          subtitle={t.imagesToPdf.dropSubtitle}
          onFilesSelected={handleFiles}
        />

        {errorMsg && (
          <div className="rounded-xl bg-red-500/12 border border-red-500/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {images.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center rounded-2xl bg-[#F5F6FA] dark:bg-[#1E1E24] border border-black/[0.06] dark:border-white/[0.04] py-12 px-6 text-center min-h-[260px]">
            <div className="w-12 h-12 rounded-2xl bg-[#E4E7F0] dark:bg-[#2E2E36] text-[#5A5A68] dark:text-[#9A9AA8] flex items-center justify-center mx-auto mb-3">
              <ImagePlus className="w-6 h-6" />
            </div>
            <h2 className="text-base font-semibold text-[#141418] dark:text-white">{t.imagesToPdf.emptyTitle}</h2>
            <p className="text-sm text-[#5A5A68] dark:text-[#9A9AA8] mt-1 max-w-md mx-auto">
              {t.imagesToPdf.emptyDesc}
            </p>
          </div>
        ) : (
          <div className="flex-1 space-y-3">
            <p className="text-xs text-[#5A5A68] dark:text-[#9E9EAC]">{t.imagesToPdf.dragHint}</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3.5">
              {images.map((item, idx) => {
                const isDragOver = dragOverIndex === idx && draggedIndex !== idx;
                const isBeingDragged = draggedIndex === idx;
                return (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={() => handleDragStart(idx)}
                    onDragOver={(e) => handleDragOverItem(e, idx)}
                    onDrop={(e) => handleDropItem(e, idx)}
                    onDragEnd={() => {
                      setDraggedIndex(null);
                      setDragOverIndex(null);
                    }}
                    className={`group relative rounded-xl bg-[#F7F8FB] dark:bg-[#1C1C22] border transition-all overflow-hidden flex flex-col cursor-grab active:cursor-grabbing ${
                      isDragOver
                        ? 'border-[#60CDFF] ring-2 ring-[#60CDFF]/40 scale-[1.01]'
                        : isBeingDragged
                        ? 'border-[#60CDFF]/50 opacity-60'
                        : 'border-black/[0.08] dark:border-white/[0.07] hover:border-black/[0.20] dark:hover:border-white/[0.18]'
                    }`}
                  >
                    {/* Page number & controls overlay */}
                    <div className="flex items-center justify-between px-2.5 py-2 border-b border-black/[0.06] dark:border-white/[0.06] bg-[#EFF1F6] dark:bg-[#212128]">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#22222A] dark:text-[#D6D6E0] tabular-nums">
                        <GripVertical className="w-3.5 h-3.5 text-[#7F7F8E]" />
                        <span>{idx + 1}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveImage(idx, idx - 1)}
                          disabled={idx === 0}
                          aria-label={t.imagesToPdf.moveLeft}
                          className="p-1 rounded-md text-[#5A5A68] dark:text-[#9E9EAC] hover:text-[#141418] dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                        >
                          {lang === 'ar' ? (
                            <ArrowRight className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowLeft className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => moveImage(idx, idx + 1)}
                          disabled={idx === images.length - 1}
                          aria-label={t.imagesToPdf.moveRight}
                          className="p-1 rounded-md text-[#5A5A68] dark:text-[#9E9EAC] hover:text-[#141418] dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                        >
                          {lang === 'ar' ? (
                            <ArrowLeft className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeImage(item.id)}
                          aria-label={t.common.remove}
                          className="p-1 rounded-md text-[#5A5A68] dark:text-[#9E9EAC] hover:text-red-500 dark:hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Thumbnail */}
                    <div className="aspect-[4/4] bg-[#E8EAF1] dark:bg-[#16161A] p-2 flex items-center justify-center overflow-hidden">
                      <img
                        src={item.url}
                        alt={item.name}
                        draggable={false}
                        className="max-w-full max-h-full object-contain rounded"
                      />
                    </div>

                    {/* Metadata */}
                    <div className="px-2.5 py-2 space-y-0.5 bg-[#EFF1F6] dark:bg-[#202027]">
                      <p className="text-xs font-medium text-[#141418] dark:text-[#E4E4EC] truncate" title={item.name}>
                        {item.name}
                      </p>
                      <p className="text-[11px] text-[#646474] dark:text-[#8E8E9E] tabular-nums">
                        {item.width}×{item.height} ·{' '}
                        {formatFileSize(item.sizeBytes, t.common.kb, t.common.mb)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Options Sidebar */}
      <aside className="h-full flex flex-col bg-white dark:bg-[#25252B] rounded-2xl border border-black/[0.08] dark:border-white/[0.06] p-4 sm:p-5 space-y-5">
        <h2 className="text-lg font-bold text-[#141418] dark:text-white">{t.imagesToPdf.optionsTitle}</h2>

        {/* Page Size */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#525260] dark:text-[#B0B0BE]">
            {t.imagesToPdf.pageSize}
          </label>
          <div className="grid grid-cols-2 gap-2">
            {pageSizeOptions.map((opt) => {
              const active = pageSize === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    if (pageSize !== opt.value) {
                      pushHistory();
                      setPageSize(opt.value);
                    }
                  }}
                  className={`px-3 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    opt.value === 'fit' ? 'col-span-2' : ''
                  } ${
                    active
                      ? 'bg-[#60CDFF] text-[#141418] font-semibold'
                      : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#22222A] dark:text-[#D4D4DE] hover:bg-[#E0E4EE] dark:hover:bg-[#383842]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Orientation */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#525260] dark:text-[#B0B0BE]">
            {t.imagesToPdf.orientation}
          </label>
          <div className="grid grid-cols-3 gap-2">
            {orientationOptions.map((opt) => {
              const active = orientation === opt.value;
              const disabled = pageSize === 'fit';
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    if (orientation !== opt.value) {
                      pushHistory();
                      setOrientation(opt.value);
                    }
                  }}
                  className={`px-2.5 py-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                    active && !disabled
                      ? 'bg-[#60CDFF] text-[#141418] font-semibold'
                      : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#22222A] dark:text-[#D4D4DE] hover:bg-[#E0E4EE] dark:hover:bg-[#383842]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Margins */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#525260] dark:text-[#B0B0BE]">
            {t.imagesToPdf.margins}
          </label>
          <div className="grid grid-cols-2 gap-2">
            {marginOptions.map((opt) => {
              const active = margin === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    if (margin !== opt.value) {
                      pushHistory();
                      setMargin(opt.value);
                    }
                  }}
                  className={`px-3 py-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#FACC15] text-[#141418] font-semibold'
                      : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#22222A] dark:text-[#D4D4DE] hover:bg-[#E0E4EE] dark:hover:bg-[#383842]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {isConverting && (
          <ProgressBar progress={progress} label={t.imagesToPdf.converting} />
        )}

        <button
          type="button"
          onClick={handleConvert}
          disabled={images.length === 0 || isConverting}
          className="w-full py-3 px-4 rounded-xl bg-[#60CDFF] hover:bg-[#77D5FF] text-[#141418] font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <FileDown className="w-4 h-4" />
          <span>{isConverting ? t.imagesToPdf.converting : t.imagesToPdf.convertButton}</span>
        </button>
      </aside>
      </div>

      <PageClearBar
        t={t}
        hasFile={images.length > 0}
        fileSummary={
          images.length > 0
            ? `${images.length} ${t.imagesToPdf.imagesCount} · ${images[0].name}${
                images.length > 1 ? ` (+${images.length - 1})` : ''
              }`
            : undefined
        }
        disabled={isConverting}
        onClear={clearAll}
      />
    </div>
  );
};
