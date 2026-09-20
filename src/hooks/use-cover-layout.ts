import { useLayoutEffect, useState } from "react";
import type { CoverMode } from "@/lib/types";

export const COVER_GAP = 16;
export const COVER_GUTTER = 24;

const CARD_LIMITS: Record<CoverMode, { min: number; max: number }> = {
  portrait: { min: 110, max: 300 },
  landscape: { min: 200, max: 560 },
};

type CoverLayoutOptions = {
  hostRef: React.RefObject<HTMLDivElement | null>;
  mode: CoverMode;
  columns: number;
  /** Re-attach the observer when the scroll host mounts or changes. */
  measurementKey: number | null;
};

export type CoverLayout = {
  contentWidth: number;
  cardWidth: number;
  effectiveColumns: number;
  minColumns: number;
  maxColumns: number;
};

export function useCoverLayout({
  hostRef,
  mode,
  columns,
  measurementKey,
}: CoverLayoutOptions): CoverLayout {
  const [hostWidth, setHostWidth] = useState(0);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) {
      setHostWidth(0);
      return;
    }

    const update = () => setHostWidth(host.clientWidth);
    update();

    const observer = new ResizeObserver(update);
    observer.observe(host);
    return () => observer.disconnect();
  }, [hostRef, measurementKey, mode]);

  const measured = hostWidth > 0;
  const contentWidth = Math.max(0, hostWidth - COVER_GUTTER * 2);
  const cardLimit = CARD_LIMITS[mode];
  const minColumns = measured
    ? Math.max(
        1,
        Math.ceil((contentWidth + COVER_GAP) / (cardLimit.max + COVER_GAP)),
      )
    : 1;
  const maxColumns = measured
    ? Math.max(
        minColumns,
        Math.floor(
          (contentWidth + COVER_GAP) / (cardLimit.min + COVER_GAP),
        ),
      )
    : 1;
  const effectiveColumns = Math.min(
    maxColumns,
    Math.max(minColumns, Math.round(columns)),
  );
  const cardWidth = measured
    ? Math.max(
        1,
        Math.floor(
          (contentWidth - (effectiveColumns - 1) * COVER_GAP) /
            effectiveColumns,
        ),
      )
    : 0;

  return {
    contentWidth,
    cardWidth,
    effectiveColumns,
    minColumns,
    maxColumns,
  };
}
