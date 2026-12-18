import React from 'react';

interface ProgressBarProps {
  progress: number;
  label?: string;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({ progress, label }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));

  return (
    <div
      className="w-full space-y-2"
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="flex items-center justify-between text-xs text-[#4B4B58] dark:text-[#C6C6D2]">
        <span className="truncate">{label}</span>
        <span className="font-mono tabular-nums font-semibold text-[#0284C7] dark:text-[#60CDFF] shrink-0">
          {clamped}%
        </span>
      </div>
      <div className="w-full h-2.5 rounded-full bg-[#E4E7EF] dark:bg-[#18181D] overflow-hidden border border-black/[0.06] dark:border-white/[0.06]">
        <div
          className="h-full rounded-full bg-[#60CDFF] transition-all duration-150 ease-out"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
};
