import { expect, test, type Page } from "@playwright/test";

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
async function start(page: Page) {
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto("/");
  await expect(first(page)).toBeVisible();
}
async function ratio(page: Page, name: string) {
  await button(page, "视图设置").click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
}

test("rail remembers collapse and permits pointer and Alt+Arrow reordering while folded", async ({
  page,
}) => {
  await start(page);
  const rail = page.locator("#navigation");
  const libraries = page.locator("[data-library-id]");
  const one = page.locator('[data-library-id="1"]');
  const two = page.locator('[data-library-id="2"]');
  await expect(rail).toHaveCSS("width", "224px");
  await button(page, "收起侧栏").click();
  await expect(rail).toHaveCSS("width", "56px");
  await page.reload();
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
  await expect(page.getByRole("dialog")).toContainText("视频文件不会被删除");
  await exit(page);
  await expect(libraries).toHaveCount(2);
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

test("appearance persists and reduced motion substitutes static controls", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await start(page);
  await button(page, "收起侧栏").click();
  await settings(page);
  await radio(page, "实色").click();
  await page.getByRole("switch", { name: "详情页动态环境色" }).click();
  await page.getByRole("switch", { name: "记住侧栏状态" }).click();
  await page.getByRole("combobox", { name: "动效" }).click();
  await page.getByRole("option", { name: "减少动效" }).click();
  await save(page);
  await page.reload();
  await expect(first(page)).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-material", "solid");
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "true");
  await expect(button(page, "收起侧栏")).toBeVisible();
  await expect(page.locator(".flat-slider")).toBeVisible();
  await first(page).click({ button: "right" });
  await expect(page.locator(".menu-surface .material-plane")).toHaveCSS("backdrop-filter", "none");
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
  await radio(page, "磨砂玻璃").click();
  await save(page);
  await button(page, "批量选择").click();
  await expect(page.locator(".selection-bar .material-plane")).toHaveCSS(
    "backdrop-filter",
    /^blur/,
  );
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
  await expect(page.locator("html")).toHaveAttribute("data-material", "frosted");
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "true");
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "no-preference" });
  await expect(page.locator("html")).toHaveAttribute("data-material", "solid");
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "false");
  await page.keyboard.press("Control+k");
  await expect(search(page)).toBeFocused();
  await radio(page, "网格视图").press("ArrowRight");
  await expect(radio(page, "列表视图")).toBeChecked();
  await page.emulateMedia({ forcedColors: "none" });
  await expect(page.locator("html")).toHaveAttribute("data-material", "frosted");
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
  await exit(page);
  await expect(add).toBeFocused();

  const library = page.locator('[data-library-id="1"]');
  await library.click({ button: "right" });
  await menu(page, "重命名").click();
  await expect(page.getByRole("dialog")).toContainText("重命名影片库");
  await exit(page);
  await expect(library).toBeFocused();
  await first(page).focus();
  await page.keyboard.press("Shift+F10");
  await menu(page, "删除").click();
  await expect(page.getByRole("dialog")).toContainText("视频文件不会被删除");
  await exit(page);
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

test("drag commits the final column count and a cancelled gesture restores it", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await start(page);
  const slider = page.getByRole("slider", { name: "每行封面数量" });
  const box = await slider.boundingBox();
  const point = (t: number) =>
    page.mouse.move(box!.x + box!.width * t, box!.y + box!.height / 2, { steps: 6 });
  await expect(slider).toHaveValue("6");
  await point(0.5);
  await page.mouse.down();
  await point(0.78);
  const next = Number(await slider.inputValue());
  expect(next).toBeGreaterThan(6);
  await expect(page.locator(".movie-line").first().locator("article")).toHaveCount(next);
  const savedColumns = () =>
    page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("vaultra.demo.settings") || "{}").cover_columns_portrait,
    );
  // The mock bridge is asynchronous, just like the release IPC. Observe its
  // write, then create a new document to verify loading the persisted value.
  await page.mouse.up();
  await expect.poll(savedColumns).toBe(next);
  await page.reload();
  await expect(slider).toHaveValue(String(next));
  await slider.press("ArrowLeft");
  await expect(slider).toHaveValue(String(next - 1));
  await expect.poll(savedColumns).toBe(next - 1);
  const fresh = await slider.boundingBox();
  await page.mouse.move(fresh!.x + 8, fresh!.y + fresh!.height / 2);
  await page.mouse.down();
  await expect(slider).not.toHaveValue(String(next - 1));
  await slider.dispatchEvent("pointercancel", { pointerId: 1, pointerType: "mouse" });
  await page.mouse.up();
  await expect(slider).toHaveValue(String(next - 1));
  await page.reload();
  await expect(slider).toHaveValue(String(next - 1));
});

test("overwriting and deleting a named preset require confirmation and update the sidebar", async ({
  page,
}) => {
  await start(page);
  const preset = button(page, "年度清单");
  const filter = button(page, "组合筛选");
  const saved = page.getByLabel("已保存的方案");
  await filter.click();
  await page.getByLabel("发行年份下限").fill("2025");
  await page.getByLabel("方案名称").fill("年度清单");
  await button(page, "保存方案").click();
  await expect(saved).toContainText("年度清单");
  await page.getByLabel("发行年份下限").fill("2027");
  await button(page, "保存方案").click();
  await expect(page.getByRole("dialog", { name: /覆盖原有方案/ })).toContainText("年度清单");
  await button(page, "覆盖方案").click();
  await expect(page.getByRole("dialog", { name: /覆盖原有方案/ })).toHaveCount(0);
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
  const confirm = page.getByRole("dialog", { name: /删除筛选方案/ });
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
