import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

const DEFAULT_ZOOM_STEPS = [50, 65, 80, 90, 100, 120, 145, 175, 200, 250, 300, 350, 400];

interface UseStageZoomOptions {
  contentWidth: number;
  contentHeight: number;
  minZoom?: number;
  maxZoom?: number;
  padding?: number;
  steps?: number[];
  enabled?: boolean;
  canPan?: boolean;
}

interface PendingAnchor {
  fx: number;
  fy: number;
  viewportOffsetX: number;
  viewportOffsetY: number;
}

interface PanDragState {
  active: boolean;
  pointerId: number | null;
  startX: number;
  startY: number;
  scrollLeft: number;
  scrollTop: number;
}

export function useStageZoom({
  contentWidth,
  contentHeight,
  minZoom = 50,
  maxZoom = 400,
  padding = 32,
  steps = DEFAULT_ZOOM_STEPS,
  enabled = true,
  canPan = true,
}: UseStageZoomOptions) {
  const [zoom, setZoom] = useState<number>(100);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 720,
    height: 540,
  });

  const viewportFrameRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pendingAnchorRef = useRef<PendingAnchor | null>(null);
  const wheelDeltaAccumRef = useRef<number>(0);
  const lastWheelTsRef = useRef<number>(0);
  const panStateRef = useRef<PanDragState>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
  });

  const syncViewportFrameSize = useCallback(() => {
    const el = viewportFrameRef.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (w > 0 && h > 0) {
      setViewportSize((prev) =>
        Math.abs(prev.width - w) >= 1 || Math.abs(prev.height - h) >= 1
          ? { width: w, height: h }
          : prev
      );
    }
  }, []);

  useEffect(() => {
    const el = viewportFrameRef.current;
    if (!el || !enabled) return;
    syncViewportFrameSize();
    const ro = new ResizeObserver(syncViewportFrameSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [enabled, contentWidth, contentHeight, syncViewportFrameSize]);

  const safeW = contentWidth > 0 ? contentWidth : 400;
  const safeH = contentHeight > 0 ? contentHeight : 300;
  const availW = Math.max(180, viewportSize.width - padding);
  const availH = Math.max(180, viewportSize.height - padding);
  const fitScale = Math.min(availW / safeW, availH / safeH);
  const effectiveScale = fitScale * (zoom / 100);
  const boxSize = {
    width: Math.max(1, Math.round(safeW * effectiveScale)),
    height: Math.max(1, Math.round(safeH * effectiveScale)),
  };

  // Ensure both horizontal and vertical panning have smooth travel even on wide/tall ratios right after zooming
  const padSide = padding / 2;
  const stageWrapStyle: React.CSSProperties =
    zoom > 100
      ? {
          paddingLeft: `${
            boxSize.width + padding <= viewportSize.width
              ? Math.max(padSide, Math.round((viewportSize.width - boxSize.width) / 2) + 80)
              : padSide
          }px`,
          paddingRight: `${
            boxSize.width + padding <= viewportSize.width
              ? Math.max(padSide, Math.round((viewportSize.width - boxSize.width) / 2) + 80)
              : padSide
          }px`,
          paddingTop: `${
            boxSize.height + padding <= viewportSize.height
              ? Math.max(padSide, Math.round((viewportSize.height - boxSize.height) / 2) + 80)
              : padSide
          }px`,
          paddingBottom: `${
            boxSize.height + padding <= viewportSize.height
              ? Math.max(padSide, Math.round((viewportSize.height - boxSize.height) / 2) + 80)
              : padSide
          }px`,
        }
      : { padding: `${padSide}px` };

  const captureAnchor = useCallback((clientX?: number, clientY?: number) => {
    const scroller = scrollContainerRef.current;
    const stage = stageRef.current;
    if (!scroller || !stage || stage.clientWidth === 0 || stage.clientHeight === 0) {
      pendingAnchorRef.current = {
        fx: 0.5,
        fy: 0.5,
        viewportOffsetX: scroller ? scroller.clientWidth / 2 : 0,
        viewportOffsetY: scroller ? scroller.clientHeight / 2 : 0,
      };
      return;
    }

    const scrollerRect = scroller.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();

    const targetClientX =
      typeof clientX === 'number' ? clientX : scrollerRect.left + scroller.clientWidth / 2;
    const targetClientY =
      typeof clientY === 'number' ? clientY : scrollerRect.top + scroller.clientHeight / 2;

    const fx = Math.max(0, Math.min(1, (targetClientX - stageRect.left) / stage.clientWidth));
    const fy = Math.max(0, Math.min(1, (targetClientY - stageRect.top) / stage.clientHeight));

    const viewportOffsetX = Math.max(
      0,
      Math.min(scroller.clientWidth, targetClientX - scrollerRect.left)
    );
    const viewportOffsetY = Math.max(
      0,
      Math.min(scroller.clientHeight, targetClientY - scrollerRect.top)
    );

    pendingAnchorRef.current = { fx, fy, viewportOffsetX, viewportOffsetY };
  }, []);

  const applyZoom = useCallback(
    (
      nextZoomOrUpdater: number | ((current: number) => number),
      clientX?: number,
      clientY?: number
    ) => {
      captureAnchor(clientX, clientY);
      setZoom((current) => {
        const raw =
          typeof nextZoomOrUpdater === 'function'
            ? nextZoomOrUpdater(current)
            : nextZoomOrUpdater;
        return Math.max(minZoom, Math.min(maxZoom, Math.round(raw)));
      });
    },
    [captureAnchor, minZoom, maxZoom]
  );

  const stepZoom = useCallback(
    (direction: 'in' | 'out', clientX?: number, clientY?: number) => {
      applyZoom(
        (current) => {
          if (direction === 'in') {
            const next = steps.find((s) => s > current);
            return next ?? maxZoom;
          }
          const prev = [...steps].reverse().find((s) => s < current);
          return prev ?? minZoom;
        },
        clientX,
        clientY
      );
    },
    [applyZoom, steps, minZoom, maxZoom]
  );

  const resetZoom = useCallback(() => {
    pendingAnchorRef.current = {
      fx: 0.5,
      fy: 0.5,
      viewportOffsetX: 0,
      viewportOffsetY: 0,
    };
    setZoom(100);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollLeft = 0;
      scrollContainerRef.current.scrollTop = 0;
    }
  }, []);

  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    if (!anchor) return;
    pendingAnchorRef.current = null;
    const scroller = scrollContainerRef.current;
    const stage = stageRef.current;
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

    const desiredCenterX = stageLeftInContent + anchor.fx * stage.clientWidth;
    const desiredCenterY = stageTopInContent + anchor.fy * stage.clientHeight;
    const offsetX = anchor.viewportOffsetX || scroller.clientWidth / 2;
    const offsetY = anchor.viewportOffsetY || scroller.clientHeight / 2;

    scroller.scrollLeft = Math.max(0, Math.min(maxLeft, desiredCenterX - offsetX));
    scroller.scrollTop = Math.max(0, Math.min(maxTop, desiredCenterY - offsetY));
  }, [zoom, boxSize.width, boxSize.height]);

  // Native non-passive wheel listener so rolling the mouse wheel zooms cleanly without scrolling the page
  useEffect(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller || !enabled) return;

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

      const threshold = 32;
      if (Math.abs(wheelDeltaAccumRef.current) >= threshold) {
        const dir = wheelDeltaAccumRef.current < 0 ? 'in' : 'out';
        wheelDeltaAccumRef.current = 0;
        stepZoom(dir, e.clientX, e.clientY);
      }
    };

    scroller.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      scroller.removeEventListener('wheel', handleWheel);
    };
  }, [enabled, stepZoom, contentWidth, contentHeight]);

  const stopPan = useCallback(() => {
    if (!panStateRef.current.active) return;
    panStateRef.current.active = false;
    panStateRef.current.pointerId = null;
    setIsPanning(false);
  }, []);

  // Clean window-level tracking while left mouse button is held down so dragging works right, left, up, and down
  useEffect(() => {
    if (!isPanning) return;

    const handleWindowPointerMove = (e: PointerEvent) => {
      const state = panStateRef.current;
      if (!state.active) return;
      if (state.pointerId !== null && e.pointerId !== state.pointerId) return;
      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        stopPan();
        return;
      }
      const scroller = scrollContainerRef.current;
      if (!scroller) return;
      scroller.scrollLeft = state.scrollLeft - (e.clientX - state.startX);
      scroller.scrollTop = state.scrollTop - (e.clientY - state.startY);
    };

    const handleWindowEnd = (e: PointerEvent) => {
      const state = panStateRef.current;
      if (!state.active) return;
      if (state.pointerId !== null && e.pointerId !== state.pointerId) return;
      stopPan();
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowEnd);
    window.addEventListener('pointercancel', handleWindowEnd);
    window.addEventListener('blur', stopPan);

    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowEnd);
      window.removeEventListener('pointercancel', handleWindowEnd);
      window.removeEventListener('blur', stopPan);
    };
  }, [isPanning, stopPan]);

  useEffect(() => {
    if (!enabled || !canPan) {
      stopPan();
    }
  }, [enabled, canPan, stopPan]);

  const hasOverflow =
    zoom > 100 ||
    boxSize.width + padding > viewportSize.width ||
    boxSize.height + padding > viewportSize.height;
  const canDragPan = Boolean(enabled && canPan && hasOverflow);

  const handlePanPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!enabled || !canPan) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const scroller = scrollContainerRef.current;
      if (!scroller) return;

      const isPannable =
        zoom > 100 ||
        scroller.scrollWidth > scroller.clientWidth + 1 ||
        scroller.scrollHeight > scroller.clientHeight + 1;
      if (!isPannable) return;

      // Never intercept clicks on native scrollbar tracks/thumbs
      const rect = scroller.getBoundingClientRect();
      if (
        e.clientX - rect.left >= scroller.clientWidth ||
        e.clientY - rect.top >= scroller.clientHeight
      ) {
        return;
      }

      // Preserve clicks on interactive controls/handles inside the stage
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('button, input, textarea, select, a, [data-no-pan="true"]')) {
        return;
      }

      e.preventDefault();
      panStateRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: scroller.scrollLeft,
        scrollTop: scroller.scrollTop,
      };
      setIsPanning(true);
    },
    [enabled, canPan, zoom]
  );

  return {
    zoom,
    setZoomDirectly: setZoom,
    boxSize,
    stageWrapStyle,
    viewportFrameRef,
    scrollContainerRef,
    stageRef,
    applyZoom,
    stepZoom,
    resetZoom,
    isPanning,
    canDragPan,
    panHandlers: {
      onPointerDown: handlePanPointerDown,
    },
  };
}
