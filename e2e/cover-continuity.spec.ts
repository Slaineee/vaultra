import { expect, test } from "@playwright/test";

test("the original grid cover and list thumbnail stay visible throughout both flights", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.locator('.app-foundation[aria-busy="false"]').waitFor();
  const opener = page.getByRole("button", { name: "打开 ABP-901 详情" });
  const detail = page.locator(".movie-detail");
  for (const view of ["grid", "list"]) {
    if (view === "list") await page.getByRole("radio", { name: "列表视图" }).click();
    const source = page.locator(
      `[data-view="${view}"] [data-movie-id="1"] [data-transition-cover] img`,
    );
    await expect(source).toHaveAttribute("data-cover-state", "ready");
    const recording = await source.evaluateHandle((image) => {
      const samples = { opening: 0, closing: 0, hidden: 0 };
      let frame: number;
      const sample = () => {
        if (document.querySelector("[data-cover-flight]")) {
          if (document.querySelector('.movie-detail[data-state="open"]')) samples.opening++;
          else samples.closing++;
          if (!image.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
            samples.hidden++;
          }
        }
      };
      // Observe the handoff before the first paint and sample every frame
      // through the sheet animation, including its short reverse flight.
      const observer = new MutationObserver(sample);
      observer.observe(document.body, { childList: true });
      const tick = () => {
        sample();
        frame = requestAnimationFrame(tick);
      };
      tick();
      return () => {
        observer.disconnect();
        cancelAnimationFrame(frame);
        return samples;
      };
    });
    await opener.click();
    await expect(detail).toBeVisible();
    await expect(page.locator("[data-cover-flight]")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(detail).toHaveCount(0);
    await expect(opener).toBeFocused();
    const frames = await recording.evaluate((stop) => stop());
    await recording.dispose();
    expect(frames.opening).toBeGreaterThan(0);
    expect(frames.closing).toBeGreaterThan(0);
    expect(frames.hidden).toBe(0);
  }
});

test("solid cover playback works by keyboard without opening details", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("vaultra.demo.settings", JSON.stringify({ material_mode: "solid" }));
  });
  await page.goto("/");
  const play = page.getByRole("button", { name: "播放 ABP-901", exact: true });
  await page.getByRole("button", { name: "打开 ABP-901 详情" }).press("Tab");
  await expect(play).toBeFocused();
  await expect(play.locator("svg")).toBeVisible();
  await expect(play.locator("canvas")).toHaveCount(0);
  await play.hover();
  await expect(play).not.toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.keyboard.press("Enter");
  await expect(page.getByText("已调用系统播放器（演示模式）")).toBeVisible();
  await expect(page.locator(".movie-detail")).toHaveCount(0);
});
