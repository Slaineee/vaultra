import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LibrarySearch } from "./LibrarySearch";
import { Tabs, TabsContent, TabsList } from "@/components/ui/tabs";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import {
  ALL,
  FACETS,
  GROUP_LABELS,
  indexFacets,
  matchesGroup,
  type Entity,
  type FacetIndex,
  type GroupFilter,
  type GroupKey,
} from "@/lib/filters";
import type { Library, MovieSummary } from "@/lib/types";

type PageProps = {
  entity: Entity;
  library: Library;
  movies: MovieSummary[];
  onChange: (group: GroupFilter) => void;
};

/** The entity page owns the collection header. Its grid, sort and file actions
 * remain the same as the library's, so navigation never creates a second wall. */
export function EntityPageHeading({
  entity: { kind, value },
  library,
  movies,
  onChange,
}: PageProps) {
  const info = useMemo(() => {
    const works = movies.filter((m) => matchesGroup(m, { kind, value }));
    const years = works.flatMap((m) => m.release_date?.match(/^\d{4}/)?.[0] ?? []).sort();
    const year = years.length
      ? years[0] === years[years.length - 1]
        ? years[0]
        : years[0] + "–" + years[years.length - 1]
      : "";
    return [GROUP_LABELS[kind], works.length + " 部", year].filter(Boolean).join(" · ");
  }, [movies, kind, value]);
  return (
    <div className="entity-heading flex min-w-0 flex-1 items-center gap-2" data-tauri-drag-region>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => onChange(ALL)}
        aria-label={"返回" + library.name}
        title={"返回" + library.name}
      >
        <ArrowLeft strokeWidth={1.5} aria-hidden />
      </Button>
      <div className="min-w-0" data-tauri-drag-region>
        <h1 className="truncate text-xl leading-tight font-semibold tracking-tight" title={value}>
          {value}
        </h1>
        <p className="mt-1 truncate text-xs text-muted-foreground" title={info}>
          <span className="@min-[840px]:hidden">
            {GROUP_LABELS[kind]} · {info.split(" · ")[1]}
          </span>
          <span className="hidden @min-[840px]:inline">{info}</span>
        </p>
      </div>
    </div>
  );
}

export function RelatedEntities({ entity: { kind, value }, movies, onChange, library }: PageProps) {
  const related = useMemo(() => {
    const works = movies.filter((m) => matchesGroup(m, { kind, value }));
    const index = indexFacets(works);
    return (["actor", "series", "maker", "category"] as GroupKey[])
      .filter((key) => key !== kind && index[key].size)
      .slice(0, 2)
      .map((key) => ({ key, entries: [...index[key]].sort((a, b) => b[1] - a[1]).slice(0, 3) }));
  }, [kind, value, movies]);
  return (
    <div className="flex items-center gap-3 overflow-hidden border-t border-border/60 px-4 py-1.5 text-xs @min-[920px]:px-6">
      <Button variant="link" size="xs" className="max-w-36 px-0" onClick={() => onChange(ALL)}>
        <span className="truncate">{library.name}</span>
      </Button>
      {related.map(({ key, entries }) => (
        <div key={key} className="flex min-w-0 items-center gap-1">
          <span className="shrink-0 text-muted-foreground">{GROUP_LABELS[key]}</span>
          {entries.map(([name, n]) => (
            <Button
              key={name}
              title={name + " · " + n + " 部"}
              className="min-w-0 shrink"
              variant="ghost"
              size="xs"
              onClick={() => onChange({ kind: key, value: name })}
            >
              <span className="truncate">{name}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{n}</span>
            </Button>
          ))}
        </div>
      ))}
    </div>
  );
}

type DirectoryProps = {
  initial: GroupKey;
  facets: FacetIndex;
  onNavigate: (entity: Entity) => void;
  onClose: () => void;
};
export function EntityDirectory({ initial, facets, onNavigate, onClose }: DirectoryProps) {
  const [kind, setKind] = useState(initial);
  const [text, setText] = useState("");
  const [limit, setLimit] = useState(100);
  // Size for the largest section once so filtering or switching tabs doesn't
  // move a target under the pointer. Small libraries need far less blank space.
  const rows = Math.ceil(Math.max(...FACETS.map((key) => facets[key].size)) / 2);
  const searchRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (resultsRef.current) resultsRef.current.scrollTop = 0;
  }, [kind, text]);
  const entries = useMemo(
    () =>
      [...facets[kind]]
        .filter(([name]) => name.toLowerCase().includes(text.trim().toLowerCase()))
        .sort((a, b) => b[1] - a[1]),
    [kind, facets, text],
  );
  return (
    <Dialog
      workspace="task"
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        initialFocus={() => searchRef.current}
        className="directory-dialog flex flex-col gap-4 overflow-hidden sm:max-w-2xl"
        style={{ "--directory-rows": rows } as React.CSSProperties}
      >
        <DialogHeader>
          <DialogTitle>浏览影片库</DialogTitle>
          <DialogDescription>按作品数量排序，选择名称查看相关影片。</DialogDescription>
        </DialogHeader>
        <Tabs
          value={kind}
          className="min-h-0 flex-1 gap-3"
          onValueChange={(next) => {
            setKind(next as GroupKey);
            setText("");
            setLimit(100);
          }}
        >
          <TabsList
            aria-label="浏览分类"
            value={kind}
            items={FACETS.map((k) => ({ value: k, label: GROUP_LABELS[k] }))}
          />
          <LibrarySearch
            inputRef={searchRef}
            query={text}
            directoryPlaceholder={"搜索" + GROUP_LABELS[kind] + " · " + facets[kind].size + " 项"}
            onChange={(value) => {
              setText(value);
              setLimit(100);
            }}
          />
          {FACETS.map((key) => (
            <TabsContent
              key={key}
              value={key}
              ref={key === kind ? resultsRef : null}
              className="min-h-0 overflow-y-auto"
            >
              {key === kind &&
                (entries.length ? (
                  <div className="directory-entries grid grid-cols-2 gap-2 p-1">
                    {entries.slice(0, limit).map(([name, count]) => (
                      <Button
                        key={name}
                        className="directory-entry min-w-0 justify-start"
                        variant="ghost"
                        title={name}
                        onClick={() => onNavigate({ kind, value: name })}
                      >
                        <span className="directory-symbol" aria-hidden>
                          {Array.from(name)[0]}
                        </span>
                        <span className="truncate">{name}</span>
                        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                          {count} 部
                        </span>
                        <ChevronRight data-icon="inline-end" strokeWidth={1.5} aria-hidden />
                      </Button>
                    ))}
                    {entries.length > limit && (
                      <Button
                        className="col-span-2"
                        variant="ghost"
                        onClick={() => setLimit((n) => n + 100)}
                      >
                        显示更多
                      </Button>
                    )}
                  </div>
                ) : (
                  <Empty>
                    <EmptyDescription>
                      {text ? "没有匹配的名称" : "暂无记录，可先编辑或刮削影片资料"}
                    </EmptyDescription>
                  </Empty>
                ))}
            </TabsContent>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
