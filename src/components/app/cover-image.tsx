import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { imageSrc, thumbPathFor } from "@/lib/covers";
import { cn } from "@/lib/utils";

type CoverImageProps = {
  path: string | null;
  code: string;
  className?: string;
};

function isExternal(path: string) {
  return path.startsWith("data:") || path.startsWith("http");
}

/**
 * Cover with a graceful chain: wall thumbnail, original file, placeholder.
 * A missing cover never borrows the other aspect ratio.
 */
export function CoverImage({ path, code, className }: CoverImageProps) {
  const [source, setSource] = useState<string | null>(null);
  const [usingOriginal, setUsingOriginal] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSource(path ? imageSrc(isExternal(path) ? path : thumbPathFor(path)) : null);
    setUsingOriginal(false);
    setFailed(false);
  }, [path]);

  if (!path || !source || failed) {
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
        if (!usingOriginal && !isExternal(path)) {
          setUsingOriginal(true);
          setSource(imageSrc(path));
          return;
        }
        setFailed(true);
      }}
    />
  );
}
