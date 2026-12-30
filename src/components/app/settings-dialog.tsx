import { AnimatePresence } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Archive, FileText, Globe, Palette, RadioTower, Save, ShieldCheck } from "lucide-react";
import { Tabs, TabsContent, TabsList } from "@/components/ui/tabs";
import { LensSwitch, Segments } from "@/components/ui/LensControls";
import { useAppearance } from "@/hooks/use-motion-mode";
import { BackupsDialog } from "./StoragePanel";
import { DEFAULT_SETTINGS } from "@/lib/preferences";
import { Field, FieldLabel, FieldGroup, FieldDescription } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import type { MaterialMode, MotionMode, ScrapeSource, UiSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

type SettingsDialogProps = {
  open: boolean;
  busy: boolean;
  settings: UiSettings;
  logPath: string | null;
  material: MaterialMode;
  onMaterialChange: (value: MaterialMode) => void;
  onOpenChange: (open: boolean) => void;
  onSave: (values: Partial<UiSettings>) => Promise<boolean>;
  onVerify: (values: Partial<UiSettings>) => Promise<void>;
  onRequestReset: () => void;
  onOpenLogFolder: () => void;
};

type Draft = {
  source: ScrapeSource;
  bases: Record<ScrapeSource, string>;
  proxy: string;
  cacheDays: string;
  delayMs: string;
  timeoutSecs: string;
  motionMode: MotionMode;
  ambient: boolean;
  remember: boolean;
};

function draftFrom(settings: UiSettings): Draft {
  return {
    source: settings.scrape_source,
    bases: {
      javbus: settings.scrape_base_javbus,
      javlibrary: settings.scrape_base_javlibrary,
      javdb: settings.scrape_base_javdb,
      jav321: settings.scrape_base_jav321,
    },
    proxy: settings.scrape_proxy,
    cacheDays: String(settings.scrape_cache_days),
    delayMs: String(settings.scrape_delay_ms),
    timeoutSecs: String(settings.scrape_timeout_secs),
    motionMode: settings.motion_mode,
    ambient: settings.ambient_color,
    remember: settings.remember_sidebar,
  };
}

const SOURCES: Array<{ value: ScrapeSource; label: string; hint: string }> = [
  {
    value: "javbus",
    label: "JavBus",
    hint: "搜索全部磁链状态的作品，同番号多作品时由你选择。",
  },
  {
    value: "javdb",
    label: "JavDB",
    hint: "按完整番号查找公开作品。多个结果需手动选择，部分内容需要登录。",
  },
  {
    value: "jav321",
    label: "Jav321",
    hint: "按番号查询日文资料，详情页必须与当前番号相符。",
  },
  {
    value: "javlibrary",
    label: "JavLibrary",
    hint: "需要先通过 Cloudflare 人机验证，未验证时不会批量空跑。",
  },
];

const MOTION_OPTIONS: Array<{
  value: MotionMode;
  label: string;
  hint: string;
}> = [
  {
    value: "system",
    label: "跟随系统",
    hint: "按 Windows 的动画效果自动调整。",
  },
  {
    value: "full",
    label: "正常动效",
    hint: "启用页面和面板过渡。玻璃控件仍遵循 Windows 的减少动效偏好。",
  },
  {
    value: "reduced",
    label: "减少动效",
    hint: "关闭移动和缩放过渡，保留操作反馈。",
  },
];

const materials = [
  { value: "liquid", label: "液态玻璃", hint: "透过面板看到柔和的背景色，控件随操作产生折射。" },
  { value: "solid", label: "实色", hint: "使用不透明的石墨色面板，关闭模糊和折射。" },
] as const;
const materialChoices = materials.map(({ value, label }) => ({ value, label }));

function formatStamp(seconds: number): string {
  const date = new Date(seconds * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function SettingsDialog({
  open,
  busy,
  settings,
  logPath,
  material,
  onMaterialChange,
  onOpenChange,
  onSave,
  onVerify,
  onRequestReset,
  onOpenLogFolder,
}: SettingsDialogProps) {
  const appearance = useAppearance();
  const [tab, setTab] = useState("appearance");
  const [backups, setBackups] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(settings));
  const verified = settings.scrape_verified_javlibrary;

  const wasOpen = useRef(false);
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const disabled = busy || submitting;
  useEffect(() => {
    // Credential refreshes must not overwrite a form the user is editing.
    if (open && !wasOpen.current) {
      setDraft(draftFrom(settings));
    }
    wasOpen.current = open;
  }, [open, settings]);

  const number = (value: string, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.round(parsed) : fallback;
  };

  const selectSource = (source: ScrapeSource) => {
    if (disabled) {
      return;
    }
    setDraft((current) => ({ ...current, source }));
  };

  const valuesFromDraft = (): Partial<UiSettings> => ({
    scrape_source: draft.source,
    scrape_base_javbus: draft.bases.javbus.trim(),
    scrape_base_javlibrary: draft.bases.javlibrary.trim(),
    scrape_base_javdb: draft.bases.javdb.trim(),
    scrape_base_jav321: draft.bases.jav321.trim(),
    scrape_proxy: draft.proxy.trim(),
    scrape_cache_days: number(draft.cacheDays, settings.scrape_cache_days),
    scrape_delay_ms: number(draft.delayMs, settings.scrape_delay_ms),
    scrape_timeout_secs: number(draft.timeoutSecs, settings.scrape_timeout_secs),
    motion_mode: draft.motionMode,
    material_mode: material,
    ambient_color: draft.ambient,
    remember_sidebar: draft.remember,
    sidebar_collapsed: draft.remember && settings.sidebar_collapsed,
  });
  const submit = async (verify: boolean) => {
    if (submittingRef.current || busy) {
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const values = valuesFromDraft();
      if (verify) {
        selectSource("javlibrary");
        await onVerify({ ...values, scrape_source: "javlibrary" });
      } else if (await onSave(values)) {
        onOpenChange(false);
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      workspace="preferences"
      open={open}
      onOpenChange={(next) => {
        if (!submittingRef.current) onOpenChange(next);
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        showCloseButton={!submitting}
        className="settings-dialog overflow-hidden p-0 sm:max-w-[min(780px,94vw)]"
      >
        <div className="flex h-[min(558px,calc(100dvh-2.25rem))] min-h-0 flex-col">
          <DialogHeader className="shrink-0 px-6 pt-5 pb-3">
            <DialogTitle>
              设置 <span className="app-version">Vaultra v{__APP_VERSION__}</span>
            </DialogTitle>
          </DialogHeader>
          <Tabs value={tab} onValueChange={setTab} className="min-h-0 flex-1 gap-0">
            <TabsList
              aria-label="设置分组"
              className="settings-tabs"
              value={tab}
              items={[
                {
                  value: "appearance",
                  label: (
                    <>
                      <Palette aria-hidden />
                      外观与动效
                    </>
                  ),
                },
                {
                  value: "sources",
                  label: (
                    <>
                      <RadioTower aria-hidden />
                      刮削来源
                    </>
                  ),
                },
                {
                  value: "network",
                  label: (
                    <>
                      <Globe aria-hidden />
                      网络与缓存
                    </>
                  ),
                },
                {
                  value: "data",
                  label: (
                    <>
                      <FileText aria-hidden />
                      数据与日志
                    </>
                  ),
                },
              ]}
            />
            <TabsContent value="appearance" className="settings-pane">
              <section className="preference">
                <div>
                  <h3>界面材质</h3>
                  <p>{materials.find((item) => item.value === material)?.hint}</p>
                </div>
                <div inert={disabled}>
                  <Segments
                    className="material-options"
                    stable
                    label="界面材质"
                    value={material}
                    options={materialChoices}
                    onChange={(value) => onMaterialChange(value as MaterialMode)}
                  />
                </div>
              </section>
              {appearance.material !== material && (
                <p role="status" className="mb-2 text-xs text-warning">
                  当前系统显示偏好或设备不支持折射，已暂时使用实色。
                </p>
              )}
              <section className="preference">
                <div className="flex min-w-0 flex-col gap-1">
                  <Label className="text-sm font-semibold" htmlFor="motion-mode">
                    动效
                  </Label>
                  <p
                    className="text-xs leading-relaxed text-muted-foreground"
                    id="motion-mode-hint"
                  >
                    {MOTION_OPTIONS.find((option) => option.value === draft.motionMode)?.hint ??
                      MOTION_OPTIONS[0].hint}
                  </p>
                </div>
                <Select
                  disabled={disabled}
                  value={draft.motionMode}
                  onValueChange={(value) =>
                    setDraft((current) => ({
                      ...current,
                      motionMode: value as MotionMode,
                    }))
                  }
                >
                  <SelectTrigger
                    aria-describedby="motion-mode-hint"
                    className="w-full shrink-0 sm:w-36"
                    id="motion-mode"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end" position="popper">
                    <SelectGroup>
                      {MOTION_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </section>
              <section className="preference">
                <div>
                  <h3>详情页动态环境色</h3>
                  <p>从当前封面取色，只调整详情页顶部背景。</p>
                </div>
                <LensSwitch
                  label="详情页动态环境色"
                  checked={draft.ambient}
                  disabled={disabled}
                  onChange={(ambient) => setDraft({ ...draft, ambient })}
                />
              </section>
              <section className="preference">
                <div>
                  <h3>记住侧栏状态</h3>
                  <p>下次启动时保留侧栏的展开或收起状态。</p>
                </div>
                <LensSwitch
                  label="记住侧栏状态"
                  checked={draft.remember}
                  disabled={disabled}
                  onChange={(remember) => setDraft({ ...draft, remember })}
                />
              </section>
            </TabsContent>
            <TabsContent value="sources" className="settings-pane">
              <section className="flex min-w-0 flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm font-medium">刮削来源</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    每次只使用所选来源。更改域名后请保存，留空可恢复默认地址。
                  </p>
                </div>

                <RadioGroup
                  aria-label="刮削来源"
                  disabled={disabled}
                  className="gap-0 divide-y"
                  value={draft.source}
                  onValueChange={(value) => {
                    if (value) {
                      selectSource(value as ScrapeSource);
                    }
                  }}
                >
                  {SOURCES.map((source) => {
                    const selected = draft.source === source.value;
                    const key = ("scrape_base_" + source.value) as `scrape_base_${ScrapeSource}`;
                    return (
                      <FieldGroup className="gap-3 py-3" key={source.value}>
                        <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] items-center gap-6">
                          <Field orientation="horizontal" className="items-start">
                            <RadioGroupItem
                              id={"scrape-source-" + source.value}
                              value={source.value}
                              className="mt-0.5"
                            />
                            <div className="grid gap-1">
                              <FieldLabel
                                className={cn(
                                  "cursor-pointer font-semibold",
                                  selected && "text-primary",
                                )}
                                htmlFor={"scrape-source-" + source.value}
                              >
                                {source.label}
                              </FieldLabel>
                              <FieldDescription className="text-xs leading-relaxed">
                                {source.hint}
                              </FieldDescription>
                            </div>
                          </Field>
                          <Field className="gap-1.5">
                            <FieldLabel className="sr-only" htmlFor={"scrape-base-" + source.value}>
                              {source.label} 域名
                            </FieldLabel>
                            <Input
                              disabled={disabled}
                              id={"scrape-base-" + source.value}
                              className="h-8"
                              placeholder={DEFAULT_SETTINGS[key]}
                              value={draft.bases[source.value]}
                              onChange={(event) => {
                                const url = event.target.value;
                                setDraft((prev) => ({
                                  ...prev,
                                  bases: { ...prev.bases, [source.value]: url },
                                }));
                              }}
                            />
                          </Field>
                        </div>
                        {source.value === "javlibrary" && (
                          <div className="flex items-center gap-2 pl-7 text-xs">
                            <ShieldCheck
                              className={cn(
                                "size-4",
                                verified ? "text-primary" : "text-muted-foreground",
                              )}
                              strokeWidth={1.5}
                              aria-hidden
                            />
                            <span>Cloudflare 验证</span>
                            <span className="text-muted-foreground">
                              {verified
                                ? "已验证 · " + formatStamp(settings.scrape_cookie_javlibrary_at)
                                : "未验证"}
                            </span>
                            <Button
                              variant={verified ? "outline" : "default"}
                              className="ml-auto"
                              disabled={disabled}
                              size="xs"
                              onClick={() => void submit(true)}
                            >
                              {verified ? "重置并验证" : "验证"}
                            </Button>
                          </div>
                        )}
                      </FieldGroup>
                    );
                  })}
                </RadioGroup>
              </section>
            </TabsContent>
            <TabsContent value="network" className="settings-pane">
              <section className="setting-section">
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm font-semibold">网络</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    留空时跟随 Windows 系统代理。
                  </p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs" htmlFor="scrape-proxy">
                    代理服务器
                  </Label>
                  <Input
                    disabled={disabled}
                    id="scrape-proxy"
                    placeholder="http://127.0.0.1:10878 或 socks5://127.0.0.1:1080"
                    value={draft.proxy}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        proxy: event.target.value,
                      }))
                    }
                  />
                </div>
              </section>

              <section className="setting-section">
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm font-semibold">抓取节奏</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    批量刮削按此节奏请求，并优先复用缓存。
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="flex flex-col gap-1.5">
                    <Label className="text-xs" htmlFor="scrape-cache">
                      缓存天数
                    </Label>
                    <Input
                      disabled={disabled}
                      id="scrape-cache"
                      inputMode="numeric"
                      value={draft.cacheDays}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          cacheDays: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label className="text-xs" htmlFor="scrape-delay">
                      请求间隔（毫秒）
                    </Label>
                    <Input
                      disabled={disabled}
                      id="scrape-delay"
                      inputMode="numeric"
                      value={draft.delayMs}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          delayMs: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label className="text-xs" htmlFor="scrape-timeout">
                      超时（秒）
                    </Label>
                    <Input
                      disabled={disabled}
                      id="scrape-timeout"
                      inputMode="numeric"
                      value={draft.timeoutSecs}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          timeoutSecs: event.target.value,
                        }))
                      }
                    />
                  </div>
                </div>
              </section>
            </TabsContent>
            <TabsContent value="data" className="settings-pane">
              <section className="setting-section">
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm font-semibold">重置刮削状态</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    清除验证凭证、缓存和浏览器数据。影片记录、封面与视频文件不受影响。
                  </p>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground">
                    {verified ? "当前已保存验证凭证" : "当前没有保存的验证凭证"}
                  </span>
                  <Button
                    disabled={disabled}
                    size="xs"
                    type="button"
                    variant="outline"
                    className="border-destructive/40 text-destructive hover:text-destructive"
                    onClick={onRequestReset}
                  >
                    重置
                  </Button>
                </div>
              </section>

              <section className="setting-section">
                <h3 className="text-sm font-semibold">日志</h3>
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 break-all select-text text-xs text-muted-foreground">
                    {logPath ?? "日志未启用"}
                  </span>
                  <Button size="xs" variant="ghost" onClick={onOpenLogFolder}>
                    打开
                  </Button>
                </div>
              </section>
            </TabsContent>
          </Tabs>
          <DialogFooter className="shrink-0 px-6 py-4">
            <Button
              disabled={disabled}
              className="mr-auto"
              variant="outline"
              onClick={() => setBackups(true)}
            >
              <Archive data-icon="inline-start" strokeWidth={1.5} aria-hidden />
              备份与恢复
            </Button>
            <Button
              disabled={disabled}
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button disabled={disabled} type="button" onClick={() => void submit(false)}>
              <Save strokeWidth={1.5} data-icon="inline-start" aria-hidden />
              {submitting ? "处理中…" : "保存设置"}
            </Button>
          </DialogFooter>
        </div>
        <AnimatePresence>
          {backups && <BackupsDialog onClose={() => setBackups(false)} disabled={disabled} />}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}
