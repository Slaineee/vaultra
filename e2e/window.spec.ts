import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const dialog = (page: Page) => page.getByRole("dialog").last();
async function capture(page: Page, label: string) {
  if (!process.env.VAULTRA_REVIEW) return;
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (i) => i.decode().catch(() => {})));
  });
  await page.screenshot({
    path: ".impeccable/review/" + label + ".png",
    animations: "disabled",
    fullPage: true,
  });
}

async function check(page: Page, label: string) {
  const scope = (await dialog(page).count()) ? '[role="dialog"]' : ".app-foundation";
  const hidden = await page
    .locator(scope)
    .last()
    .evaluate((root) => {
      const bad: string[] = [];
      // Glass canvases reserve transparent pixels for soft shadows. Inspect
      // the foreground, including direct text nodes, when they add scrollWidth.
      const decorative =
        'canvas[aria-hidden="true"], input[aria-hidden="true"], [data-slot="slider-thumb-input"]';
      const spills = (el: Element, right: number): boolean =>
        Array.from(el.childNodes).some((child) => {
          if (child instanceof Element) {
            if (child.matches(decorative)) return false;
            const rect = child.getBoundingClientRect();
            if (rect.width < 2 || rect.height < 2) return false;
            if (rect.right > right) return true;
            return getComputedStyle(child).overflowX === "visible" && spills(child, right);
          }
          if (child.nodeType !== Node.TEXT_NODE || !child.textContent?.trim()) return false;
          const range = document.createRange();
          range.selectNodeContents(child);
          return range.getBoundingClientRect().right > right;
        });
      for (const el of [
        root,
        ...root.querySelectorAll<HTMLElement>(
          "button:not([hidden]),[role=tabpanel],.shell-toolbar,[data-slot=slider-track],input",
        ),
      ]) {
        const box = el.getBoundingClientRect();
        if (box.width < 4 || box.height === 0 || el.matches(decorative)) continue;
        if (
          el.clientWidth + 3 < el.scrollWidth &&
          !(el instanceof HTMLInputElement) &&
          getComputedStyle(el).textOverflow !== "ellipsis" &&
          getComputedStyle(el).overflowX !== "auto" &&
          (!el.querySelector(decorative) || spills(el, box.right + 3))
        ) {
          bad.push(
            (el.getAttribute("aria-label") || el.textContent || el.tagName).slice(0, 25) +
              " " +
              el.scrollWidth +
              "/" +
              el.clientWidth,
          );
        }
        if (box.right > window.innerWidth + 2 || box.x < -2)
          bad.push("Outside: " + el.textContent?.slice(0, 25));
      }
      return bad;
    });
  expect.soft(hidden, label + " horizontal overflow").toEqual([]);
  const report = await new AxeBuilder({ page })
    .include(scope)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const issues = report.violations.map((v) => [
    v.id,
    v.nodes.length,
    v.nodes[0].html.slice(0, 180),
    v.nodes[0].failureSummary?.slice(0, 280),
  ]);
  expect.soft(issues, label + " WCAG").toEqual([]);
}

for (const [label, width, height] of [
  ["desktop", 1440, 900],
  ["minimum", 960, 540],
] as const) {
  test(label + " desktop shell, keyboard, dialog surfaces", async ({ page }) => {
    test.setTimeout(100_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error" || msg.type() === "warning") errors.push(msg.text().slice(0, 170));
    });
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.locator('.app-foundation[aria-busy="false"]').waitFor();
    await expect(btn(page, "打开 ABP-901 详情")).toBeVisible();
    await expect(page.getByRole("slider", { name: "每行封面数量" })).toBeVisible();
    await capture(page, label);
    await check(page, label);
    await btn(page, "待处理").focus();
    await page.keyboard.press("Enter");
    await expect(dialog(page)).toContainText("相机片段.mkv");
    await dialog(page).getByText("ABP-901.mp4", { exact: true }).click();
    await expect(dialog(page)).toContainText("请选择匹配方式");
    await capture(page, label + "-pending");
    await check(page, label + "-pending");
    for (const [tab, content] of [
      ["刮削任务", "重试异常"],
      ["健康检查", "重新定位"],
      ["扫描规则", "保存规则"],
      ["迁移与备份", "立即备份"],
    ]) {
      await page.getByRole("tab", { name: tab }).click();
      await expect(dialog(page)).toContainText(content);
      if (label === "minimum" && tab === "刮削任务") await capture(page, label + "-jobs");
      if (label === "minimum" && tab === "扫描规则") {
        await expect(btn(page, "保存规则")).toBeVisible();
        await capture(page, label + "-rules");
      }
      if (label === "desktop" && tab === "健康检查") await capture(page, label + "-health");
      if (label === "desktop" && tab === "迁移与备份") {
        await expect(dialog(page)).toContainText("还没有备份");
        await capture(page, label + "-storage");
      }
      await check(page, label + "-" + tab);
    }
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(btn(page, "待处理")).toBeFocused();
    await btn(page, "组合筛选").click();
    await btn(page, "包含剧情").click();
    if (label === "desktop") await capture(page, label + "-filter");
    await check(page, label + "-filter");
    await page.keyboard.press("Escape");
    await btn(page, "设置").click();
    await expect(dialog(page)).toContainText("详情页动态环境色");
    await capture(page, label + "-appearance");
    await check(page, label + "-appearance");
    await page.getByRole("tab", { name: "刮削来源" }).click();
    await expect(dialog(page)).toContainText("JavDB");
    if (label === "desktop") await capture(page, label + "-settings");
    await check(page, label + "-settings");
    await page.keyboard.press("Escape");
    await btn(page, "打开 ABP-901 详情").click();
    await expect(dialog(page)).toContainText("刮削保护");
    if (label === "desktop") await capture(page, label + "-detail");
    await check(page, label + "-detail");
    await btn(page, "示例演员甲").click();
    await expect(page.getByRole("heading", { name: "示例演员甲" })).toBeVisible();
    if (label === "desktop") await capture(page, label + "-entity");
    await check(page, label + "-entity");
    await btn(page, "批量选择").click();
    await btn(page, "选择 ABP-901").click();
    if (label === "minimum") await capture(page, label + "-selection");
    await check(page, label + "-selection");
    expect.soft(Array.from(new Set(errors))).toEqual([]);
  });
}

test("virtual wall stays clear of the toolbar while resizing", async ({ page }) => {
  await page.goto("/");
  await page.locator('.app-foundation[aria-busy="false"]').waitFor();
  await expect(btn(page, "打开 ABP-901 详情")).toBeVisible();
  for (const width of [960, 1024, 1100, 1190, 1280, 1300, 1366, 1440, 1680, 1920, 2560]) {
    await page.setViewportSize({ width, height: Math.max(540, Math.round((width * 9) / 16)) });
    await page.waitForFunction(() => document.querySelector(".shell-toolbar")?.clientHeight);
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    const { gap, overlap, toolbarHeight } = await page.evaluate(() => {
      const toolbar = document.querySelector(".shell-toolbar")!.getBoundingClientRect();
      const cards = Array.from(
        document.querySelectorAll('button[aria-label^="打开 "][aria-label$=" 详情"]'),
        (b) => b.getBoundingClientRect(),
      );
      const first = cards[0];
      const row2 = cards.find((c) => c.top > first.top + 10);
      return {
        gap: first.top - toolbar.bottom,
        overlap: row2 ? first.bottom > row2.top : false,
        toolbarHeight: toolbar.height,
      };
    });
    expect.soft(gap, "width " + width).toBeGreaterThanOrEqual(12);
    expect.soft(overlap, "width " + width).toBe(false);
    expect.soft(toolbarHeight, "width " + width).toBeLessThan(180);
  }
});
