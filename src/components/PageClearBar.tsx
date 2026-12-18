import React from 'react';
import { X } from 'lucide-react';
import { TranslationDict } from '../i18n/translations';

interface PageClearBarProps {
  t: TranslationDict;
  hasFile: boolean;
  fileSummary?: string;
  disabled?: boolean;
  onClear: () => void;
}

export const PageClearBar: React.FC<PageClearBarProps> = ({
  t,
  hasFile,
  fileSummary,
  disabled = false,
  onClear,
}) => {
  return (
    <div className="bg-white dark:bg-[#25252B] rounded-2xl border border-black/[0.08] dark:border-white/[0.06] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
      <div className="text-xs text-[#5A5A68] dark:text-[#9E9EAC] truncate max-w-xl">
        {hasFile && fileSummary ? fileSummary : t.common.noFileOnPage}
      </div>

      <button
        type="button"
        disabled={!hasFile || disabled}
        onClick={onClear}
        aria-label={t.common.clearPageFile}
        title={t.common.clearPageFile}
        className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF] disabled:opacity-35 disabled:cursor-not-allowed ${
          hasFile && !disabled
            ? 'bg-red-500/12 hover:bg-red-500/22 border border-red-500/30 text-red-700 dark:text-red-300'
            : 'bg-[#ECEEF4] dark:bg-[#2E2E36] border border-black/[0.06] dark:border-white/[0.06] text-[#646474] dark:text-[#8E8E9E]'
        }`}
      >
        <span className="w-5 h-5 rounded-full bg-red-500/18 text-red-600 dark:text-red-300 flex items-center justify-center shrink-0">
          <X className="w-3.5 h-3.5 stroke-[2.5]" />
        </span>
        <span>{t.common.clearPageFile}</span>
      </button>
    </div>
  );
};
