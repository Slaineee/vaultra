import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { api } from "@/lib/api";
import { imageSrc, thumbPathFor } from "@/lib/covers";
import { cn } from "@/lib/utils";

type CoverImageProps = {
  path: string | null;
  code: string;
  className?: string;
  /** Changes after a cover replacement even when the stored path stays the same. */
  revision?: string | number;
};

/** Demo covers and remote previews are already usable URLs. */
function isExternal(path: string) {
  return path.startsWith("data:") || path.startsWith("http");
}

type Stage = "thumb" | "original" | "inline";

function stageUrl(path: string, stage: Stage, revision?: string | number): string {
  if (isExternal(path)) {
    return imageSrc(path);
  }
  return stage === "thumb"
    ? imageSrc(thumbPathFor(path), revision)
    : imageSrc(path, revision);
}

/**
 * Cover with a graceful chain: wall thumbnail → original file → inline data
 * URL served by the backend. The last step exists so a cover still renders
 * when the asset protocol cannot serve the file; every step is logged.
 *
 * A missing cover never borrows the other aspect ratio.
 */
export function CoverImage({ path, code, className, revision }: CoverImageProps) {
  const [source, setSource] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("thumb");

  useEffect(() => {
    setStage("thumb");
    setSource(path ? stageUrl(path, "thumb", revision) : null);
  }, [path, revision]);

  if (!path || !source) {
    return (
      <div
        className={cn(
          "flex h-full w-full flex-col items-center justify-center gap-1.5 bg-muted/70 text-muted-foreground",
          className,
        )}
      >
        <ImageOff className="size-5" aria-hidden />
        <span className="max-w-full px-2 text-center text-[11px] leading-tight break-all">
          {code}
        </span>
        <span className="sr-only">暂无封面</span>
      </div>
    );
  }

  return (
    <img
      src={source}
      alt={`${code} 封面`}
      loading="lazy"
      decoding="async"
      className={cn("h-full w-full object-cover", className)}
      onError={() => {
        if (isExternal(path)) {
          setSource(null);
          return;
        }
        if (stage === "thumb") {
          setStage("original");
          setSource(stageUrl(path, "original", revision));
          return;
        }
        if (stage === "original") {
          setStage("inline");
          void api
            .coverDataUrl(path)
            .then((url) => setSource(url))
            .catch((error) => {
              void api.logFrontend("warn", `cover unreadable path=${path} error=${error}`);
              setSource(null);
            });
          return;
        }
        setSource(null);
      }}
    />
  );
}
