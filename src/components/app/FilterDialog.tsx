import { AnimatePresence } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { BookmarkPlus, Check, Minus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { GlassButton } from "@/components/liquid-glass";
import { GlassInput } from "@/components/liquid-glass/glass-input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogHeader,
  DialogContent,
  DialogFooter,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useAppearance } from "@/hooks/use-motion-mode";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import {
  ALL,
  COVER_OPTIONS,
  DATA_OPTIONS,
  FILE_OPTIONS,
  FACETS,
  GROUP_LABELS,
  emptyFilter,
  filterSize,
  toggleFacet,
  validateFilter,
  type AdvancedFilter,
  type FacetIndex,
  type GroupFilter,
  type GroupKey,
  type Preset,
} from "@/lib/filters";
import type { useResource } from "@/hooks/use-resource";
import { cn } from "@/lib/utils";
import { ConfirmAction, ReadError } from "./ActionFeedback";

type Props = {
  saved: ReturnType<typeof useResource<Preset[]>>;
  id: number;
  facets: FacetIndex;
  query: string;
  group: GroupFilter;
  filter: AdvancedFilter;
  onClose: () => void;
  onApply: (filter: AdvancedFilter, query: string, group: GroupFilter) => Promise<boolean>;
};
function OptionField<K extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: K;
  options: Record<K, string>;
  onChange: (value: K) => void;
}) {
  return (
    <Select
      className="w-full! gap-1!"
      label={name}
      value={value}
      options={Object.entries<string>(options).map(([value, label]) => ({ value, label }))}
      onValueChange={(next) => onChange(next as K)}
    />
  );
}

function FacetPicker({
  facets,
  filter,
  change,
}: {
  facets: FacetIndex;
  filter: AdvancedFilter;
  change: (value: AdvancedFilter) => void;
}) {
  const [kind, setKind] = useState<GroupKey>("category");
  const [text, setText] = useState("");
  const [limit, setLimit] = useState(80);
  const values = useMemo(
    () =>
      [
        ...new Set([...filter.include[kind], ...filter.exclude[kind], ...facets[kind].keys()]),
      ].filter((v) => v.toLowerCase().includes(text.trim().toLowerCase())),
    [facets, filter, kind, text],
  );
  const main = ["category", "actor", "series", "maker", "studio"] as const;
  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-3">
      <ToggleGroup
        type="single"
        size="sm"
        aria-label="筛选字段"
        className="w-full justify-start"
        value={kind}
        onValueChange={(value) => {
          if (value) {
            setKind(value as GroupKey);
            setText("");
            setLimit(80);
          }
        }}
      >
        {main.map((k) => (
          <ToggleGroupItem key={k} value={k} className="min-w-0 flex-1 px-2">
            {GROUP_LABELS[k]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Input
        aria-label="搜索筛选值"
        placeholder={"查找" + GROUP_LABELS[kind]}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setLimit(80);
        }}
      />
      <div
        className="grid min-h-0 flex-1 auto-rows-min gap-0.5 overflow-y-auto pr-1"
        key={kind + text}
      >
        {values.slice(0, limit).map((value) => (
          <div
            key={value}
            className="flex min-w-0 items-center gap-1 rounded-full py-0.5 pr-1 hover:bg-muted"
          >
            <span className="min-w-0 flex-1 truncate pl-1 text-sm" title={value}>
              {value}
            </span>
            <span className="mr-1 text-xs text-muted-foreground tabular-nums">
              {facets[kind].get(value) ?? 0}
            </span>
            {(["include", "exclude"] as const).map((mode) => {
              const label = mode === "include" ? "包含" : "排除";
              const on = filter[mode][kind].includes(value);
              const Icon = mode === "include" ? Check : Minus;
              return (
                <Button
                  key={mode}
                  size="xs"
                  variant="ghost"
                  className={cn("text-muted-foreground", on && "bg-brand-soft text-primary")}
                  aria-label={label + value}
                  aria-pressed={on}
                  onClick={() => change(toggleFacet(filter, mode, kind, value))}
                >
                  {on && <Icon strokeWidth={1.5} aria-hidden />}
                  {label}
                </Button>
              );
            })}
          </div>
        ))}
        {!values.length && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {text ? "没有匹配的名称" : "影片库还没有" + GROUP_LABELS[kind] + "资料"}
          </p>
        )}
        {values.length > limit && (
          <Button variant="ghost" onClick={() => setLimit((n) => n + 80)}>
            显示更多
          </Button>
        )}
      </div>
    </div>
  );
}

export function FilterDialog({ id, saved, facets, filter, query, group, onClose, onApply }: Props) {
  const { material } = useAppearance();
  const [draft, set] = useState(filter);
  const [search, setSearch] = useState(query);
  const [scope, setScope] = useState(group);
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState("");
  const [pending, setPending] = useState<"delete" | "save" | null>(null);
  const removePreset = useRef<HTMLButtonElement>(null);
  const presetName = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const entries = saved.data ?? [];
  const error = validateFilter(draft);
  const update = async (remove: boolean) => {
    const key = remove ? chosen : name.trim();
    const next = entries.filter((p) => p.name !== key);
    if (!remove) next.push({ name: key, filter: draft, group: scope, query: search });
    setBusy(true);
    try {
      await api.setSavedFilters(id, next);
      await saved.reload();
      setChosen(remove ? "" : key);
      setName(remove ? "" : key);
      toast.success(remove ? "方案已删除" : "方案已保存");
    } catch (cause) {
      toast.error("更新方案失败", { description: String(cause) });
    } finally {
      setBusy(false);
      setPending(null);
    }
  };
  const load = (entry: Preset) => {
    setChosen(entry.name);
    setName(entry.name);
    set(entry.filter);
    setScope(entry.group);
    setSearch(entry.query);
  };
  const apply = async () => {
    if (error) return;
    setBusy(true);
    try {
      if (await onApply(draft, search, scope)) onClose();
    } finally {
      setBusy(false);
    }
  };
  const reset = () => {
    set(emptyFilter());
    setSearch("");
    setScope(ALL);
    setName("");
    setChosen("");
  };
  const deleteProps = {
    ref: removePreset,
    "aria-label": "删除方案",
    disabled: busy || !chosen,
    onClick: () => setPending("delete"),
  };
  const nameProps = {
    ref: presetName,
    placeholder: "方案名称",
    "aria-label": "方案名称",
    maxLength: 40,
    value: name,
  };
  const saveProps = {
    disabled: busy || !name.trim() || !!error || !saved.data,
    onClick: () =>
      entries.some((p) => p.name === name.trim()) ? setPending("save") : void update(false),
  };
  return (
    <Dialog
      workspace="task"
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
    >
      <DialogContent className="filter-dialog sm:max-w-[880px]">
        <DialogHeader className="gap-1.5">
          <DialogTitle>组合筛选</DialogTitle>
          <DialogDescription>
            不同字段需同时符合。保存方案会保留当前搜索和浏览范围。
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <Select
            className="w-64 shrink-0"
            label="已保存的方案"
            hideLabel
            value={chosen}
            disabled={!entries.length || busy}
            placeholder={saved.loading ? "读取方案中" : entries.length ? "选择方案" : "暂无方案"}
            options={entries.map(({ name }) => ({
              value: name,
              label: (
                <span className="truncate" title={name}>
                  {name}
                </span>
              ),
            }))}
            onValueChange={(value) => {
              const found = entries.find((e) => e.name === value);
              if (found) load(found);
            }}
          />
          {material === "liquid" ? (
            <>
              <GlassButton
                {...deleteProps}
                material="tinted"
                size="lg"
                className="w-12 !px-0 bg-surface-raised text-primary"
                icon={<Trash2 aria-hidden />}
              />
              <GlassInput
                {...nameProps}
                className="ml-auto min-w-0 bg-surface-raised text-foreground"
                material="tinted"
                size="lg"
                clearLabel="清空名称"
                onValueChange={setName}
              />
              <GlassButton
                {...saveProps}
                material="tinted"
                size="lg"
                className="bg-surface-raised text-primary"
                icon={<BookmarkPlus aria-hidden />}
                iconPosition="start"
              >
                保存方案
              </GlassButton>
            </>
          ) : (
            <>
              <Button {...deleteProps} variant="ghost" size="icon-lg" className="size-12">
                <Trash2 aria-hidden />
              </Button>
              <Input
                {...nameProps}
                className="ml-auto h-12 max-w-72"
                onChange={(e) => setName(e.target.value)}
              />
              <Button {...saveProps} variant="secondary" size="lg" className="h-12">
                <BookmarkPlus aria-hidden />
                保存方案
              </Button>
            </>
          )}
        </div>
        {saved.error && <ReadError message={saved.error} retry={saved.reload} />}
        <div className="filter-columns grid min-h-0 flex-1 grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] gap-5 border-y py-4">
          <FacetPicker facets={facets} filter={draft} change={set} />
          <FieldGroup className="min-h-0 gap-4 overflow-y-auto border-l pr-2 pl-5">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="advanced-query">关键词</FieldLabel>
              <Input
                id="advanced-query"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8"
                placeholder="番号、演员、标题或路径"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              {(["year", "minutes"] as const).map((key) => {
                const label = key === "year" ? "发行年份" : "时长（分钟）";
                return (
                  <Field
                    key={key}
                    className="gap-1.5"
                    data-invalid={!!error && error.startsWith(key === "year" ? "年份" : "时长")}
                  >
                    <FieldLabel htmlFor={key + "Min"}>{label}</FieldLabel>
                    <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      {(["Min", "Max"] as const).map((bound, i) => {
                        const k = (key + bound) as
                          "yearMin" | "yearMax" | "minutesMin" | "minutesMax";
                        return (
                          <Input
                            key={k}
                            id={k}
                            className="h-8 min-w-0 text-foreground"
                            aria-label={label + (i ? "上限" : "下限")}
                            placeholder={i ? "至" : "从"}
                            aria-invalid={
                              !!error && error.startsWith(key === "year" ? "年份" : "时长")
                            }
                            inputMode="numeric"
                            maxLength={5}
                            value={draft[k]}
                            onChange={(e) => set({ ...draft, [k]: e.target.value })}
                          />
                        );
                      })}
                    </div>
                  </Field>
                );
              })}
            </div>
            {error && <FieldError>{error}</FieldError>}
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <OptionField
                name="多选演员或类别时"
                value={draft.match}
                options={{ all: "全部符合", any: "任一符合" }}
                onChange={(match) => set({ ...draft, match })}
              />
              <OptionField
                name="封面"
                options={COVER_OPTIONS}
                value={draft.cover}
                onChange={(cover) => set({ ...draft, cover })}
              />
              <OptionField
                name="资料"
                options={DATA_OPTIONS}
                value={draft.data}
                onChange={(data) => set({ ...draft, data })}
              />
              <OptionField
                name="文件"
                options={FILE_OPTIONS}
                value={draft.files}
                onChange={(files) => set({ ...draft, files })}
              />
            </div>
            <div className="flex flex-wrap gap-1.5 empty:hidden">
              {scope.kind !== "all" && (
                <Button
                  size="xs"
                  variant="secondary"
                  className="max-w-full"
                  onClick={() => setScope(ALL)}
                >
                  <span className="truncate">当前页 · {scope.value}</span>
                  <X strokeWidth={1.5} aria-hidden />
                </Button>
              )}
              {FACETS.flatMap((k) =>
                (["include", "exclude"] as const).flatMap((mode) =>
                  draft[mode][k].map((value) => (
                    <Button
                      key={mode + k + value}
                      variant="outline"
                      size="xs"
                      className="max-w-full"
                      onClick={() => set(toggleFacet(draft, mode, k, value))}
                    >
                      <span className="truncate">
                        {mode === "exclude" ? "排除" : GROUP_LABELS[k]} · {value}
                      </span>
                      <X strokeWidth={1.5} aria-hidden />
                    </Button>
                  )),
                ),
              )}
            </div>
          </FieldGroup>
        </div>
        <DialogFooter className="items-center">
          <Button variant="ghost" className="mr-auto" disabled={busy} onClick={reset}>
            重置条件
          </Button>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button disabled={!!error || busy} onClick={() => void apply()}>
            {busy && <Spinner strokeWidth={1.5} aria-hidden />}应用筛选
            {filterSize(draft) > 0 ? " · " + filterSize(draft) : ""}
          </Button>
        </DialogFooter>
        <AnimatePresence>
          {pending && (
            <ConfirmAction
              title={pending === "delete" ? "删除筛选方案？" : "覆盖原有方案？"}
              confirm={pending === "delete" ? "删除方案" : "覆盖方案"}
              description={
                "仅影响当前影片库的方案「" + (pending === "delete" ? chosen : name.trim()) + "」。"
              }
              finalFocus={() => (removePreset.current?.disabled ? presetName.current : null)}
              onClose={() => setPending(null)}
              onConfirm={() => void update(pending === "delete")}
              danger
              busy={busy}
            />
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}
