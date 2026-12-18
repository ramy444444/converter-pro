import React from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';

interface ZoomHudBarProps {
  zoom: number;
  minZoom?: number;
  maxZoom?: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  zoomInLabel: string;
  zoomOutLabel: string;
  resetLabel: string;
  hint?: string;
}

export const ZoomHudBar: React.FC<ZoomHudBarProps> = ({
  zoom,
  minZoom = 50,
  maxZoom = 400,
  onZoomIn,
  onZoomOut,
  onReset,
  zoomInLabel,
  zoomOutLabel,
  resetLabel,
  hint,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F5F6FA] dark:bg-[#1E1E24] border border-black/[0.06] dark:border-white/[0.05] px-3 py-1.5">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onZoomOut}
          disabled={zoom <= minZoom}
          aria-label={zoomOutLabel}
          title={zoomOutLabel}
          className="p-1.5 rounded-lg bg-white dark:bg-[#2A2A32] hover:bg-[#ECEEF4] dark:hover:bg-[#353540] text-[#141418] dark:text-white disabled:opacity-35 cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span className="min-w-[46px] text-center text-xs font-mono tabular-nums font-semibold text-[#0284C7] dark:text-[#60CDFF]">
          {zoom}%
        </span>
        <button
          type="button"
          onClick={onZoomIn}
          disabled={zoom >= maxZoom}
          aria-label={zoomInLabel}
          title={zoomInLabel}
          className="p-1.5 rounded-lg bg-white dark:bg-[#2A2A32] hover:bg-[#ECEEF4] dark:hover:bg-[#353540] text-[#141418] dark:text-white disabled:opacity-35 cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        {zoom !== 100 && (
          <button
            type="button"
            onClick={onReset}
            aria-label={resetLabel}
            title={resetLabel}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#60CDFF]/20 hover:bg-[#60CDFF]/35 text-[11px] font-semibold text-[#0284C7] dark:text-[#60CDFF] cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
            <span>100%</span>
          </button>
        )}
      </div>
      {hint && (
        <span className="text-[11px] text-[#5A5A68] dark:text-[#9E9EAC]">{hint}</span>
      )}
    </div>
  );
};
