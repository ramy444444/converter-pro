import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';

interface DropZoneProps {
  accept: string;
  multiple?: boolean;
  title: string;
  subtitle?: string;
  compact?: boolean;
  onFilesSelected: (files: FileList) => void;
}

export const DropZone: React.FC<DropZoneProps> = ({
  accept,
  multiple = false,
  title,
  subtitle,
  compact = false,
  onFilesSelected,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFilesSelected(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`group rounded-2xl border-2 border-dashed transition-all cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF] ${
        isDragging
          ? 'border-[#0284C7] dark:border-[#60CDFF] bg-[#60CDFF]/15'
          : 'border-[#0284C7]/45 dark:border-[#60CDFF]/45 bg-[#60CDFF]/[0.07] dark:bg-[#60CDFF]/[0.05] hover:border-[#0284C7]/80 dark:hover:border-[#60CDFF]/80 hover:bg-[#60CDFF]/[0.11] dark:hover:bg-[#60CDFF]/[0.08]'
      } ${compact ? 'px-5 py-4' : 'px-6 py-12'}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={handleChange}
        className="hidden"
      />
      <div
        className={`flex items-center justify-center ${
          compact ? 'flex-row gap-3.5' : 'flex-col gap-3 text-center'
        }`}
      >
        <div
          className={`rounded-xl bg-[#60CDFF]/20 dark:bg-[#60CDFF]/15 text-[#0369A1] dark:text-[#60CDFF] flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${
            compact ? 'w-10 h-10' : 'w-14 h-14'
          }`}
        >
          <Upload className={compact ? 'w-5 h-5' : 'w-7 h-7'} />
        </div>
        <div className={compact ? 'text-start' : 'text-center'}>
          <p
            className={`font-semibold text-[#0369A1] dark:text-[#60CDFF] ${
              compact ? 'text-sm sm:text-base' : 'text-base sm:text-lg'
            }`}
          >
            {title}
          </p>
          {subtitle && (
            <p className="text-xs sm:text-sm text-[#5A5A68] dark:text-[#A6A6B4] mt-0.5">
              {subtitle}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
