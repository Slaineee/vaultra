// Windows release smoke test. Launch only a private copy of the built exe and
// use WebView2's own ephemeral DevTools endpoint from its new, isolated profile.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";
import { build } from "vite";
import { checkUpgrade } from "./upgrade.mjs";
import { checkGraphite } from "./graphite.mjs";

if (process.platform !== "win32") throw new Error("The portable check uses Windows WebView2");
const release = resolve("src-tauri/target/release/vaultra.exe");
const icon = resolve("src-tauri/icons/32x32.png");
const image = await readFile(icon);
const output = await build({
  configFile: false,
  logLevel: "silent",
  build: {
    write: false,
    minify: false,
    lib: { entry: resolve("src/lib/api.ts"), name: "Bridge", formats: ["iife"] },
  },
});
const moduleCode = output[0].output.find((chunk) => chunk.isEntry).code;
const root = await mkdtemp(join(tmpdir(), "vaultra-desktop-"));
const data = join(root, "data");
const exe = join(root, "Vaultra.exe");
const media = join(root, "视频 A");
const second = join(root, "视频 B");
const destination = join(root, "换盘");
const names = ["QA-001.mp4", "QA-001.mkv", "无编号视频.mov", "QB-002.mp4"];
const content = "synthetic placeholder";
let child;
let page;
let browser;
let exited;
let transient = 0;
let blocked = false;
let paused = false;
let brokenImage = false;
const requests = [];
const source = createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  requests.push(url.pathname);
  if (paused) return; // Leave one synthetic request unfinished until test-only shutdown.
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (blocked) {
    res.writeHead(429).end();
    return;
  }
  if (url.pathname === "/search") {
    const code = url.searchParams.get("q");
    if (code === "QA-001" && !transient++) {
      res.writeHead(503).end();
      return;
    }
    if (!["QA-001", "QB-002"].includes(code)) {
      res.writeHead(404).end();
      return;
    }
    const card = (id) =>
      "<a class='box' href='/v/" +
      id +
      "'><div class='video-title'><strong>" +
      code +
      "</strong> Test " +
      id +
      "</div></a>";
    res.end(code === "QA-001" ? card("one") + card("two") : card("three"));
  } else if (url.pathname.startsWith("/v/")) {
    const code = url.pathname === "/v/three" ? "QB-002" : "QA-001";
    res.end(
      "<h2><span class='current-title'>Synthetic " +
        url.pathname +
        "</span></h2>" +
        "<div class='movie-panel-info'><div class='panel-block'><strong>番号:</strong><span>" +
        code +
        "</span></div>" +
        "<div class='panel-block'><strong>类别:</strong><span><a>Fixture</a></span></div></div>" +
        "<img class='video-cover' src='/test.png'>",
    );
  } else if (url.pathname === "/test.png") {
    res.setHeader("Content-Type", "image/png");
    res.end(brokenImage ? Buffer.from("bad data") : image);
  } else {
    res.writeHead(404).end();
  }
});
// Replacing a WebView document and its WebGL contexts can outlast a single
// click in a clean profile. Both initial navigation and restore must produce
// a usable, fully loaded app, with a separate deadline for interactions.
const startup = { timeout: 30_000 };
const waitForShell = () => page.locator('.app-foundation[aria-busy="false"]').waitFor(startup);

async function openApp(directory = data, executable = exe, flags = "") {
  const profile = await mkdtemp(join(root, "test-profile-"));
  child = spawn(executable, [], {
    windowsHide: true,
    cwd: dirname(executable),
    stdio: "ignore",
    env: {
      ...process.env,
      VAULTRA_DATA_DIR: directory,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
        "--remote-debugging-address=127.0.0.1 --remote-debugging-port=0 " + flags,
      NO_PROXY: "localhost,127.0.0.1",
    },
  });
  exited = once(child, "exit");
  let endpoint = "";
  for (let i = 0; i < 150 && !endpoint; i++) {
    if (child.exitCode !== null) throw new Error("Desktop exited before the first frame");
    const portFile = join(profile, "EBWebView", "DevToolsActivePort");
    const [port, path] = (await readFile(portFile, "utf8").catch(() => "")).trim().split(/\r?\n/);
    if (/^\d+$/.test(port) && path?.startsWith("/devtools/browser/"))
      endpoint = "ws://127.0.0.1:" + port + path;
    if (!endpoint) await delay(100);
  }
  assert.ok(endpoint, "WebView2 did not publish a test endpoint");
  browser = await chromium.connectOverCDP(endpoint, { timeout: 10000 });
  const context = browser.contexts()[0];
  page = context.pages()[0] ?? (await context.waitForEvent("page", { timeout: 10000 }));
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(startup.timeout);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (message) => {
    // The asset fallback may produce an expected 403. Blocked styles or
    // scripts indicate a packaging problem even if the UI still responds.
    if (
      message.type() === "error" &&
      /violates.*Content Security Policy.*(?:style|script)-src/i.test(message.text())
    )
      errors.push("Application style or script was blocked by the desktop CSP");
  });
  await page.waitForURL(/^https?:\/\/tauri\.localhost/);
  // An isolated WebView profile has a cold shader cache. Wait for the
  // actual shell, then use the normal interaction deadline for each action.
  await waitForShell();
  return bindApi();
}

// A navigation (including the reload after a snapshot restore) replaces the
// WebView JS context. The bridge handle belongs to a single document.
async function bindApi() {
  await page.waitForFunction(() => window.__TAURI_INTERNALS__?.invoke !== undefined);
  const handle = await page.evaluateHandle("(()=>{" + moduleCode + "\nreturn Bridge.api;})()");
  return (name, ...args) =>
    handle.evaluate((api, { name, args }) => api[name](...args), { name, args });
}
const button = (name) => page.getByRole("button", { name, exact: true }).first();
const errors = [];
async function closeApp() {
  if (child && child.exitCode === null) {
    await page
      ?.locator('.caption-buttons button[aria-label="关闭"]')
      .first()
      .click({ force: true, timeout: 1500 })
      .catch(() => {});
    if (child.exitCode === null) await Promise.race([exited, delay(2500)]);
    if (child.exitCode === null) {
      child.kill();
      await exited;
    }
  }
  await browser?.close().catch(() => {});
}
async function checkLibraryAndUpgrade() {
  await copyFile(release, exe);
  for (const dir of [media, second, destination]) await mkdir(dir);
  for (const name of names) await writeFile(join(media, name), content);
  for (const name of names.slice(1)) await writeFile(join(destination, name), content);
  await writeFile(join(second, "QA-001.mp4"), content);
  await writeFile(join(root, "bad.png"), image.subarray(0, 18));
  await new Promise((resolve) => source.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + source.address().port;
  let api = await openApp();
  const settingsStart = performance.now();
  await button("设置").click();
  const firstSettings = page.locator(".settings-dialog");
  await expect(firstSettings).toBeVisible();
  const panelMs = Math.round(performance.now() - settingsStart);
  if ((await page.locator("html").getAttribute("data-material")) === "liquid") {
    await expect(firstSettings).not.toHaveAttribute("data-glass-host");
    await expect(firstSettings.getByRole("combobox", { name: "动效" })).toHaveAttribute(
      "data-glass-ready",
      "",
      { timeout: 30000 },
    );
  }
  const drawnMs = Math.round(performance.now() - settingsStart);
  await page.getByRole("tab", { name: "刮削来源" }).click();
  console.log(
    "WebView2: cold settings, visible / drawn / tab click (ms)",
    panelMs,
    drawnMs,
    Math.round(performance.now() - settingsStart) - drawnMs,
  );
  const providers = page.getByRole("dialog").getByRole("radio");
  await expect(providers).toHaveCount(4);
  for (const name of ["JavBus", "JavDB", "Jav321", "JavLibrary"]) {
    await expect(page.getByRole("radio", { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  console.log("Release settings list exactly JavBus, JavDB, Jav321 and JavLibrary");
  await button("新建影片库").click();
  await page.locator("#library-name").fill("便携测试");
  await page.locator("#library-path").fill(media);
  await button("创建").click();
  // Focus returns at the start of the exit animation. The SDK still blocks
  // click-through until the closing modal has left the top layer.
  await expect(page.locator("#library-name")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "便携测试", exact: true })).toBeVisible();
  const menuStart = performance.now();
  await button("添加").click();
  const scan = page.getByRole("menuitem", { name: "扫描文件夹" });
  await expect(scan).toBeVisible({ timeout: 30000 });
  const menuMs = Math.round(performance.now() - menuStart);
  // The first surface prepares the GPU program for all menus in this fresh profile.
  await scan.click({ timeout: 30000 });
  console.log(
    "WebView2: first add menu, visible / scan selected (ms)",
    menuMs,
    Math.round(performance.now() - menuStart),
  );
  await button("查看待处理").click();
  await expect(page.getByRole("dialog")).toContainText("无编号视频.mov");
  await page.keyboard.press("Escape");
  const [lib] = await api("listLibraries");
  const id = lib.id;
  assert.equal(lib.movie_count, 2);
  await assert.rejects(api("addLibrary", "冲突", media));
  const pending = await api("pendingFiles", id);
  assert.equal(pending.length, 2);
  const [first] = await api("findMatches", "QA-001");
  const match = pending.find((f) => f.reason === "same_code");
  const local = pending.find((f) => f.reason === "no_code");
  const attach = { pending: true, code: "QA-001", existingId: first.id, localOnly: false };
  await api("assignFile", id, { ...attach, fileId: match.id });
  await api("assignFile", id, {
    fileId: local.id,
    pending: true,
    code: "",
    existingId: null,
    localOnly: true,
  });
  const files = await api("getMovieFiles", first.id, id);
  assert.equal(files.length, 2);
  await api("configureFile", id, files[1].id, "4K", true);
  await api("scanLibrary", id);
  assert.equal((await api("getMovieFiles", first.id, id))[0].version_label, "4K");
  assert.equal((await api("pendingFiles", id)).length, 0);
  const other = await api("addLibrary", "第二库", second);
  await api("scanLibrary", other);
  const [item] = await api("pendingFiles", other);
  assert.equal(item.reason, "same_code");
  await api("assignFile", other, { ...attach, fileId: item.id });
  await api("deleteMovies", [first.id], other);
  assert.equal((await api("getMovie", first.id)).total_files, 2);
  console.log("Desktop scan, pending, multi-library ownership and preferred playback passed");

  await api("setUiSettings", {
    scrape_source: "javdb",
    scrape_base_javdb: base,
    scrape_delay_ms: 0,
    scrape_cache_days: 0,
  });
  const prefs = await api("getUiSettings");
  assert.equal(prefs.scrape_verified_javlibrary, false);
  assert.equal("scrape_cookie_javlibrary" in prefs, false);
  const batch = await api("scrapeLibrary", id, false, false);
  assert.equal(batch.total, 2);
  assert.equal(batch.failed, 1);
  assert.equal(transient, 2, "retry one temporary server failure");
  const [job] = await api("scrapeHistory", id);
  const results = await api("scrapeResults", id, job.id);
  assert.equal(results.find((r) => r.movie_id === first.id).status, "ambiguous");
  const candidates = await api("scrapeMovie", id, first.id, false);
  assert.equal(candidates.candidates.length, 2);
  await api("scrapeMovie", id, first.id, false, candidates.candidates[1].url);
  const movie = await api("getMovie", first.id);
  assert.equal(movie.title, "Synthetic /v/two");
  assert.ok(movie.cover_landscape);
  assert.ok(
    (await api("coverDataUrl", movie.cover_landscape)).startsWith("data:image/png;base64,"),
  );
  await api("updateMovieMeta", { ...movie, movie_id: first.id, title: "手工标题" });
  const portrait = await api("setMovieCover", first.id, "portrait", icon);
  await assert.rejects(api("setMovieCover", first.id, "portrait", join(root, "bad.png")));
  assert.deepEqual(await readFile(portrait), image);
  brokenImage = true;
  const replacement = await api("scrapeMovies", id, [first.id], true);
  assert.equal(replacement.warnings, 1);
  const after = await api("getMovie", first.id);
  assert.equal(after.title, "手工标题");
  assert.equal(after.cover_landscape, movie.cover_landscape);
  assert.deepEqual(await readFile(after.cover_landscape), image);
  assert.ok(after.locked_fields.includes("cover_portrait"));
  brokenImage = false;
  blocked = true;
  const before = requests.length;
  const stop = await api("scrapeLibrary", id, false, true);
  assert.equal(stop.aborted, true);
  assert.equal(requests.length, before + 1);
  blocked = false;
  const [failed] = await api("scrapeHistory", id);
  assert.equal(failed.pending, 1);
  const todo = await api("scrapeResults", id, failed.id);
  const retried = await api(
    "scrapeMovies",
    id,
    todo.map((row) => row.movie_id),
    false,
  );
  assert.equal(retried.succeeded, 2);
  console.log("Single-source HTTP, task history, retry, selection and cover protection passed");
  const saved = await api("createBackup");
  assert.equal(saved.movies, 3);
  assert.equal(saved.covers, 3);
  assert.equal(saved.missing, 0);
  const preview = await api("relocateLibrary", id, destination);
  assert.equal(preview.affected, 4);
  assert.equal(preview.missing, 1);
  assert.equal((await api("checkLibraryFiles", id)).length, 0);
  await api("relocateLibrary", id, destination, true);
  const missing = await api("checkLibraryFiles", id);
  assert.equal(missing.length, 1);
  const reappeared = join(destination, "QA-001-renamed.mp4");
  await writeFile(reappeared, content);
  await api("scanLibrary", id);
  assert.equal((await api("pendingFiles", id)).length, 1);
  await api("relinkFile", id, missing[0].file_id, reappeared);
  assert.equal((await api("pendingFiles", id)).length, 0);
  assert.equal((await api("checkLibraryFiles", id)).length, 0);
  assert.equal(await readFile(reappeared, "utf8"), content);
  const safety = await api("restoreBackup", saved.id);
  assert.equal(safety.automatic, true);
  assert.equal((await api("checkLibraryFiles", id)).length, 0);
  const restored = await api("getMovie", first.id);
  assert.equal(restored.title, "手工标题");
  assert.deepEqual(await readFile(restored.cover_portrait), image);
  const reloadStart = performance.now();
  await page.reload();
  await waitForShell();
  api = await bindApi();
  console.log(
    "WebView2: restored shell after navigation (ms)",
    Math.round(performance.now() - reloadStart),
  );
  await expect(button("打开 QA-001 详情")).toBeVisible();
  await expect(page.locator('.cover-frame img[alt="QA-001 封面"]').first()).toBeVisible();
  await expect
    .poll(async () =>
      page
        .locator('.cover-frame img[alt="QA-001 封面"]')
        .first()
        .evaluate((i) => i.naturalWidth),
    )
    .toBe(32);
  await button("更多操作").click();
  await page.getByRole("menuitem", { name: "资料库管理" }).click();
  await page.getByRole("tab", { name: "迁移与备份" }).click();
  await expect(page.getByRole("dialog")).toContainText("恢复前自动备份");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  assert.deepEqual(errors, []);
  assert.deepEqual((await readdir(media)).sort(), [...names].sort());
  for (const name of names) assert.equal(await readFile(join(media, name), "utf8"), content);
  assert.equal(await readFile(join(second, "QA-001.mp4"), "utf8"), content);
  // A forced exit during a request must leave a resumable job. Launch a
  // brand new WebView profile over the same private application directory.
  paused = true;
  const requested = once(source, "request", { signal: AbortSignal.timeout(12000) });
  const busy = api("scrapeLibrary", id, false, true).catch(() => undefined);
  await requested;
  const [running] = await api("scrapeHistory", id);
  assert.equal(running.status, "running");
  await assert.rejects(api("createBackup"));
  await closeApp();
  await busy;
  paused = false;
  api = await openApp();
  await expect(button("打开 QA-001 详情")).toBeVisible();
  const [interrupted] = await api("scrapeHistory", id);
  assert.equal(interrupted.id, running.id);
  assert.equal(interrupted.status, "interrupted");
  assert.equal(interrupted.pending, 2);
  const unfinished = await api("scrapeResults", id, interrupted.id);
  const resumed = await api(
    "scrapeMovies",
    id,
    unfinished
      .filter((row) => row.available && row.status === "pending")
      .map((row) => row.movie_id),
    false,
  );
  assert.equal(resumed.succeeded, 2);
  assert.equal((await api("getMovie", first.id)).title, "手工标题");
  assert.equal((await api("getMovieFiles", first.id, id))[0].version_label, "4K");
  console.log("Interrupted job recovery, preferred file and confirmed source after restart passed");

  const extra = join(root, "QB-002.mkv");
  await writeFile(extra, content);
  const mixed = await api("addVideoFiles", id, [extra, icon]);
  assert.equal(mixed.unmatched, 1);
  assert.equal(mixed.skipped_entries, 1);
  const [duplicate] = await api("pendingFiles", id);
  const [priorMatch] = await api("findMatches", "QB-002");
  const newId = await api("assignFile", id, {
    ...attach,
    code: "QB-002",
    fileId: duplicate.id,
    existingId: null,
  });
  const separate = await api("scrapeMovies", id, [priorMatch.id, newId], false);
  assert.equal(
    separate.failed,
    2,
    "an old unconfirmed single hit cannot disambiguate a later clash",
  );
  assert.equal((await api("getMovie", newId)).title, null);
  const hit = await api("scrapeMovie", id, newId, false);
  assert.equal(hit.candidates.length, 1);
  const confirmed = await api("scrapeMovie", id, newId, false, hit.candidates[0].url);
  assert.equal(confirmed.candidates.length, 0);
  assert.equal((await api("getMovie", newId)).title, "Synthetic /v/three");
  assert.equal(await readFile(extra, "utf8"), content);
  console.log("Mixed drag and local duplicates with a single provider result passed");
  assert.deepEqual(errors, []);
  const log = await readFile(join(data, "logs", "vaultra.log"), "utf8");
  assert.ok(!log.includes("手工标题") && !log.includes("Synthetic /v/"));
  console.log("Root preview, relink check, backup, safety restore and image rendering passed");
  await closeApp();
  await checkUpgrade({
    root,
    closeApp,
    image,
    openApp: async (dir) => {
      const api = await openApp(dir);
      return { api, page };
    },
  });
}

try {
  if (!process.argv.includes("--graphite-only")) await checkLibraryAndUpgrade();
  await checkGraphite({
    root,
    release,
    closeApp,
    launch: async (dir, executable, flags) => {
      const api = await openApp(dir, executable, flags);
      return { page, api, pid: child.pid };
    },
  });
  assert.deepEqual(errors, []);
} finally {
  if (source.listening) {
    source.close();
    source.closeAllConnections();
  }
  await closeApp();
  // Delete only the random directory allocated by this test.
  if (resolve(root).startsWith(join(resolve(tmpdir()), "vaultra-desktop-")))
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
