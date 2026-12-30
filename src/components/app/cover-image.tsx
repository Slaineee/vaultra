import { useRef, useState } from "react";
import { ImageOff, TriangleAlert } from "lucide-react";
import { api } from "@/lib/api";
import { imageSrc } from "@/lib/covers";
import { cn } from "@/lib/utils";

type CoverImageProps = {
  path: string | null;
  code: string;
  className?: string;

  lazy?: boolean;
  onDecoded?: (image: HTMLImageElement) => void;
};

// Remember the first reveal, never keep a decoded bitmap or a base64 fallback alive.
const revealed = new Set<string>();
const pendingInline = new Map<string, Promise<string>>();

function inlineSource(path: string, key: string) {
  const existing = pendingInline.get(key);
  if (existing) return existing;
  const request = api.coverDataUrl(path).finally(() => pendingInline.delete(key));
  pendingInline.set(key, request);
  return request;
}

function Placeholder({ code, failed = false }: { code: string; failed?: boolean }) {
  const Icon = failed ? TriangleAlert : ImageOff;
  return (
    <span className="cover-placeholder" data-cover-state={failed ? "failed" : "missing"}>
      <Icon aria-hidden />
      <span className="placeholder-code">{code}</span>
      <span>{failed ? "封面读取失败" : "暂无封面"}</span>
    </span>
  );
}

/** Remount synchronously on a new immutable cover path, even in a recycled virtual row. */
export function CoverImage({ path, ...props }: CoverImageProps) {
  if (!path) return <Placeholder code={props.code} />;
  const original = imageSrc(path);
  return <CoverSource {...props} key={original} path={path} original={original} />;
}

function CoverSource({
  code,
  path,
  original,
  className,
  lazy,
  onDecoded,
}: CoverImageProps & { path: string; original: string }) {
  const [source, setSource] = useState<string | null>(original);
  const [ready, setReady] = useState(false);
  const first = useRef(!revealed.has(original));
  if (!source) return <Placeholder code={code} failed />;

  const loaded = async (img: HTMLImageElement) => {
    // decode() may reject if the virtual row left the viewport meanwhile.
    try {
      await img.decode();
    } catch {
      if (!img.naturalWidth) return;
    }
    if (!img.isConnected || img.getAttribute("src") !== source) return;
    if (revealed.size >= 2048) revealed.delete(revealed.values().next().value!);
    revealed.add(original);
    setReady(true);
    onDecoded?.(img);
  };
  const fallback = async (img: HTMLImageElement) => {
    if (source !== original || /^(?:data:|https?:)/.test(path)) {
      setSource(null);
      return;
    }
    try {
      // Portable data may be outside the asset scope. Only the validated Rust
      // fallback can supply that file. Never retry a broken inline response.
      const url = await inlineSource(path, original);
      if (img.isConnected) setSource(url);
    } catch {
      if (!img.isConnected) return;
      void api.logFrontend("warn", "cover unreadable path=" + path).catch(() => {});
      setSource(null);
    }
  };
  return (
    <img
      className={cn("cover-image size-full object-cover", className)}
      data-cover-state={ready ? "ready" : "loading"}
      data-reveal={first.current}
      aria-busy={!ready}
      alt={code + " 封面"}
      loading={lazy ? "lazy" : "eager"}
      decoding="async"
      draggable={false}
      crossOrigin="anonymous"
      src={source}
      onLoad={(event) => void loaded(event.currentTarget)}
      onError={(event) => void fallback(event.currentTarget)}
    />
  );
}
