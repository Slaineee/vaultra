// Exercise only a disposable copy of the release build. The first launch creates
// its own v7 database. Seed after it has exited and released the directory lock.
import assert from "node:assert/strict";
import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect } from "@playwright/test";

const count = 2000;
const scales = [1, 1.25, 1.5];
const sizes = [
  [960, 540],
  [1280, 720],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
];
const view = (page, name) => page.getByRole("radio", { name, exact: true });
const button = (page, name) => page.getByRole("button", { name, exact: true });
const waitForShell = (page) => page.locator('.app-foundation[aria-busy="false"]').waitFor();
const settle = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
      ),
  );
const code = (i) => "SYN-" + String(i).padStart(4, "0");
const item = (page, i) => button(page, "打开 " + code(i) + " 详情");

async function createImages(page) {
  // Generate local JPEG fixtures before loading the library. Files have separate
  // URLs, so decoding, cache eviction and virtual row reuse remain observable.
  return page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 368;
    canvas.height = 500;
    const ctx = canvas.getContext("2d");
    return Array.from({ length: 32 }, (_, i) => {
      const hue = (i * 137.5) % 360;
      ctx.fillStyle = "hsl(" + hue + " 35% 25%)";
      ctx.fillRect(0, 0, 368, 500);
      for (let j = 0; j < 18; j++) {
        ctx.fillStyle = "hsl(" + (hue + j) + " 44% " + (70 - j * 3) + "%)";
        ctx.beginPath();
        ctx.moveTo(0, j * 24 + 30);
        ctx.lineTo(368, j * 16 + 120 * Math.cos(i * 8 + j * 0.14));
        ctx.lineTo(368, 500);
        ctx.lineTo(0, 500);
        ctx.fill();
      }
      ctx.fillStyle = "white";
      ctx.font = "500 28px Segoe UI";
      ctx.fillText("SYNTHETIC   /   " + String(i + 1).padStart(2, "0"), 24, 450);
      return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
    });
  });
}

async function seed(directory, covers) {
  const data = join(directory, "data");
  const media = join(directory, "synthetic");
  const secondary = join(directory, "secondary");
  await mkdir(media);
  await mkdir(secondary);
  await mkdir(join(data, "covers"), { recursive: true });
  const images = covers.map((encoded) => Buffer.from(encoded, "base64"));
  // Bounded I/O instead of issuing thousands of writes at once.
  for (let start = 0; start < count; start += 32) {
    await Promise.all(
      Array.from({ length: Math.min(32, count - start) }, async (_, offset) => {
        const i = start + offset + 1;
        await writeFile(
          join(data, "covers", code(i) + ".jpg"),
          i === 2 ? "invalid image" : images[i % images.length],
        );
        await writeFile(join(media, code(i) + ".mp4"), "test-" + i);
      }),
    );
  }
  await writeFile(join(secondary, code(1) + ".mp4"), "secondary");
  const db = new DatabaseSync(join(data, "vaultra.db"));
  try {
    assert.equal(db.prepare("PRAGMA user_version").get().user_version, 7);
    assert.equal(db.prepare("SELECT count(*) AS n FROM libraries").get().n, 0);
    db.exec("BEGIN");
    const library = db.prepare("INSERT INTO libraries(id,name,path,position) VALUES(?,?,?,?)");
    library.run(1, "大样本" + " · 测试影片库".repeat(12), media, 0);
    library.run(2, "其他影片库", secondary, 1);
    const movie =
      db.prepare(`INSERT INTO movies(id,code,title,duration,release_date,maker,cover_portrait,cover_landscape,created_at)
      VALUES(?,?,?,?,'2026-01-01',?,?,?,'2026-02-01')`);
    const file = db.prepare(
      "INSERT INTO files(library_id,movie_id,path,is_primary) VALUES(?,?,?,1)",
    );
    const actor = db.prepare("INSERT INTO movie_actors(movie_id,actor_id) VALUES(?,1)");
    db.exec("INSERT INTO actors(id,name) VALUES(1,'测试演员')");
    for (let i = 1; i <= count; i++) {
      const key = "covers/" + code(i) + ".jpg";
      const name = i === count ? "Synthetic · 中文标题と長い名前 ".repeat(9) : "样本 " + i;
      movie.run(
        i,
        code(i),
        name,
        2400 + i,
        "制作 " + (i % 8),
        i === 3 ? null : key,
        i % 2 ? null : key,
      );
      file.run(1, i, join(media, code(i) + ".mp4"));
      if (i % 4 === 0) actor.run(i);
    }
    file.run(2, 1, join(secondary, code(1) + ".mp4"));
    db.exec("COMMIT");
  } finally {
    db.close();
  }
  return media;
}

async function checkSizes(page, cdp) {
  for (const scale of scales) {
    for (const [width, height] of sizes) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: scale,
        mobile: false,
      });
      await settle(page);
      const result = await page.evaluate(() => {
        const row = document.querySelector(".movie-line");
        const bar = document.querySelector(".shell-toolbar").getBoundingClientRect();
        const card = row.querySelector(".cover-frame").getBoundingClientRect();
        const next = row.nextElementSibling.querySelector(".cover-frame").getBoundingClientRect();
        // Glisse uses buttons and can mirror labels into the decorative lens.
        // The non-refracting and reduced-motion controls use native radios.
        const tools = [
          ...document.querySelectorAll(
            ".browse-tools button, .library-row-top button, .browse-tools input[type=range], .view-toggle input[type=radio], .library-search",
          ),
        ]
          .filter((el) => !el.closest('[aria-hidden="true"],[inert]'))
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 0);
        const overlap = tools.some((rect, i) =>
          tools
            .slice(i + 1)
            .some(
              (b) =>
                b.right > rect.left + 1 &&
                b.left < rect.right - 1 &&
                b.bottom > rect.top + 1 &&
                b.top < rect.bottom - 1,
            ),
        );
        return {
          viewport: [innerWidth, innerHeight, devicePixelRatio],
          gap: card.top - bar.bottom,
          first: card.top,
          spaced: next.top > card.bottom,
          visible:
            tools.length >= 10 && tools.every((r) => r.left >= 0 && r.right <= innerWidth + 1),
          overflow: [
            document.documentElement,
            document.querySelector(".collection-scroll"),
            document.querySelector(".shell-toolbar"),
          ].some((el) => el.scrollWidth > el.clientWidth + 1),
          overlap,
        };
      });
      assert.deepEqual(result.viewport, [width, height, scale]);
      assert.ok(result.gap >= 11.5 && result.first <= 155 && result.spaced, JSON.stringify(result));
      assert.ok(result.visible && !result.overflow && !result.overlap, JSON.stringify(result));
    }
  }
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  await settle(page);
  console.log(
    "WebView2: toolbar, first row and no overlapping controls at 5 sizes x 3 emulated DPI factors",
    await page.locator("html").getAttribute("data-material"),
  );
}

async function scrollSample(page, mode) {
  const result = await page.evaluate(async () => {
    const host = document.querySelector(".collection-scroll");
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const gaps = [];
    let maxCards = 0;
    let blank = 0;
    let previous = await frame();
    for (let i = 0; i < 100; i++) {
      host.scrollTop += 31;
      const next = await frame();
      const nodes = host.querySelectorAll("article[data-movie-id]");
      maxCards = Math.max(maxCards, nodes.length);
      if (
        !nodes.length ||
        nodes[0].getBoundingClientRect().top > innerHeight ||
        nodes[nodes.length - 1].getBoundingClientRect().bottom < 135
      )
        blank++;
      if (i >= 10) gaps.push(next - previous);
      previous = next;
    }
    const ms = gaps.reduce((a, b) => a + b, 0);
    return {
      fps: +((gaps.length * 1000) / ms).toFixed(1),
      p95ms: +gaps.sort((a, b) => a - b)[Math.floor(gaps.length * 0.95)].toFixed(1),
      maxCards,
      blank,
    };
  });
  assert.ok(result.maxCards < 160 && result.maxCards > 0);
  assert.equal(result.blank, 0);
  console.log("WebView2: 2000 movies, sampled scroll", mode, JSON.stringify(result));
  return result;
}

async function checkCollection(page, api) {
  const search = page.getByRole("searchbox", { name: /搜索番号/ });
  const scroll = page.locator(".collection-scroll");
  const rail = page.locator("#navigation");
  const top = () =>
    scroll.evaluate((el) => {
      el.scrollTop = 0;
    });
  const firstVisible = () =>
    page.evaluate(() => {
      const y = document.querySelector(".shell-toolbar").getBoundingClientRect().bottom + 15;
      const cards = [...document.querySelectorAll("[data-movie-index]")];
      return Number(cards.find((el) => el.getBoundingClientRect().bottom > y)?.dataset.movieIndex);
    });
  await page.mouse.move(6, 16);
  await scrollSample(page, "grid");
  await expect(page.locator(".toolbar-lens .material-plane")).toBeAttached();
  const first = await firstVisible();
  assert.ok(first > 1);
  await page.keyboard.press("Control+b");
  await expect(rail).toHaveCSS("width", "56px");
  await page.waitForTimeout(340);
  assert.ok(
    Math.abs((await firstVisible()) - first) < 10,
    "sidebar must keep the current work in the visible row",
  );
  const slider = page.getByRole("slider", { name: "每行封面数量" });
  const before = Number(await slider.inputValue());
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue(String(before + 1));
  await settle(page);
  assert.ok(Math.abs((await firstVisible()) - first) < 10, "density lost the anchor");
  await view(page, "列表视图").click();
  await expect(page.locator(".row-path").first()).toBeVisible();
  await settle(page);
  assert.ok(Math.abs((await firstVisible()) - first) < 10, "list lost the anchor");
  await scrollSample(page, "list");
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(item(page, 1)).toBeInViewport();
  await expect(page.locator('[data-movie-id="1"] .row-path')).toContainText("synthetic");
  await expect(page.locator('[data-movie-id="2"] [data-cover-state="failed"]')).toBeVisible();
  await expect(page.locator('[data-movie-id="3"] [data-cover-state="missing"]')).toBeVisible();
  await view(page, "网格视图").click();
  await expect(item(page, 1)).toBeInViewport();
  await top();
  await page.keyboard.press("Control+k");
  await expect(search).toBeFocused();
  await search.fill(code(1167));
  await expect(item(page, 1167)).toBeVisible();
  await expect(page.locator("[data-movie-index]")).toHaveCount(1);
  await button(page, "清空搜索").click();
  await expect(item(page, count)).toBeVisible();
  await button(page, "演员").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /测试演员/ })
    .click();
  await expect(page.getByRole("heading", { name: "测试演员" })).toBeVisible();
  await expect(page.locator(".scope-label")).toContainText("500 部");
  await button(page, "全部影片").click();
  await button(page, "组合筛选").click();
  await page.getByLabel("发行年份下限").fill("2027");
  await page.getByRole("button", { name: /应用筛选/ }).click();
  await expect(page.getByText("没有符合条件的影片")).toBeVisible();
  await button(page, "移除筛选 ≥ 2027 年").click();
  await expect(item(page, count)).toBeVisible();
  await page.locator('[data-library-id="2"]').click();
  await expect(page.getByRole("heading", { name: "其他影片库" })).toBeVisible();
  await expect(page.locator("[data-movie-index]")).toHaveCount(1);
  await view(page, "列表视图").click();
  await expect(page.locator(".row-path").first()).toContainText("secondary");
  await view(page, "网格视图").click();
  await page.locator('[data-library-id="1"]').click();
  await expect(item(page, count)).toBeVisible();
  await expect.poll(async () => (await api("getUiSettings")).sidebar_collapsed).toBe(true);
  await page.keyboard.press("Control+b");
  await expect(rail).toHaveCSS("width", "224px");
  await page.waitForTimeout(350);
  console.log(
    "WebView2: anchors, keyboard, filter, 500 scoped works and cross-library path switching passed",
  );
}

async function checkDetailTransitions(page) {
  const origin = item(page, count);
  const dialog = page.getByRole("dialog");
  const scroll = page.locator(".collection-scroll");
  const reset = () =>
    scroll.evaluate((el) => {
      el.scrollTop = 0;
    });
  await reset();
  await expect(origin).toBeInViewport();
  await page.evaluate(() => {
    const samples = new Set();
    let maximum = 0;
    let start = 0;
    const read = () => {
      const ghosts = document.querySelectorAll("[data-cover-flight]");
      maximum = Math.max(maximum, ghosts.length);
      if (ghosts.length) samples.add(Math.round(ghosts[0].getBoundingClientRect().x));
      document.body.dataset.trajectory = JSON.stringify([maximum, samples.size]);
      if (performance.now() - start < 900 && (!maximum || ghosts.length))
        requestAnimationFrame(read);
    };
    document.addEventListener(
      "click",
      () => {
        start = performance.now();
        requestAnimationFrame(read);
      },
      { once: true, capture: true },
    );
  });
  await origin.click();
  await expect(page.locator(".detail-ambient")).toHaveAttribute("data-active", "true");
  await expect(page.locator(".cover-flight")).toHaveCount(0);
  const [copies, positions] = JSON.parse(
    await page.locator("body").getAttribute("data-trajectory"),
  );
  assert.equal(copies, 1);
  assert.ok(positions > 1, "The desktop cover should move between frames");
  const title = dialog.locator('[data-slot="sheet-title"]');
  const height = () => title.evaluate((node) => node.clientHeight);
  const initial = await height();
  await button(page, "展开片名").click();
  assert.ok((await height()) > initial);
  await button(page, "收起片名").click();
  assert.equal(await height(), initial);
  // Removing the source from the virtual window while the sheet is open
  // should skip the reverse flight and return focus to the list itself.
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(page.locator('[data-movie-id="2000"]')).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(scroll).toBeFocused();
  await expect(page.locator(".cover-flight, [data-flying]")).toHaveCount(0);
  await reset();
  await expect(origin).toBeInViewport();
  // Interrupt the transition with Escape and immediately open another work.
  await origin.press("Enter");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await item(page, count - 1).press("Enter");
  await expect(page.locator(".detail-code")).toHaveText(code(count - 1));
  await expect(page.locator(".detail-poster img")).toHaveAttribute("data-cover-state", "ready");
  assert.ok(
    await page
      .locator(".detail-poster img")
      .evaluate((node) => node.currentSrc.includes("SYN-1999")),
  );
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".cover-flight, [data-flying]")).toHaveCount(0);
  console.log(
    "WebView2: normal-speed flight with",
    positions,
    "distinct positions, long title, interrupted close and missing origin passed",
  );
}

async function interactions(page, cdp) {
  const rounds = Math.max(3, Number.parseInt(process.env.VAULTRA_STRESS_ROUNDS || "3", 10) || 3);
  const memory = [];
  const dialog = page.getByRole("dialog");
  const close = async () => {
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  };
  for (let n = 0; n < rounds; n++) {
    for (let i = 0; i < 4; i++) {
      const index = count - ((n + i) % 4);
      const origin = item(page, index);
      await origin.click();
      await expect(page.locator(".detail-code")).toHaveText(code(index));
      await expect(page.locator(".detail-ambient")).toHaveAttribute("data-active", "true");
      await expect(page.locator(".cover-flight")).toHaveCount(0);
      await close();
      await expect(origin).toBeFocused();
      await expect(page.locator("[data-flying],.cover-flight")).toHaveCount(0);
    }
    await button(page, "组合筛选").click();
    await expect(dialog).toContainText("组合筛选");
    await close();
    await button(page, "设置").click();
    await expect(dialog).toContainText("界面材质");
    await close();
    await page.mouse.move(4, 12);
    await page.waitForTimeout(500);
    await cdp.send("HeapProfiler.collectGarbage");
    const { usedSize } = await cdp.send("Runtime.getHeapUsage");
    const { nodes, jsEventListeners } = await cdp.send("Memory.getDOMCounters");
    const live = await page.evaluate(() => ({
      canvases: document.querySelectorAll("canvas").length,
      filters: document.querySelectorAll("filter").length,
      frames: document.querySelectorAll("[data-movie-index]").length,
    }));
    memory.push({ heapMiB: +(usedSize / 1048576).toFixed(2), nodes, jsEventListeners, ...live });
    if (n < 3 || (n + 1) % 10 === 0 || n + 1 === rounds) {
      console.log("WebView2: settled round", n + 1, JSON.stringify(memory.at(-1)));
    }
  }
  assert.ok(memory.at(-1).canvases <= memory[0].canvases + 1);
  assert.ok(memory.at(-1).filters <= memory[0].filters + 2);
  assert.ok(memory.at(-1).heapMiB <= memory[0].heapMiB + 12);
  await page.waitForTimeout(2200);
  const idle = await page.evaluate(async () => {
    const original = window.requestAnimationFrame;
    let requests = 0;
    window.requestAnimationFrame = (cb) => {
      requests++;
      return original.call(window, cb);
    };
    try {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return {
        requests,
        animations: document.getAnimations().filter((a) => a.playState === "running").length,
      };
    } finally {
      window.requestAnimationFrame = original;
    }
  });
  console.log("WebView2: 1 s stationary sample", JSON.stringify(idle));
  assert.equal(idle.animations, 0);
  assert.ok(idle.requests < 8);
}

async function changeMaterial(page, name, mode) {
  await button(page, "设置").click();
  await view(page, name).click();
  await button(page, "保存设置").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-material", mode);
  await button(page, "批量选择").click();
  const plane = page.locator(".selection-bar .material-plane");
  await expect(plane).toBeVisible();
  if (mode === "solid") await expect(plane).toHaveCSS("backdrop-filter", "none");
  else if (mode === "frosted")
    await expect(plane).toHaveCSS("backdrop-filter", /^blur\([\d.]+px\)$/);
  else await expect(plane).toHaveCSS("backdrop-filter", /url\(/);
  await button(page, "退出批量选择").click();
  await expect(plane).toHaveCount(0);
}

export async function checkGraphite({ root, release, closeApp, launch }) {
  const directory = join(root, "graphite");
  const executable = join(directory, "Vaultra.exe");
  const data = join(directory, "data");
  await mkdir(directory);
  await copyFile(release, executable);
  const bootstrap = await launch(data, executable);
  await waitForShell(bootstrap.page);
  const images = await createImages(bootstrap.page);
  await bootstrap.api("setUiSettings", { motion_mode: "full" });
  await closeApp();
  const media = await seed(directory, images);
  const start = performance.now();
  const { page, api } = await launch(data, executable);
  await waitForShell(page);
  await expect(item(page, count)).toBeVisible();
  await expect(page.locator(".cover-frame img").first()).toHaveAttribute(
    "data-cover-state",
    "ready",
  );
  const firstMs = Math.round(performance.now() - start);
  const raster = await page
    .locator(".cover-frame img")
    .first()
    .evaluate((img) => ({
      asset: img.src.startsWith("http://asset.localhost/"),
      width: img.naturalWidth,
      material: document.documentElement.dataset.material,
      dpi: devicePixelRatio,
    }));
  assert.ok(raster.asset && raster.width > 0, "Local cover should use the scoped asset protocol");
  console.log(
    "WebView2: isolated startup to first decoded image",
    firstMs,
    "ms",
    JSON.stringify(raster),
  );
  assert.equal((await api("listMovies", 1)).length, count);
  const cdp = await page.context().newCDPSession(page);
  assert.equal(
    await page.evaluate(() =>
      [...document.querySelectorAll("head style")].every((el) => !!el.sheet),
    ),
    true,
    "A desktop component stylesheet was blocked",
  );
  if (process.env.VAULTRA_REVIEW_DIR) {
    await page.screenshot({ path: join(process.env.VAULTRA_REVIEW_DIR, "desktop-2000.png") });
  }
  // These target only the temporary Tauri window, including a real titlebar
  // double click rather than calling a window command through the test bridge.
  await button(page, "最大化").click();
  await expect(button(page, "还原")).toBeVisible();
  await button(page, "还原").click();
  await expect(button(page, "最大化")).toBeVisible();
  await page.locator(".app-titlebar").dblclick({ position: { x: 360, y: 18 } });
  await expect(button(page, "还原")).toBeVisible();
  await button(page, "还原").click();
  await expect(button(page, "最大化")).toBeVisible();
  console.log("WebView2: actual titlebar maximize, restore and double click passed");
  await checkSizes(page, cdp);
  await checkCollection(page, api);
  await checkDetailTransitions(page);
  await interactions(page, cdp);
  await changeMaterial(page, "实色", "solid");
  await checkSizes(page, cdp);
  await changeMaterial(page, "磨砂玻璃", "frosted");
  await checkSizes(page, cdp);
  await changeMaterial(page, "液态玻璃", raster.material);
  const slider = page.getByRole("slider", { name: "每行封面数量" });
  const box = await slider.boundingBox();
  const previous = Number(await slider.inputValue());
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 5, box.y + box.height / 2, { steps: 6 });
  const columns = Number(await slider.inputValue());
  assert.ok(columns < previous);
  // The interim layout is visible but no IPC write occurs until pointer up.
  assert.equal((await api("getUiSettings")).cover_columns_portrait, previous);
  await page.mouse.up();
  await expect.poll(async () => (await api("getUiSettings")).cover_columns_portrait).toBe(columns);
  await button(page, "收起侧栏").click();
  await expect.poll(async () => (await api("getUiSettings")).sidebar_collapsed).toBe(true);
  await cdp.detach();
  await closeApp();

  const fallback = await launch(data, executable, "--disable-webgl");
  await waitForShell(fallback.page);
  await expect(item(fallback.page, count)).toBeVisible();
  await expect(fallback.page.locator("html")).toHaveAttribute("data-material", "frosted");
  await expect(fallback.page.locator("#navigation")).toHaveCSS("width", "56px");
  const stored = await fallback.api("getUiSettings");
  assert.equal(stored.material_mode, "liquid");
  assert.equal(stored.sidebar_collapsed, true);
  assert.equal(stored.motion_mode, "full");
  assert.equal(stored.cover_columns_portrait, columns);
  await closeApp();
  assert.equal((await readdir(media)).length, count);
  assert.equal(await readFile(join(media, code(1) + ".mp4"), "utf8"), "test-1");
  console.log("WebView2: restart, material persistence and real WebGL-disabled fallback passed");
}
