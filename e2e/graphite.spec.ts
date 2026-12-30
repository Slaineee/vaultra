import { expect, test, type Locator, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const radio = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
const first = (page: Page) => button(page, "打开 ABP-901 详情");
const menu = (page: Page, name: string) => page.getByRole("menuitem", { name, exact: true });
const search = (page: Page) => page.getByRole("searchbox", { name: /搜索番号/ });
const settings = (page: Page) => button(page, "设置").click();
const save = async (page: Page) => {
  await button(page, "保存设置").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
};
const exit = async (page: Page) => {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
};
async function waitForShell(page: Page) {
  // Native startup has the same gate. Wait for preferences, the database
  // and the initial library before starting the per-control assertions.
  await page.locator('.app-foundation[aria-busy="false"]').waitFor();
}
async function start(page: Page) {
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto("/");
  await waitForShell(page);
  await expect(first(page)).toBeVisible();
}

const drawTimeout = { timeout: 15_000 };

async function startLiquid(page: Page) {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await start(page);
  await expect(page.locator("html")).toHaveAttribute("data-material", "liquid");
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "false");
  await checkMaterial(page.locator(".library-search > [data-glass-host]"));
}

async function review(page: Page, name: string) {
  if (!process.env.VAULTRA_REVIEW) return;
  await page.screenshot({ path: ".impeccable/review/liquid-" + name + ".png" });
}

async function checkMaterial(host: Locator, mode: string = "liquid") {
  await expect(host).toBeVisible();
  const canvas = host.locator(":scope > canvas");
  if (mode === "solid") {
    await expect(canvas).toHaveCount(0);
    await expect(host).not.toHaveAttribute("data-glass-ready");
    await expect(host).toHaveCSS("backdrop-filter", "none");
    return;
  }
  await expect(host).toHaveAttribute("data-glass-host");
  await expect(host).toHaveAttribute("data-glass-ready", "", drawTimeout);
  await expect(canvas).toBeVisible(drawTimeout);
  await expect(canvas).toHaveCSS("pointer-events", "none");
}

async function checkEdge(edge: Locator) {
  await expect(edge).toHaveCSS("pointer-events", "none");
  const passes = await edge.evaluate((el) =>
    ["::before", "::after"].map((part) => {
      const style = getComputedStyle(el, part);
      return [style.backdropFilter, style.maskImage];
    }),
  );
  for (const [filter, mask] of passes) {
    expect(filter).toContain("blur(");
    expect(mask).toContain("linear-gradient");
  }
  expect(passes[0][0]).not.toBe(passes[1][0]);
  await expect(edge).toHaveCSS("box-shadow", "none");
}

async function checkPanel(panel: Locator) {
  await checkMaterial(panel, "solid");
  await expect(panel).not.toHaveAttribute("data-glass-host");
  await expect(panel).toHaveCSS("background-color", "rgb(28, 28, 32)");
}

async function checkPills(controls: Locator) {
  await expect(controls.first()).toBeVisible();
  const square = await controls.evaluateAll((nodes) =>
    nodes
      .filter((node) => {
        const rect = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        const minimum = Math.min(rect.width, rect.height) / 2;
        return [
          style.borderTopLeftRadius,
          style.borderTopRightRadius,
          style.borderBottomLeftRadius,
          style.borderBottomRightRadius,
        ].some((radius) => parseFloat(radius) < minimum - 0.5);
      })
      .map((node) => node.getAttribute("aria-label") || node.textContent),
  );
  expect(square).toEqual([]);
}

async function ratio(page: Page, name: string) {
  await button(page, "视图设置").click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
  await expect(page.locator(".menu-surface[data-open]")).toHaveCount(0);
}

// GlassLens marks the host only after its first draw. Record the complete
// draw-to-rest cycle even if it is shorter than Playwright's polling interval.
async function checkTravel(track: Locator, targets: Locator[]) {
  const marker = track.locator("[data-glass-highlight]");
  const canvas = await track.locator(":scope > canvas").last().elementHandle();
  const cycles = await track.evaluateHandle((node) => {
    const state = {
      completed: 0,
      observer: new MutationObserver((changes) => {
        for (const change of changes) {
          if (change.oldValue === "" && !node.hasAttribute("data-glass-moving")) state.completed++;
        }
      }),
    };
    state.observer.observe(node, {
      attributeFilter: ["data-glass-moving"],
      attributeOldValue: true,
    });
    return state;
  });
  const x = () => marker.evaluate((node) => node.getBoundingClientRect().x);
  for (const [i, target] of targets.entries()) {
    const from = await x();
    await target.click();
    await expect(target.locator("[data-glass-highlight]")).toBeVisible();
    await expect.poll(() => cycles.evaluate((state) => state.completed), drawTimeout).toBe(i + 1);
    await expect(marker).toHaveCSS("opacity", "1");
    expect(Math.abs((await x()) - from)).toBeGreaterThan(10);
    expect(await canvas!.evaluate((node) => node.isConnected)).toBe(true);
  }
  await cycles.evaluate((state) => state.observer.disconnect());
  await cycles.dispose();
}

// Switch and RangeSlider render their springs directly into a small canvas.
// Compare actual pixels on successive frames, including a frame in transit.
async function checkAnimatedCanvas(canvas: Locator, act: () => Promise<void>) {
  await expect(canvas).toBeVisible(drawTimeout);
  await expect
    .poll(
      () =>
        canvas.evaluate(
          (node: HTMLCanvasElement) =>
            node.width > 1 &&
            node.height > 1 &&
            node
              .getContext("2d")!
              .getImageData(0, 0, node.width, node.height)
              .data.some((v) => v > 0),
        ),
      drawTimeout,
    )
    .toBe(true);
  const frames = await canvas.evaluateHandle((node) => {
    if (!(node instanceof HTMLCanvasElement)) throw new Error("Expected a control canvas");
    const seen = new Set<string>();
    const sample = () => {
      if (!node.isConnected) return;
      seen.add(node.toDataURL());
      if (seen.size < 3) requestAnimationFrame(sample);
    };
    sample();
    return seen;
  });
  await act();
  await expect.poll(() => frames.evaluate((seen) => seen.size), drawTimeout).toBeGreaterThan(2);
  await frames.dispose();
}

test("rail remembers collapse and permits pointer and Alt+Arrow reordering while folded", async ({
  page,
}) => {
  await start(page);
  const rail = page.locator("#navigation");
  const libraries = page.locator("[data-library-id]");
  const one = page.locator('[data-library-id="1"]');
  const two = page.locator('[data-library-id="2"]');
  await expect(page.locator(".app-titlebar .caption-buttons button")).toHaveCount(3);
  await expect(rail.getByRole("button", { name: "收起侧栏" })).toBeVisible();
  expect(await rail.evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(12);
  await expect(rail).toHaveCSS("width", "224px");
  await button(page, "收起侧栏").click();
  await expect(rail).toHaveCSS("width", "56px");
  await expect(rail.getByRole("button", { name: "展开侧栏" })).toBeInViewport();
  await page.reload();
  await waitForShell(page);
  await expect(rail).toHaveCSS("width", "56px");
  await expect(one).toBeVisible();
  await expect(one.locator(".library-monogram")).toContainText("本");
  await expect(two.locator(".library-monogram")).toContainText("移");
  await one.focus();
  await expect(one).toBeFocused();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(libraries.first()).toHaveAttribute("data-library-id", "2");
  const rect = await two.boundingBox();
  expect(rect).toBeTruthy();
  await page.mouse.move(rect!.x + 12, rect!.y + 12);
  await page.mouse.down();
  await page.mouse.move(rect!.x + 12, rect!.y + 60, { steps: 8 });
  await page.mouse.up();
  await expect(libraries.first()).toHaveAttribute("data-library-id", "1");
  await expect(one).toHaveAttribute("aria-current", "true");
  await two.click();
  await expect(page.getByRole("heading", { name: "移动硬盘库" })).toBeVisible();
  await expect(first(page)).toHaveCount(0);
  await one.click();
  await expect(first(page)).toBeVisible();
  await page.keyboard.press("Control+b");
  await expect(rail).toHaveCSS("width", "224px");
  await one.click({ button: "right" });
  await menu(page, "重命名").click();
  await expect(page.getByRole("dialog")).toContainText("重命名");
  await exit(page);
  await one.click({ button: "right" });
  await menu(page, "删除").click();
  const alert = page.getByRole("alertdialog");
  await expect(alert).toContainText("视频文件不会被删除");
  await expect(alert.getByRole("button", { name: "取消" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(alert).toHaveCount(0);
  await expect(one).toBeFocused();
  await expect(libraries).toHaveCount(2);
});

test("soft scroll edge covers both toolbar rows without a second glass surface", async ({
  page,
}) => {
  await startLiquid(page);
  const surface = page.locator(".toolbar-edge");
  await expect(surface.locator("canvas")).toHaveCount(0);
  const caption = page.locator(".app-titlebar .caption-buttons");
  await expect(surface).toHaveCount(1);
  await expect(surface).toHaveCSS("opacity", "0");
  await expect(surface).not.toHaveAttribute("data-glass-host");
  await checkMaterial(caption);
  await checkMaterial(page.locator(".library-search > [data-glass-host]"));
  await checkPills(caption.locator("button"));
  await expect(page.locator(".library-heading")).toHaveAttribute("data-tauri-drag-region");
  for (const name of ["最小化", "最大化", "关闭"]) {
    const button = caption.getByRole("button", { name, exact: true });
    await expect(button).toBeInViewport();
    await expect(button).not.toHaveAttribute("data-tauri-drag-region");
  }
  const geometry = await surface.evaluate((host) => {
    const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    const box = host.getBoundingClientRect();
    const nav = getComputedStyle(document.querySelector("#navigation")!, "::before");
    const outer = parseFloat(
      getComputedStyle(document.querySelector("#root")!).borderTopLeftRadius,
    );
    const inner = parseFloat(getComputedStyle(host).borderTopRightRadius);
    const aligned = [
      ".brand img",
      ".library-heading",
      ".library-search",
      ".add-trigger",
      ".caption-buttons",
    ]
      .map(rect)
      .map((r) => r.y + r.height / 2);
    return {
      offsets: [parseFloat(nav.left), parseFloat(nav.top)],
      edgeInsets: [box.top, innerWidth - box.right],
      outer,
      inner,
      nav: parseFloat(nav.borderTopLeftRadius),
      deviation: Math.max(...aligned) - Math.min(...aligned),
      coversControls: [".library-heading", ".caption-buttons", ".library-search", ".browse-tools"]
        .map(rect)
        .every(
          (r) =>
            r.top >= box.top &&
            r.bottom <= box.bottom &&
            r.left >= box.left &&
            r.right <= box.right,
        ),
    };
  });
  expect(geometry.inner).toBe(0);
  expect(geometry.edgeInsets).toEqual([0, 0]);
  for (const gap of geometry.offsets) expect(gap + geometry.nav).toBe(geometry.outer);
  expect(geometry.deviation).toBeLessThanOrEqual(1);
  expect(geometry.coversControls).toBe(true);

  const wall = page.locator(".collection-scroll");
  await expect(page.locator(".shell-toolbar [data-glass-host] [data-glass-host]")).toHaveCount(0);
  await wall.evaluate((node) => {
    node.scrollTop = 205;
  });
  await expect(surface).toHaveAttribute("data-scrolled", "true");
  await expect(surface).toHaveCSS("opacity", "1");
  await checkEdge(surface);
  await review(page, "scrolled");
  await page.keyboard.press("Control+k");
  await expect(search(page)).toBeFocused();
  await search(page).fill("ABP-901");
  await button(page, "清空搜索").click();
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue("");
  await wall.evaluate((node) => {
    node.scrollTop = 0;
  });
  await expect(surface).toHaveCSS("opacity", "0");
  await expect(first(page)).toBeInViewport();
});

test("search, IME composition, keyboard shortcuts and entity navigation stay scoped", async ({
  page,
}) => {
  await start(page);
  await page.keyboard.press("Control+k");
  await expect(search(page)).toBeFocused();
  await search(page).dispatchEvent("compositionstart");
  await search(page).fill("未确认输入");
  await expect(search(page)).toHaveValue("未确认输入");
  await expect(first(page)).toBeVisible();
  await search(page).fill("雨夜记录");
  await search(page).dispatchEvent("compositionend");
  await expect(first(page)).toHaveCount(0);
  await expect(button(page, "打开 ABP-902 详情")).toBeVisible();
  await button(page, "清空搜索").click();
  await expect(search(page)).toBeFocused();
  await expect(first(page)).toBeVisible();
  await search(page).fill("ABP-902.mp4");
  await expect(first(page)).toHaveCount(0);
  await page.keyboard.press("Control+k");
  await expect(search(page)).toBeFocused();
  expect(
    await search(page).evaluate((el: HTMLInputElement) => el.selectionEnd! - el.selectionStart!),
  ).toBe("ABP-902.mp4".length);
  await search(page).press("Escape");
  await expect(search(page)).toHaveValue("");
  await button(page, "演员").click();
  await page.keyboard.press("Control+b");
  await expect(page.locator("#navigation")).toHaveCSS("width", "224px");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /示例演员甲/ })
    .click();
  await expect(page.getByRole("heading", { name: "示例演员甲" })).toBeVisible();
  await expect(button(page, "演员")).toHaveAttribute("aria-current", "page");
  await expect(button(page, "打开 ABP-902 详情")).toHaveCount(0);
  await button(page, "返回本机影片库").click();
  for (const name of ["系列", "制作商", "发行商", "类别"]) {
    await button(page, name).click();
    await expect(page.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("查找名称")).toBeFocused();
    await exit(page);
    await expect(button(page, name)).toBeFocused();
  }
});

test("ratio, keyboard slider and list preferences persist independently", async ({ page }) => {
  await start(page);
  const slider = page.getByRole("slider", { name: "每行封面数量" });
  await slider.press("ArrowLeft");
  await expect(slider).toHaveValue("5");
  await expect(page.locator(".movie-line").first().locator("article")).toHaveCount(5);
  await ratio(page, "横版封面");
  await expect(slider).toHaveValue("3");
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("4");
  await expect(page.locator('[data-movie-id="4"] [data-cover-state="missing"]')).toBeVisible();
  await ratio(page, "竖版封面");
  await expect(slider).toHaveValue("5");
  await expect(page.locator('[data-movie-id="4"] img')).toHaveAttribute(
    "data-cover-state",
    "ready",
  );
  await radio(page, "网格视图").press("ArrowRight");
  await expect(radio(page, "列表视图")).toBeChecked();
  await expect(page.locator(".row-path").first()).toContainText("ABP-901.mp4");
  await page.reload();
  await waitForShell(page);
  await expect(radio(page, "列表视图")).toBeChecked();
  await button(page, "修改 ABP-901 信息").click();
  await expect(page.getByLabel("番号", { exact: true })).toHaveValue("ABP-901");
  await button(page, "取消").click();
  await exit(page);
  await radio(page, "网格视图").click();
  await expect(slider).toHaveValue("5");
  await ratio(page, "横版封面");
  await expect(slider).toHaveValue("4");
});

test("appearance persists and reduced motion keeps the controls usable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await start(page);
  const root = page.locator("html");
  const initialMode = await root.getAttribute("data-material");
  expect(["liquid", "solid"]).toContain(initialMode);
  await page.emulateMedia({ forcedColors: "active" });
  await expect(root).toHaveAttribute("data-material", "solid");
  await page.emulateMedia({ forcedColors: "none", reducedMotion: "no-preference" });
  await expect(root).toHaveAttribute("data-material", initialMode!);
  await settings(page);
  await expect(radio(page, "液态玻璃")).toBeChecked();
  await radio(page, "实色").click();
  await expect(root).toHaveAttribute("data-material", "solid");
  await expect(page.getByRole("dialog")).toHaveCSS("backdrop-filter", "none");
  await button(page, "取消").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(root).toHaveAttribute("data-material", initialMode!);
  await button(page, "收起侧栏").click();
  await settings(page);
  await expect(radio(page, "液态玻璃")).toBeChecked();
  await radio(page, "实色").click();
  await page.getByRole("switch", { name: "详情页动态环境色" }).click();
  await page.getByRole("switch", { name: "记住侧栏状态" }).click();
  await page.getByRole("combobox", { name: "动效" }).click();
  await page.getByRole("option", { name: "减少动效" }).click();
  await save(page);
  await page.reload();
  await waitForShell(page);
  await expect(first(page)).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-material", "solid");
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "true");
  await expect(button(page, "收起侧栏")).toBeVisible();
  await expect(page.getByRole("slider", { name: "每行封面数量" })).toBeVisible();
  await checkMaterial(page.locator(".column-slider"), "solid");
  await expect(page.locator(".column-slider canvas,.view-toggle canvas")).toHaveCount(0);
  await first(page).click({ button: "right" });
  await checkMaterial(page.locator(".context-surface"), "solid");
  await menu(page, "修改信息").click();
  await expect(page.getByLabel("标题", { exact: true })).toBeVisible();
  await button(page, "取消").click();
  await expect(page.locator(".detail-ambient")).toHaveAttribute("data-active", "false");
  await expect(page.locator(".cover-flight")).toHaveCount(0);
  await exit(page);
  await settings(page);
  await expect(radio(page, "实色")).toBeChecked();
  await expect(page.getByRole("switch", { name: "记住侧栏状态" })).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "详情页动态环境色" })).not.toBeChecked();
  await expect(page.getByRole("dialog")).toHaveCSS("backdrop-filter", "none");
  await expect(page.getByRole("dialog").getByRole("radio")).toHaveCount(2);
  await radio(page, "液态玻璃").click();
  await expect(root).toHaveAttribute("data-material", initialMode!);
  await save(page);
  await expect(root).toHaveAttribute("data-material", initialMode!);
  await button(page, "批量选择").click();
  await checkMaterial(page.locator(".selection-bar > [aria-label]"), initialMode!);
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "true");
  await expect(page.locator(".column-slider canvas")).toBeVisible(drawTimeout);
  await expect(page.locator(".selection-bar [data-glass-host] [data-glass-host]")).toHaveCount(0);
});

test("legacy frosted preferences map to solid and are saved in the two-mode format", async ({
  page,
}) => {
  const key = "vaultra.demo.settings";
  await start(page);
  await page.evaluate((key) => {
    localStorage.setItem(key, JSON.stringify({ material_mode: "frosted", ambient_color: false }));
  }, key);
  await page.reload();
  await waitForShell(page);
  await expect(first(page)).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-material", "solid");
  await settings(page);
  await expect(radio(page, "实色")).toBeChecked();
  await expect(radio(page, "磨砂玻璃")).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "详情页动态环境色" })).not.toBeChecked();
  await save(page);
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "{}"), key);
  expect(stored).toMatchObject({ material_mode: "solid", ambient_color: false });
});

test("GPU fallback and system contrast preserve keyboard interactions", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      options?: unknown,
    ) {
      return kind === "webgl2" ? null : Reflect.apply(original, this, [kind, options]);
    } as typeof original;
  });
  await start(page);
  await expect(page.locator("html")).toHaveAttribute("data-material", "liquid");
  await expect(page.locator(".shell-toolbar [data-glass-ready]")).toHaveCount(0);
  await expect(page.locator(".view-toggle")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "true");
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "no-preference" });
  await expect(page.locator("html")).toHaveAttribute("data-material", "solid");
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "false");
  await page.keyboard.press("Control+k");
  await expect(search(page)).toBeFocused();
  await radio(page, "网格视图").press("ArrowRight");
  await expect(radio(page, "列表视图")).toBeChecked();
  await page.emulateMedia({ forcedColors: "none" });
  await expect(page.locator("html")).toHaveAttribute("data-material", "liquid");
  await settings(page);
  await expect(radio(page, "液态玻璃")).toBeChecked();
  await expect(page.getByRole("dialog")).toHaveCSS("backdrop-filter", "none");
});

test("view, switches and dialog tabs animate every change with their own glass", async ({
  page,
}) => {
  await startLiquid(page);
  const list = radio(page, "列表视图");
  const grid = radio(page, "网格视图");
  await checkTravel(page.locator(".view-toggle"), [list, grid, list, grid]);
  await expect(grid).toBeChecked();
  await expect(first(page)).toBeVisible();

  const dialog = page.getByRole("dialog");
  const tab = (name: string) => dialog.getByRole("tab", { name, exact: true });
  await settings(page);
  await checkPanel(dialog);
  await checkTravel(dialog.getByRole("tablist"), [tab("网络与缓存"), tab("外观与动效")]);
  const toggle = dialog.getByRole("switch", { name: "详情页动态环境色" });
  const knob = toggle.locator("canvas");
  await expect(toggle).toBeChecked();
  await review(page, "settings");
  for (const checked of [false, true, false]) {
    await checkAnimatedCanvas(knob, () => toggle.click());
    await expect(toggle).toBeChecked({ checked });
  }
  await checkAnimatedCanvas(knob, () => toggle.press("Space"));
  await expect(toggle).toBeChecked();
  await exit(page);

  await button(page, "演员").click();
  await checkPanel(dialog);
  await checkTravel(dialog.getByRole("tablist"), [tab("类别"), tab("演员")]);
  // The glass canvas extends beyond the field for its shadow. Focusing
  // descendants must never pan the dialog into those extra pixels.
  const insets = await dialog.evaluate((panel) => {
    panel.scrollLeft = panel.scrollWidth;
    const bounds = panel.getBoundingClientRect();
    const header = panel.querySelector('[data-slot="dialog-header"]')!.getBoundingClientRect();
    return [panel.scrollLeft, header.left - bounds.left, bounds.right - header.right];
  });
  expect(insets[0]).toBe(0);
  expect(insets[1]).toBeGreaterThan(16);
  expect(insets[1]).toBeCloseTo(insets[2], 0);
  await review(page, "actors");
  const find = dialog.getByLabel("查找名称");
  await find.fill("甲");
  const actor = dialog.getByRole("button", { name: /示例演员乙/ });
  await expect(actor).toHaveCount(0);
  await button(page, "清空名称搜索").click();
  await expect(find).toBeFocused();
  await expect(actor).toBeVisible();
  await exit(page);
  await expect(button(page, "演员")).toBeFocused();
});

test("every popup reveals its list through glass on both the first and second opening", async ({
  page,
}) => {
  await startLiquid(page);
  const surface = page.locator("[data-open][data-glass-popup]");
  const reopen = async (trigger: Locator, name: string) => {
    await checkPills(trigger);
    await checkMaterial(trigger.locator("xpath=ancestor-or-self::*[@data-glass-host][1]"));
    for (let i = 0; i < 2; i++) {
      // The grow effect fades the list. The stretch effect staggers its items.
      // Neither may flash a fully painted list before the canvas is visible.
      const opening = await page.evaluateHandle(() => {
        const state = { animated: false, flash: false, settled: false };
        const sample = () => {
          const host = document.querySelector<HTMLElement>("[data-open][data-glass-popup]");
          if (host) {
            const canvas = host.querySelector<HTMLCanvasElement>(":scope > canvas");
            const list = host.querySelector("[data-glass-list], [role=listbox]");
            const item = host.querySelector(
              ':is([role^="menuitem"],[role="option"]):not([data-disabled])',
            );
            const drawn = !!canvas && canvas.clientWidth > 1 && canvas.clientHeight > 1;
            if (
              getComputedStyle(host).opacity !== "1" ||
              !canvas ||
              host.hasAttribute("data-glass-off")
            )
              state.flash = true;
            if (list && item) {
              const opacity =
                Number(getComputedStyle(list).opacity) * Number(getComputedStyle(item).opacity);
              if (opacity > 0 && !drawn) state.flash = true;
              if (opacity > 0 && opacity < 1) state.animated = true;
              if (opacity === 1 && !state.animated) state.flash = true;
              state.settled =
                opacity === 1 &&
                !host.hasAttribute("data-glass-arriving") &&
                Number(host.style.getPropertyValue("--glass-out")) === 1;
            }
          }
          if (!state.settled) requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
        return state;
      });
      await trigger.click();
      await expect(surface.locator(":scope > canvas")).toBeVisible(drawTimeout);
      await expect.poll(() => opening.evaluate((s) => s.settled), drawTimeout).toBe(true);
      expect(await opening.jsonValue()).toEqual({ animated: true, flash: false, settled: true });
      await opening.dispose();
      const corners = await surface.evaluate((host) => {
        const style = getComputedStyle(host);
        const row = host.querySelector('[role^="menuitem"], [role="option"]')!;
        return (
          parseFloat(style.borderRadius) -
          parseFloat(style.paddingLeft) -
          parseFloat(getComputedStyle(row).borderRadius)
        );
      });
      expect(Math.abs(corners)).toBeLessThanOrEqual(2);
      if (i === 0) await review(page, name);
      await page.keyboard.press("Escape");
      await expect(surface).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await expect(page.locator("[data-glass-popup][data-ending-style]")).toHaveCount(
        0,
        drawTimeout,
      );
    }
  };
  await reopen(button(page, "添加"), "add");
  await reopen(button(page, "更多操作"), "more");
  await reopen(button(page, "视图设置"), "ratio");
  await settings(page);
  await reopen(page.getByRole("combobox", { name: "动效" }), "motion");
  await exit(page);
});

test("keyboard menus confine shortcuts and return focus after confirming the cover ratio", async ({
  page,
}) => {
  await start(page);
  const trigger = button(page, "视图设置");
  await trigger.press("ArrowDown");
  const popup = page.locator(".menu-surface[data-open]");
  await expect(popup).toBeVisible();
  await expect(popup).toHaveAttribute("data-glass-popup");
  await page.keyboard.press("Control+k");
  await expect(search(page)).not.toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitemradio", { name: "横版封面" })).toHaveAttribute(
    "data-highlighted",
  );
  await page.keyboard.press("Enter");
  await expect(popup).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.getByRole("slider", { name: "每行封面数量" })).toHaveValue("3");
  await page.keyboard.press("Control+k");
  await expect(search(page)).toBeFocused();
});

test("hover keeps one stable play control and the detail sheet shares the same corner system", async ({
  page,
}) => {
  await startLiquid(page);
  const card = page.locator('[data-movie-id="1"]');
  const play = button(page, "播放 ABP-901");
  const actions = card.locator(".cover-actions");
  await expect(card.locator("img")).toHaveAttribute("data-cover-state", "ready");
  await expect(actions).toHaveCSS("opacity", "0");
  const original = await play.elementHandle();
  const frame = await first(page).boundingBox();
  for (let i = 0; i < 2; i++) {
    // A moving hit target can cause an enter/leave loop at the outer edge.
    // Track the entire fade and the handoff from the cover to the play icon.
    const probe = await play.evaluateHandle((node) => {
      const state = { running: true, opacity: 0, flicker: false };
      const sample = () => {
        if (!state.running) return;
        if (!node.isConnected) {
          state.flicker = true;
          return;
        }
        const opacity =
          Number(getComputedStyle(node.parentElement!).opacity) *
          Number(getComputedStyle(node).opacity);
        if (opacity < state.opacity - 0.01) state.flicker = true;
        state.opacity = opacity;
        requestAnimationFrame(sample);
      };
      sample();
      return state;
    });
    await first(page).hover({ position: { x: 1, y: frame!.height / 2 } });
    await expect(actions).toHaveCSS("opacity", "1");
    await play.hover();
    await expect(play).toHaveCSS("pointer-events", "auto");
    await checkPills(play);
    await checkMaterial(play);
    await expect(page.locator(".cover-card canvas")).toHaveCount(1);
    await first(page).hover();
    await expect(actions).toHaveCSS("opacity", "1");
    await expect.poll(() => probe.evaluate((state) => state.opacity)).toBe(1);
    expect(
      await probe.evaluate((state) => {
        state.running = false;
        return state.flicker;
      }),
    ).toBe(false);
    await probe.dispose();
    expect(await original!.evaluate((node) => node.isConnected)).toBe(true);
    expect(await first(page).boundingBox()).toEqual(frame);
    if (i === 0) {
      await review(page, "cover-hover");
      await page.mouse.move(0, 0);
      await expect(actions).toHaveCSS("opacity", "0");
      await expect(page.locator(".cover-card canvas")).toHaveCount(0);
    }
  }
  const overlayRadius = await page
    .locator("#navigation")
    .evaluate((node) => getComputedStyle(node, "::before").borderRadius);
  const coverRadius = await card
    .locator(".cover-frame")
    .evaluate((node) => getComputedStyle(node).borderRadius);
  await first(page).click();
  const detail = page.locator(".movie-detail");
  await expect(detail).toHaveCSS("border-radius", overlayRadius);
  await expect(detail.locator(".detail-poster")).toHaveCSS("border-radius", coverRadius);
  await expect(detail.getByRole("button", { name: "示例演员甲" })).toBeVisible();
  await expect(detail.locator("[data-slot=badge]")).toContainText("默认播放");
  await expect(detail.locator("[data-slot=sheet-close]")).toBeInViewport();
  await expect(page.locator(".cover-flight")).toHaveCount(0);
  await checkPills(
    detail.locator(
      ".entity-links button, .detail-actions button, [data-slot=badge], [data-slot=sheet-close]",
    ),
  );
  await checkMaterial(detail.getByRole("button", { name: "播放", exact: true }));
  for (const name of ["播放", "编辑资料", "影片操作"]) {
    const control = detail.getByRole("button", { name, exact: true });
    const body = await control.evaluate(
      (node) => node.closest("[data-glass-host]")?.getBoundingClientRect().height,
    );
    expect(body).toBeCloseTo(40, 0);
    await expect(control.locator("svg").first()).toBeVisible();
  }
  await review(page, "detail");
  const trigger = button(page, "影片操作");
  await trigger.click();
  await expect(menu(page, "打开位置")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".menu-surface[data-open]")).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(detail).toBeVisible();
  await checkPanel(detail);
  const scroller = detail.locator(".detail-scroll");
  const edge = detail.locator(".compact-heading .scroll-edge");
  await expect(edge).toHaveCSS("opacity", "0");
  await scroller.evaluate((node) => {
    const title = node.querySelector('[data-slot="sheet-title"]')!.getBoundingClientRect();
    node.scrollTop = Math.round(title.top - node.getBoundingClientRect().top + title.height / 2);
  });
  await expect(detail.locator("[data-slot=sheet-title]")).toBeInViewport();
  await expect(scroller).not.toHaveAttribute("data-scrolled");
  await scroller.evaluate((node) => {
    node.scrollTop = 162;
  });
  await expect(edge).toHaveCSS("opacity", "1");
  await expect(detail.locator("[data-slot=sheet-title]")).not.toBeInViewport();
  await checkEdge(edge);
  await expect(detail.locator(".compact-title")).toHaveCSS("border-bottom-width", "0px");
  await review(page, "detail-scrolled");
  await scroller.evaluate((node) => {
    node.scrollTop = 0;
  });
  await expect(edge).toHaveCSS("opacity", "0");
  await exit(page);
  await expect(first(page)).toBeFocused();
});

test("shared cover travels once, restores scroll and focus, and degrades on a missing image", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await start(page);
  const card = button(page, "打开 HEYZO-3120 详情");
  await page.locator(".collection-scroll").evaluate((el) => {
    el.scrollTop = 210;
  });
  const scroll = await page.locator(".collection-scroll").evaluate((el) => el.scrollTop);
  await expect(page.locator('[data-movie-id="7"] img')).toHaveAttribute(
    "data-cover-state",
    "ready",
  );
  await card.focus();
  await expect(button(page, "播放 HEYZO-3120")).toBeVisible();
  // Slow the real compositor timeline for observation even when three test
  // browsers share the GPU. The desktop smoke test uses normal playback speed.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 0.25 });
  await page.evaluate(() => {
    const startTime = performance.now();
    const frames = new Set<number>();
    let atMost = 0;
    const watch = () => {
      const copies = document.querySelectorAll(".cover-flight");
      atMost = Math.max(atMost, copies.length);
      if (copies[0]) frames.add(Math.round(copies[0].getBoundingClientRect().x));
      document.body.dataset.flightFrames = String(frames.size);
      document.body.dataset.maxCopies = String(atMost);
      if (frames.size < 6 && performance.now() - startTime < 3000) requestAnimationFrame(watch);
    };
    watch();
  });
  await card.press("Enter");
  await expect(page.locator(".detail-ambient")).toHaveAttribute("data-active", "true");
  await expect(page.locator("[data-flying],.cover-flight")).toHaveCount(0);
  await expect(page.locator("body")).toHaveAttribute("data-max-copies", "1");
  expect(Number(await page.locator("body").getAttribute("data-flight-frames"))).toBeGreaterThan(1);
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
  await cdp.detach();
  await exit(page);
  await expect(card).toBeFocused();
  await expect(page.locator(".collection-scroll")).toHaveJSProperty("scrollTop", scroll);
  await page.locator(".collection-scroll").evaluate((el) => {
    el.scrollTop = 0;
  });
  await button(page, "打开 FC2-PPV-4312001 详情").click();
  await expect(page.locator(".detail-poster")).toContainText("暂无封面");
  await expect(page.locator(".detail-ambient")).toHaveAttribute("data-active", "false");
  await expect(page.locator(".cover-flight")).toHaveCount(0);
  await exit(page);
});

test("dialog, context menu and nested confirmations return to the originating control", async ({
  page,
}) => {
  await start(page);
  const add = button(page, "新建影片库");
  await add.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("#library-name")).toBeFocused();
  await exit(page);
  await expect(add).toBeFocused();

  const library = page.locator('[data-library-id="1"]');
  await library.click({ button: "right" });
  await menu(page, "重命名").click();
  await expect(page.getByRole("dialog")).toContainText("重命名影片库");
  await expect(page.locator("#rename-library-name")).toBeFocused();
  await exit(page);
  await expect(library).toBeFocused();
  await first(page).focus();
  await page.keyboard.press("Shift+F10");
  await menu(page, "删除").click();
  const alert = page.getByRole("alertdialog");
  await expect(alert).toContainText("视频文件不会被删除");
  await expect(alert.getByRole("button", { name: "取消" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(alert).toHaveCount(0);
  await expect(first(page)).toBeFocused();

  await page.keyboard.press("Enter");
  const protection = page.getByRole("button", { name: /刮削保护/ });
  await protection.click();
  await expect(page.getByRole("dialog", { name: "刮削保护" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(protection).toBeFocused();
  await exit(page);
  await expect(first(page)).toBeFocused();
});

test("a short form keeps its fields on one glass pane and validates before submitting", async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await start(page);
  const library = page.locator('[data-library-id="1"]');
  await library.focus();
  await page.keyboard.press("Shift+F10");
  await menu(page, "重命名").click();
  const form = page.getByRole("dialog", { name: "重命名影片库" });
  await expect(form).toHaveAttribute("data-glass-host");
  await expect(form.locator("[data-glass-host]")).toHaveCount(0);
  const name = form.getByRole("textbox", { name: "名称" });
  await expect(name).toHaveValue("本机影片库");
  await name.fill("   ");
  await expect(button(page, "保存")).toBeDisabled();
  await name.fill("演示资料库");
  await name.press("Enter");
  await expect(form).toHaveCount(0);
  await expect(library).toBeFocused();
  await expect(library).toContainText("演示资料库");

  const add = button(page, "添加");
  await add.click();
  await menu(page, "手动输入路径…").click();
  await expect(page.locator("#manual-paths")).toBeFocused();
  await expect(page.getByRole("dialog").getByRole("button", { name: "添加" })).toBeDisabled();
  await exit(page);
  await expect(add).toBeFocused();
});

test("drag commits the final column count and a cancelled gesture restores it", async ({
  page,
}) => {
  await startLiquid(page);
  const slider = page.getByRole("slider", { name: "每行封面数量" });
  const control = page.locator(".column-slider");
  const track = control.locator('[data-slot="slider-track"]');
  const thumb = track.locator("canvas");
  await expect(thumb).toBeVisible(drawTimeout);
  // The native range lives inside the SDK thumb and is only one pixel wide.
  // Pointer gestures are captured by the track across the full control.
  const box = await control.boundingBox();
  const point = (t: number) =>
    page.mouse.move(box!.x + box!.width * t, box!.y + box!.height / 2, { steps: 6 });
  await expect(slider).toHaveValue("6");
  const min = Number(await slider.getAttribute("min"));
  const span = Number(await slider.getAttribute("max")) - min;
  await point((6 - min) / span);
  await checkAnimatedCanvas(thumb, () => page.mouse.down());
  await expect(page.locator(".column-tools")).toHaveCSS("outline-style", "none");
  await expect(control).toHaveCSS("outline-style", "none");
  await expect(track).toHaveCSS("outline-style", "none");
  await point((6.25 - min) / span);
  await expect(slider).toHaveValue("6");
  await checkAnimatedCanvas(thumb, () => point(0.78));
  const next = Number(await slider.inputValue());
  expect(next).toBeGreaterThan(6);
  await expect(slider).toHaveAttribute("aria-valuetext", String(next));
  await expect(page.locator(".column-tools output")).toHaveText(next + " 列");
  await expect(page.locator(".movie-line").first().locator("article")).toHaveCount(next);
  // Ignore the transparent margin reserved for the shader's soft shadow.
  const brightOutside = await thumb.evaluate((node: HTMLCanvasElement) => {
    const { width, height } = node;
    const pixels = node.getContext("2d")!.getImageData(0, 0, width, height).data;
    const rect = node.getBoundingClientRect();
    const track = node.parentElement!.getBoundingClientRect();
    for (let row = 0; row < height; row++) {
      const y = rect.top + ((row + 0.5) * rect.height) / height;
      if (y >= track.top - 1 && y <= track.bottom + 1) continue;
      for (let x = 0; x < width; x++) {
        const offset = (row * width + x) * 4;
        if (pixels[offset] > 170 && pixels[offset + 3] > 150) return true;
      }
    }
    return false;
  });
  expect(brightOutside).toBe(false);
  await review(page, "slider-held");
  const savedColumns = () =>
    page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("vaultra.demo.settings") || "{}").cover_columns_portrait,
    );
  // The mock bridge is asynchronous, just like the release IPC. Observe its
  // write, then create a new document to verify loading the persisted value.
  expect(await savedColumns()).not.toBe(next);
  await page.mouse.up();
  await expect(control).toHaveCSS("outline-style", "none");
  await expect.poll(savedColumns).toBe(next);
  await page.reload();
  await waitForShell(page);
  await expect(slider).toHaveValue(String(next));
  await slider.press("ArrowLeft");
  await expect(slider).toHaveValue(String(next - 1));
  await expect(control).toHaveCSS("outline-style", "solid");
  await expect.poll(savedColumns).toBe(next - 1);
  const fresh = await control.boundingBox();
  await page.mouse.move(fresh!.x + 8, fresh!.y + fresh!.height / 2);
  await page.mouse.down();
  await point(0.18);
  await expect(slider).not.toHaveValue(String(next - 1));
  await expect(control).toHaveCSS("outline-style", "none");
  await track.dispatchEvent("pointercancel", { pointerId: 1, pointerType: "mouse" });
  await page.mouse.up();
  await expect(slider).toHaveValue(String(next - 1));
  await expect(page.locator(".movie-line").first().locator("article")).toHaveCount(next - 1);
  expect(await savedColumns()).toBe(next - 1);
  await page.reload();
  await waitForShell(page);
  await expect(slider).toHaveValue(String(next - 1));
});

test("overwriting and deleting a named preset require confirmation and update the sidebar", async ({
  page,
}) => {
  await start(page);
  const preset = button(page, "年度清单");
  const filter = button(page, "组合筛选");
  const saved = page.getByRole("combobox", { name: "已保存的方案" });
  await filter.click();
  await page.getByLabel("发行年份下限").fill("2025");
  await page.getByLabel("方案名称").fill("年度清单");
  await button(page, "保存方案").click();
  await expect(saved).toContainText("年度清单");
  await page.getByLabel("发行年份下限").fill("2027");
  await button(page, "保存方案").click();
  await expect(page.getByRole("alertdialog", { name: /覆盖原有方案/ })).toContainText("年度清单");
  await button(page, "覆盖方案").click();
  await expect(page.getByRole("alertdialog", { name: /覆盖原有方案/ })).toHaveCount(0);
  await expect(button(page, "保存方案")).toBeFocused();
  await exit(page);
  await preset.click();
  await expect(preset).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("没有符合条件的影片")).toBeVisible();
  await button(page, "移除筛选 ≥ 2027 年").click();
  await expect(first(page)).toBeVisible();
  await filter.click();
  await saved.click();
  await page.getByRole("option", { name: "年度清单" }).click();
  await button(page, "删除方案").click();
  const confirm = page.getByRole("alertdialog", { name: /删除筛选方案/ });
  await expect(confirm).toContainText("年度清单");
  await confirm.getByRole("button", { name: "删除方案" }).click();
  await expect(saved).toContainText("暂无方案");
  await expect(confirm).toHaveCount(0);
  await expect(page.getByLabel("方案名称")).toBeFocused();
  await exit(page);
  await expect(preset).toHaveCount(0);
  await expect(page.getByRole("region", { name: "已保存的筛选" })).toHaveCount(0);
});

test("removing a cover affects only its slot and invalidates the detail color", async ({
  page,
}) => {
  await start(page);
  const unrelated = page.locator('[data-movie-id="2"] img');
  await expect(unrelated).toHaveAttribute("data-cover-state", "ready");
  const before = await unrelated.elementHandle();
  await first(page).click();
  await expect(page.locator(".detail-ambient")).toHaveAttribute("data-active", "true");
  await button(page, "移除竖版封面").click();
  const confirm = page.getByRole("dialog", { name: /移除这张封面/ });
  await expect(confirm).toContainText("共享的封面");
  await confirm.getByRole("button", { name: "移除" }).click();
  await expect(page.locator(".detail-poster")).toContainText("暂无封面");
  await expect(page.locator(".detail-ambient")).toHaveAttribute("data-active", "false");
  await expect(page.locator(".cover-preview[data-kind=landscape] img")).toHaveAttribute(
    "data-cover-state",
    "ready",
  );
  await exit(page);
  await expect(page.locator('[data-movie-id="1"]')).toContainText("暂无封面");
  expect(await before!.evaluate((node) => node.isConnected)).toBe(true);
});
