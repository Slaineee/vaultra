import { useRef, useState, type RefObject } from "react";
import { GlassInput } from "@/components/liquid-glass/glass-input";
import { Search, X } from "lucide-react";
import { useAppearance } from "@/hooks/use-motion-mode";

export function LibrarySearch({
  inputRef,
  query,
  onChange,
  directoryPlaceholder,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onChange: (text: string) => void;
  directoryPlaceholder?: string;
}) {
  const directory = directoryPlaceholder !== undefined;
  const clearLabel = directory ? "清空名称搜索" : "清空搜索";
  const { material } = useAppearance();
  const composing = useRef(false);
  const [preedit, setPreedit] = useState<string | null>(null);
  const change = (text: string) => {
    if (composing.current) setPreedit(text);
    else onChange(text);
  };
  const value = preedit ?? query;
  const icon = <Search aria-hidden />;
  const trailing = value ? (
    <button
      type="button"
      aria-label={clearLabel}
      className="clear-search"
      onClick={() => {
        setPreedit(null);
        onChange("");
        inputRef.current?.focus();
      }}
    >
      <X size={14} aria-hidden />
    </button>
  ) : directory ? null : (
    <kbd aria-hidden>Ctrl K</kbd>
  );
  const props = {
    ref: inputRef,
    "aria-label": directory ? "查找名称" : "搜索番号、标题、演员或路径",
    "aria-keyshortcuts": directory ? undefined : "Control+k",
    title: directory ? undefined : "搜索番号、标题、演员、类别或文件路径",
    placeholder: directoryPlaceholder ?? "搜索影片",
    autoComplete: "off",
    spellCheck: false,
    value,
    onCompositionStart: () => {
      composing.current = true;
    },
    onCompositionEnd: (e: React.CompositionEvent<HTMLInputElement>) => {
      composing.current = false;
      setPreedit(null);
      onChange(e.currentTarget.value);
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Escape" && value && !composing.current && !event.nativeEvent.isComposing) {
        event.preventDefault();
        onChange("");
      }
    },
  };
  return (
    <div className={directory ? "directory-search" : "library-search"}>
      {material === "liquid" ? (
        <GlassInput
          {...props}
          type="search"
          size="md"
          clearLabel={clearLabel}
          start={icon}
          end={value ? undefined : trailing}
          material="tinted"
          className="w-full bg-surface-raised text-foreground"
          onValueChange={change}
        />
      ) : (
        <div className="flat-search">
          {icon}
          <input {...props} type="search" onChange={(event) => change(event.currentTarget.value)} />
          {trailing}
        </div>
      )}
    </div>
  );
}
