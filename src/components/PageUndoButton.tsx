import React from 'react';
import { Undo2 } from 'lucide-react';

interface PageUndoButtonProps {
  canUndo: boolean;
  onUndo: () => void;
  label: string;
}

export const PageUndoButton: React.FC<PageUndoButtonProps> = ({
  canUndo,
  onUndo,
  label,
}) => {
  return (
    <button
      type="button"
      onClick={onUndo}
      disabled={!canUndo}
      title={`${label} (Ctrl+Z)`}
      aria-label={`${label} (Ctrl+Z)`}
      className={`inline-flex items-center gap-2 px-3 py-1.5 min-h-[36px] rounded-lg border text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 ${
        canUndo
          ? 'bg-white dark:bg-[#27272E] border-black/15 dark:border-white/15 text-[#141418] dark:text-[#F2F2F5] hover:border-[#FACC15] hover:bg-[#FACC15]/10 dark:hover:bg-[#FACC15]/10 active:scale-[0.98] shadow-sm'
          : 'bg-black/[0.03] dark:bg-white/[0.03] border-black/[0.06] dark:border-white/[0.06] text-[#8E8E9E] dark:text-[#636372] cursor-not-allowed opacity-60'
      }`}
    >
      <Undo2
        className={`w-4 h-4 shrink-0 ${
          canUndo ? 'text-[#EAB308] dark:text-[#FACC15]' : ''
        }`}
      />
      <span>{label}</span>
      <kbd
        dir="ltr"
        className={`hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border ${
          canUndo
            ? 'bg-black/[0.05] dark:bg-white/[0.07] border-black/10 dark:border-white/10 text-[#555562] dark:text-[#B8B8C6]'
            : 'bg-transparent border-black/10 dark:border-white/10 text-[#8E8E9E] dark:text-[#636372]'
        }`}
      >
        Ctrl+Z
      </kbd>
    </button>
  );
};
