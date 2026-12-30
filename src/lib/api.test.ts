/// <reference types="node" />
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { api, scrapeFailure } from "./api";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn().mockResolvedValue(null) }));

const root = resolve("src-tauri", "src");
const lib = readFileSync(resolve(root, "lib.rs"), "utf8");
const registered = new Set(
  lib
    .match(/generate_handler!\[([\s\S]*?)\]/)?.[1]
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean),
);
const args = new Map<string, string[]>();
for (const name of readdirSync(resolve(root, "commands")).filter((name) => name.endsWith(".rs"))) {
  const source = readFileSync(resolve(root, "commands", name), "utf8");
  for (const m of source.matchAll(
    /#\[tauri::command\]\s+pub\(crate\)\s+(?:async\s+)?fn\s+(\w+)\s*\(([\s\S]*?)\)\s*(?:->|\{)/g,
  )) {
    const keys = Array.from(m[2].matchAll(/(?:^|,)\s*(\w+)\s*:\s*([^,]+)/g))
      .filter((a) => !/tauri::(AppHandle|WebviewWindow|Window)/.test(a[2]))
      .map((a) => a[1].replace(/_(\w)/g, (_, c: string) => c.toUpperCase()))
      .sort();
    args.set(m[1], keys);
  }
}

describe("Tauri command contract", () => {
  it("registers every wrapper and supplies every camelCase parameter", async () => {
    const calls = new Set<string>();
    for (const method of Object.values(api)) {
      const run = method as (...args: unknown[]) => Promise<unknown>;
      await run(...Array.from({ length: 6 }, () => ({})));
      const receivedCalls = vi.mocked(invoke).mock.calls;
      const [name, received] = receivedCalls[receivedCalls.length - 1];
      expect(registered.has(name), name).toBe(true);
      expect(Object.keys(received ?? {}).sort(), name).toEqual(args.get(name));
      calls.add(name);
    }
    expect(calls).toEqual(registered);
    expect(new Set(args.keys())).toEqual(registered);
  });
  it("encodes appearance switches consistently for single and atomic settings writes", async () => {
    await api.setUiSetting("sidebar_collapsed", true);
    expect(invoke).toHaveBeenLastCalledWith("set_ui_setting", {
      key: "sidebar_collapsed",
      value: "1",
    });
    await api.setUiSettings({
      ambient_color: false,
      remember_sidebar: true,
      material_mode: "solid",
    });
    expect(invoke).toHaveBeenLastCalledWith("set_ui_settings", {
      values: { ambient_color: "0", remember_sidebar: "1", material_mode: "solid" },
    });
  });
  it("preserves actionable verification failures", () => {
    expect(scrapeFailure({ message: "验证", needs_verification: true })).toMatchObject({
      needs_verification: true,
    });
    expect(scrapeFailure("普通错误")).toEqual({ message: "普通错误", needs_verification: false });
  });
});
