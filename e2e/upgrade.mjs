// Exercise the release executable's real startup path with a pre-upgrade
// synthetic installation. No local collection, real metadata or media required.
import assert from "node:assert/strict";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

export async function checkUpgrade({ root, openApp, closeApp, image }) {
  const data = join(root, "upgrade", "data");
  const library = join(root, "旧版影片库");
  const cover = "TEST-021_portrait.png";
  const path = join(library, "TEST-021-CD1.mp4");
  const pending = join(library, "未匹配的文件.mov");
  await mkdir(join(data, "covers"), { recursive: true });
  await mkdir(library);
  await writeFile(join(data, "covers", cover), image);
  await writeFile(path, "unchanged");
  await writeFile(pending, "pending");
  const baseline = await readFile(
    resolve("src-tauri/src/store/migrations/001_baseline.sql"),
    "utf8",
  );
  const db = new DatabaseSync(join(data, "vaultra.db"));
  try {
    db.exec(baseline);
    db.exec("PRAGMA user_version = 1");
    db.prepare("INSERT INTO libraries (id,name,path) VALUES(8,'旧版测试',?)").run(library);
    db.prepare(
      "INSERT INTO movies (id,code,title,cover_portrait) VALUES(42,'TEST-021','手工旧标题',?)",
    ).run("Z:/previous/location/data/covers/" + cover);
    db.prepare(
      "INSERT INTO files (id,library_id,movie_id,path,is_primary) VALUES(20,8,42,?,1)",
    ).run(path);
    db.prepare("INSERT INTO unmatched_files(library_id,path,file_name) VALUES(8,?,?)").run(
      pending,
      "未匹配的文件.mov",
    );
    db.exec(
      "INSERT INTO actors (id,name) VALUES (12,'合成测试演员'); INSERT INTO movie_actors (movie_id,actor_id) VALUES (42,12);",
    );
  } finally {
    db.close();
  }
  const { api, page } = await openApp(data);
  assert.match(await api("dbSelfTest"), /schema_version=7,/);
  const settings = await api("getUiSettings");
  assert.equal(settings.material_mode, "liquid");
  assert.equal(settings.ambient_color, true);
  assert.equal(settings.remember_sidebar, true);
  assert.equal(settings.sidebar_collapsed, false);
  const detail = await api("getMovie", 42);
  assert.equal(detail.title, "手工旧标题");
  assert.equal(detail.actors, "合成测试演员");
  assert.deepEqual(detail.locked_fields, ["cover_portrait"]);
  assert.deepEqual(await readFile(detail.cover_portrait), image);
  // A relocated application's canonical covers directory still supports the
  // asset protocol. Its media directory must never be served as a cover.
  const coverNode = page.locator('[data-movie-id="42"] img[data-cover-state="ready"]');
  await coverNode.waitFor({ state: "visible" });
  assert.equal(
    await coverNode.evaluate(
      (node) => node.naturalWidth === 32 && node.src.startsWith("http://asset.localhost/"),
    ),
    true,
  );
  await assert.rejects(async () => api("coverDataUrl", path));
  assert.equal((await api("pendingFiles", 8)).length, 1);
  const [file] = await api("getMovieFiles", 42, 8);
  assert.equal(file.id, 20);
  assert.equal(file.part, 1);
  assert.equal(file.is_primary, true);
  await api("scanLibrary", 8);
  assert.equal((await api("listMovies", 8)).length, 1);
  assert.equal((await api("pendingFiles", 8)).length, 1);
  assert.equal((await api("createBackup")).covers, 1);
  // WebView2 may serve a native asset before a Playwright route sees it.
  // Block only cover URLs in the test renderer, before its network dispatch.
  // A reload discards the test's temporary bridge, so run this last.
  const cdp = await page.context().newCDPSession(page);
  let rejected = 0;
  try {
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.setBlockedURLs", { urls: ["http://asset.localhost/*"] });
    cdp.on("Network.loadingFailed", ({ type, blockedReason }) => {
      if (type === "Image" && blockedReason === "inspector") rejected++;
    });
    await page.reload();
    await coverNode.waitFor({ state: "visible" });
    assert.ok(rejected > 0, "The test renderer must actually reject the asset request");
    assert.equal(
      await coverNode.evaluate(
        (node) => node.naturalWidth === 32 && node.src.startsWith("data:image/png;base64,"),
      ),
      true,
    );
  } finally {
    await cdp.detach();
  }
  console.log(
    "WebView2: relocated asset, validated inline fallback and denied video access passed",
  );
  await closeApp();
  const backups = (await readdir(data)).filter((name) => /^vaultra\.before-v7-.*\.db$/.test(name));
  assert.equal(backups.length, 1);
  const original = new DatabaseSync(join(data, backups[0]), { readOnly: true });
  try {
    assert.equal(original.prepare("PRAGMA user_version").get().user_version, 1);
    assert.equal(
      original.prepare("SELECT title FROM movies WHERE id=42").get().title,
      "手工旧标题",
    );
  } finally {
    original.close();
  }
  assert.deepEqual(await readdir(library).then((rows) => rows.sort()), [
    "TEST-021-CD1.mp4",
    "未匹配的文件.mov",
  ]);
  assert.equal(await readFile(path, "utf8"), "unchanged");
  assert.equal(await readFile(pending, "utf8"), "pending");
  console.log(
    "v1 desktop upgrade, cover rebasing, stable IDs, relationships and private backup passed",
  );
}
