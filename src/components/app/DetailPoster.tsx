import { useEffect, useRef, useState } from "react";
import { useSharedCover } from "@/hooks/use-shared-cover";
import { sampleAmbient } from "@/lib/ambient";
import type { CoverMode } from "@/lib/types";
import { CoverImage } from "./cover-image";

export function DetailPoster({
  code,
  path,
  id,
  mode,
  ambient,
  shared,
  open,
}: {
  code: string;
  path: string | null;
  id: number;
  mode: CoverMode;
  ambient: boolean;
  shared: boolean;
  open: boolean;
}) {
  const poster = useRef<HTMLDivElement>(null);
  const [image, setImage] = useState<HTMLImageElement>();
  const [color, setColor] = useState<string | null>(null);
  useSharedCover(poster, id, open, !!path && shared);
  useEffect(() => {
    if (!ambient || !image || !path) return;
    const idle = window.requestIdleCallback(
      () => {
        if (image.isConnected) setColor(sampleAmbient(image, path));
      },
      { timeout: 420 },
    );
    return () => window.cancelIdleCallback(idle);
  }, [ambient, image, path]);
  return (
    <>
      <div
        className="detail-ambient"
        aria-hidden
        data-active={ambient && !!color}
        style={{ backgroundColor: color || undefined }}
      />
      <div className="detail-poster" ref={poster} data-mode={mode}>
        <CoverImage path={path} code={code} onDecoded={setImage} />
      </div>
    </>
  );
}
