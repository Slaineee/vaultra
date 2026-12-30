import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  // Keep the glass renderer off the virtual clock used for tooltip delays.
  await page.addInitScript(() => {
    localStorage.setItem("vaultra.demo.settings", JSON.stringify({ material_mode: "solid" }));
  });
  await page.clock.install();
  await page.goto("/");
  await page.locator('.app-foundation[aria-busy="false"]').waitFor();
});

test("folding the sidebar discards old hints but keeps icon labels available", async ({ page }) => {
  const rail = page.locator("#navigation");
  const button = (name: string) => rail.getByRole("button", { name, exact: true });
  const actors = button("演员");
  const series = button("系列");
  const hints = page.getByRole("tooltip");

  // Let the hover delay expire on several labelled rows before folding.
  for (const row of [actors, series, button("设置")]) {
    await row.hover();
    await page.clock.fastForward(500);
  }
  await button("收起侧栏").click();
  await expect(rail).toHaveAttribute("data-collapsed", "true");
  await expect(hints).toHaveCount(0);
  await expect(rail.locator(".nav-row[aria-describedby]")).toHaveCount(0);

  await actors.hover();
  await expect(hints).toHaveText("演员");
  await page.keyboard.press("Control+b");
  await expect(rail).toHaveAttribute("data-collapsed", "false");
  await expect(hints).toHaveCount(0);
  await page.mouse.move(400, 20);
  await series.focus();
  await page.keyboard.press("Control+b");
  await expect(rail).toHaveAttribute("data-collapsed", "true");
  await expect(series).toBeFocused();
  await expect(hints).toHaveCount(0);

  await page.keyboard.press("Shift+Tab");
  await expect(actors).toBeFocused();
  await expect(hints).toHaveText("演员");
  await page.keyboard.press("Escape");
  await expect(hints).toHaveCount(0);
  await expect(actors).toBeFocused();
});

test("Ctrl+B dismisses hints when their controls move away from the pointer", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const rail = page.locator("#navigation");
  const hints = page.getByRole("tooltip");
  for (const [trigger, folded] of [
    [rail.locator(".library-row").first(), true],
    [rail.getByRole("button", { name: "展开侧栏" }), false],
    [rail.getByRole("button", { name: "新建影片库" }), true],
  ] as const) {
    await trigger.hover();
    await page.clock.fastForward(500);
    await expect(hints).toHaveCount(1);
    await page.keyboard.press("Control+b");
    await expect(rail).toHaveAttribute("data-collapsed", String(folded));
    // A closing tooltip must not follow its trigger across the screen.
    expect(await hints.count()).toBe(0);
  }
});
