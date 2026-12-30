import { useRef, useState, type RefObject } from "react";
import { SearchField } from "glisse";
import { Search, X } from "lucide-react";
import { useAppearance } from "@/hooks/use-motion-mode";

export function LibrarySearch({
  inputRef,
  query,
  onChange,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onChange: (text: string) => void;
}) {
  const { material } = useAppearance();
  const composing = useRef(false);
  const [preedit, setPreedit] = useState<string | null>(null);
  const change = (text: string) => {
    if (composing.current) setPreedit(text);
    else onChange(text);
  };
  const value = preedit ?? query;
  const icon = <Search size={16} aria-hidden />;
  const trailing = value ? (
    <button
      type="button"
      aria-label="清空搜索"
      className="clear-search"
      onClick={() => {
        setPreedit(null);
        onChange("");
        inputRef.current?.focus();
      }}
    >
      <X size={14} aria-hidden />
    </button>
  ) : (
    <kbd aria-hidden>Ctrl K</kbd>
  );
  const props = {
    ref: inputRef,
    "aria-label": "搜索番号、标题、演员或路径",
    "aria-keyshortcuts": "Control+k",
    title: "搜索番号、标题、演员、类别或文件路径",
    placeholder: "搜索影片",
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
    <div className="library-search">
      {material === "liquid" ? (
        <SearchField
          {...props}
          size="md"
          clearable={false}
          icon={icon}
          trailing={trailing}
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
