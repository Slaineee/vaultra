import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api";
import { DEFAULT_RULES } from "@/lib/preferences";
import { VIDEO_EXTENSIONS } from "@/lib/pickers";
import { useResource } from "@/hooks/use-resource";
import type { ScanRules } from "@/lib/types";
import { Reading, ReadError } from "./ActionFeedback";

function list(raw: string) {
  return Array.from(
    new Set(
      raw
        .split(/[,，、\n]/)
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  );
}
type Props = { libraryId: number; busy: boolean; onBusy: (v: boolean) => void };
export function ScanRulesPanel(props: Props) {
  const saved = useResource(props.libraryId, () => api.scanRules(props.libraryId));
  return saved.error ? (
    <ReadError message={saved.error} retry={saved.reload} />
  ) : saved.data ? (
    <RuleFields {...props} initial={saved.data} />
  ) : (
    <Reading />
  );
}
function RuleFields({ libraryId, busy, onBusy, initial }: Props & { initial: ScanRules }) {
  const [rules, set] = useState(initial);
  const [folders, setFolders] = useState(initial.excludeFolders.join("，"));
  const [keywords, setKeywords] = useState(initial.excludeKeywords.join("，"));
  const [sample, setSample] = useState("");
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const resetOutput = () => {
    setResult("");
    setError("");
  };
  const submit = async (preview: boolean) => {
    const value = { ...rules, excludeFolders: list(folders), excludeKeywords: list(keywords) };
    onBusy(true);
    resetOutput();
    try {
      if (preview) {
        setResult(await api.previewScanRule(value, sample));
        return;
      }
      await api.setScanRules(libraryId, value);
      toast.success("规则已保存，下次扫描生效");
    } catch (cause) {
      setError(String(cause));
    } finally {
      onBusy(false);
    }
  };
  return (
    <div className="flex h-full flex-col">
      <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-6 overflow-y-auto py-5 pr-2">
        <FieldGroup className="gap-5">
          <FieldSet className="gap-2">
            <FieldLegend variant="label">文件格式</FieldLegend>
            <div className="grid grid-cols-3 gap-x-2 gap-y-3">
              {VIDEO_EXTENSIONS.map((ext) => (
                <Field orientation="horizontal" key={ext} className="gap-2">
                  <Checkbox
                    id={"scan-" + ext}
                    checked={rules.extensions.includes(ext)}
                    onCheckedChange={(v) => {
                      resetOutput();
                      set({
                        ...rules,
                        extensions:
                          v === true
                            ? [...rules.extensions, ext]
                            : rules.extensions.filter((k) => k !== ext),
                      });
                    }}
                  />
                  <FieldLabel htmlFor={"scan-" + ext}>{ext.toUpperCase()}</FieldLabel>
                </Field>
              ))}
            </div>
            <FieldDescription className="pt-1 text-xs">
              不勾选时扫描全部支持的格式。
            </FieldDescription>
          </FieldSet>
          <Field className="gap-2">
            <FieldLabel htmlFor="skip-folders">排除目录名</FieldLabel>
            <Input
              id="skip-folders"
              value={folders}
              placeholder="例如 extras，sample"
              onChange={(e) => {
                resetOutput();
                setFolders(e.target.value);
              }}
            />
          </Field>
          <Field className="gap-2">
            <FieldLabel htmlFor="skip-words">排除文件名关键词</FieldLabel>
            <Input
              id="skip-words"
              value={keywords}
              placeholder="例如 预告，花絮"
              onChange={(e) => {
                resetOutput();
                setKeywords(e.target.value);
              }}
            />
            <FieldDescription className="text-xs">
              多个值用逗号分隔，忽略大小写。手动添加视频时跳过排除规则。
            </FieldDescription>
          </Field>
        </FieldGroup>
        <FieldGroup className="gap-5">
          <Field className="gap-2" data-invalid={!!error && error.includes("表达式")}>
            <FieldLabel htmlFor="scan-pattern">自定义番号正则表达式</FieldLabel>
            <Input
              id="scan-pattern"
              value={rules.pattern}
              spellCheck={false}
              aria-invalid={!!error && error.includes("表达式")}
              placeholder="例如 clip_([A-Z]+-[0-9]+)"
              onChange={(e) => {
                resetOutput();
                set({ ...rules, pattern: e.target.value });
              }}
            />
            <FieldDescription className="text-xs">
              取第一组括号匹配到的完整番号。留空或未匹配时使用内置规则。
            </FieldDescription>
          </Field>
          <Field orientation="horizontal">
            <Checkbox
              id="scan-parent"
              checked={rules.useParent}
              onCheckedChange={(v) => {
                resetOutput();
                set({ ...rules, useParent: v === true });
              }}
            />
            <FieldLabel htmlFor="scan-parent">文件名未识别时尝试上级目录名</FieldLabel>
          </Field>
          <Field className="gap-2">
            <FieldLabel htmlFor="scan-example">试用规则</FieldLabel>
            <div className="flex gap-2">
              <Input
                id="scan-example"
                value={sample}
                placeholder="输入文件名或相对路径"
                onChange={(e) => {
                  resetOutput();
                  setSample(e.target.value);
                }}
              />
              <Button
                variant="secondary"
                disabled={!sample.trim() || busy}
                onClick={() => void submit(true)}
              >
                预览
              </Button>
            </div>
            <FieldDescription className="text-xs">
              只解析示例文本。已关联的影片和手动选择将保留。
            </FieldDescription>
            {result && (
              <p role="status" className="break-all text-primary">
                {result}
              </p>
            )}
          </Field>
          {error && <FieldError className="whitespace-pre-wrap break-all">{error}</FieldError>}
        </FieldGroup>
      </div>
      <div className="flex justify-end gap-2 border-t py-3">
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => {
            resetOutput();
            set(DEFAULT_RULES);
            setFolders("");
            setKeywords("");
          }}
        >
          恢复默认值
        </Button>
        <Button disabled={busy} onClick={() => void submit(false)}>
          {busy && <Spinner strokeWidth={1.5} aria-hidden />}保存规则
        </Button>
      </div>
    </div>
  );
}
