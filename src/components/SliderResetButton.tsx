import React from 'react';
import { RotateCcw } from 'lucide-react';

interface SliderResetButtonProps {
  isModified: boolean;
  disabled?: boolean;
  accent?: 'blue' | 'yellow';
  label: string;
  onReset: () => void;
}

export const SliderResetButton: React.FC<SliderResetButtonProps> = ({
  isModified,
  disabled = false,
  accent = 'yellow',
  label,
  onReset,
}) => {
  const isInactive = disabled || !isModified;

  return (
    <button
      type="button"
      disabled={isInactive}
      onClick={onReset}
      title={label}
      aria-label={label}
      className={`shrink-0 w-7 h-7 rounded-lg flex items-center justify-center border transition-colors ${
        isInactive
          ? 'opacity-35 cursor-not-allowed bg-[#ECEEF4] dark:bg-[#2A2A32] border-black/[0.06] dark:border-white/[0.06] text-[#6B6B78] dark:text-[#8E8E9E]'
          : accent === 'yellow'
          ? 'cursor-pointer bg-[#FACC15]/20 hover:bg-[#FACC15]/35 border-[#F59E0B]/45 dark:border-[#FACC15]/40 text-[#92400E] dark:text-[#FACC15]'
          : 'cursor-pointer bg-[#60CDFF]/20 hover:bg-[#60CDFF]/35 border-[#0284C7]/40 dark:border-[#60CDFF]/40 text-[#0284C7] dark:text-[#60CDFF]'
      }`}
    >
      <RotateCcw className="w-3.5 h-3.5" />
    </button>
  );
};
