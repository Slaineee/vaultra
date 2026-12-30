import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const dialog = (page: Page) => page.getByRole("dialog").last();
const manage = async (page: Page, tab: string) => {
  await button(page, "更多操作").click();
  await page.getByRole("menuitem", { name: "资料库管理" }).click();
  await page.getByRole("tab", { name: tab }).click();
};
const close = async (page: Page) => {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
};

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto("/");
  await page.locator('.app-foundation[aria-busy="false"]').waitFor();
  await expect(button(page, "打开 ABP-901 详情")).toBeVisible();
});

test("scan opens pending, supports local records, ignore and restore", async ({ page }) => {
  await button(page, "添加").click();
  await page.getByRole("menuitem", { name: "扫描文件夹" }).click();
  await button(page, "查看待处理").click();
  await expect(dialog(page)).toContainText("相机片段.mkv");
  await button(page, "忽略此文件").click();
  await dialog(page).getByText("已忽略", { exact: true }).click();
  await button(page, "恢复到待匹配").click();
  await dialog(page).getByText("待匹配", { exact: true }).click();
  await page.getByRole("radio", { name: "按文件名入库，仅本地管理" }).click();
  await button(page, "本地入库").click();
  await expect(dialog(page)).not.toContainText("相机片段.mkv");
  await close(page);
  await button(page, "打开 相机片段 详情").click();
  await expect(button(page, "刮削元数据")).toBeDisabled();
});

test("same code requires an explicit choice, can attach or split a version", async ({ page }) => {
  await manage(page, "待处理");
  await dialog(page).getByText("ABP-901.mp4", { exact: true }).click();
  await expect(dialog(page)).toContainText("请选择匹配方式");
  await expect(button(page, "确认入库")).toBeDisabled();
  await dialog(page)
    .getByRole("radio", { name: /夏日的最后一天/ })
    .click();
  await button(page, "关联已有作品").click();
  await expect(dialog(page)).not.toContainText("ABP-901.mp4");
  await close(page);
  await button(page, "打开 ABP-901 详情").click();
  await expect(dialog(page)).toContainText("3 个文件");
  await button(page, "拆分匹配").last().click();
  await dialog(page).getByLabel("影片番号").fill("FILE-321");
  await button(page, "拆分为独立作品").click();
  await expect(dialog(page)).toContainText("2 个文件");
  await close(page);
  await expect(button(page, "打开 FILE-321 详情")).toBeVisible();
});

test("multi-criteria presets and category filters are scoped per library", async ({ page }) => {
  await button(page, "组合筛选").click();
  await button(page, "包含剧情").click();
  await button(page, "排除番外").click();
  await page.getByLabel("发行年份下限").fill("2026");
  await page.getByLabel("发行年份上限").fill("2020");
  await expect(dialog(page).getByRole("button", { name: /应用筛选/ })).toBeDisabled();
  await page.getByLabel("发行年份下限").fill("2023");
  await page.getByLabel("发行年份上限").fill("2026");
  await page.getByLabel("方案名称").fill("选片测试");
  await button(page, "保存方案").click();
  await expect(page.getByText("方案已保存")).toBeVisible();
  await dialog(page)
    .getByRole("button", { name: /应用筛选/ })
    .click();
  await expect(button(page, "打开 ABP-901 详情")).toBeVisible();
  await expect(button(page, "打开 ABP-902 详情")).toHaveCount(0);
  await button(page, "清除筛选").click();
  await expect(button(page, "打开 ABP-902 详情")).toBeVisible();
  await button(page, "选片测试").click();
  await expect(button(page, "打开 ABP-901 详情")).toBeVisible();
  await expect(button(page, "打开 ABP-902 详情")).toHaveCount(0);
  await page.locator("[data-library-id='2']").click();
  await expect(page.getByRole("heading", { name: "移动硬盘库" })).toBeVisible();
  await button(page, "组合筛选").click();
  await expect(button(page, "选片测试")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "已保存的方案" })).toContainText("暂无方案");
});

test("select, search, delete and scrape use one visible set", async ({ page }) => {
  await button(page, "批量选择").click();
  await button(page, "选择 ABP-901").click();
  await button(page, "选择 ABP-902").click();
  await page.getByRole("searchbox", { name: /搜索番号/ }).fill("ABP-901");
  await expect(button(page, "取消选择 ABP-902")).toHaveCount(0);
  await expect(page.getByText("已选 1 部")).toBeVisible();
  await button(page, "删除").click();
  await expect(page.getByRole("alertdialog")).toContainText("删除这部影片");
  await page.getByRole("alertdialog").getByRole("button", { name: "取消" }).click();
  await expect(button(page, "退出批量选择")).toBeVisible();
  await button(page, "刮削信息").click();
  await expect(page.getByText(/成功 1 \/ 1/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button(page, "批量选择")).toBeVisible();
});

test("a candidate needs a single choice and retries skip ambiguous records", async ({ page }) => {
  await manage(page, "刮削任务");
  await expect(button(page, "重试异常 · 1")).toBeEnabled();
  await button(page, "选择作品").click();
  await expect(dialog(page)).toContainText("选择正确的作品");
  await dialog(page)
    .getByRole("button", { name: /演示候选 2/ })
    .click();
  await expect(page.getByText(/ABP-903 · JavBus/)).toBeVisible();
  await manage(page, "刮削任务");
  await dialog(page)
    .getByRole("button", { name: /JavDB · #1/ })
    .click();
  await button(page, "重试异常 · 1").click();
  await expect(page.getByText(/成功 1 \/ 1/)).toBeVisible();
});

test("health check can isolate an offline path", async ({ page }) => {
  await manage(page, "健康检查");
  await dialog(page)
    .getByRole("button", { name: /文件失联/ })
    .click();
  await expect(button(page, "打开 FC2-PPV-4312002 详情")).toBeVisible();
  await expect(button(page, "打开 ABP-901 详情")).toHaveCount(0);
});

test("detail links, per-slot protection and playback preference", async ({ page }) => {
  await button(page, "打开 ABP-901 详情").click();
  await button(page, "版本名称").last().click();
  await page.getByLabel("版本名称", { exact: true }).last().fill("4K");
  await button(page, "保存").click();
  await button(page, "设为默认").click();
  await expect(dialog(page).locator("li").filter({ hasText: "4K" })).toContainText("默认播放");
  await button(page, "刮削保护 · 0").click();
  await dialog(page).getByRole("checkbox", { name: "竖版封面" }).click();
  await button(page, "保存保护设置").click();
  await expect(button(page, "刮削保护 · 1")).toBeVisible();
  await button(page, "重新刮削").click();
  await expect(dialog(page)).toContainText("未保护字段");
  await dialog(page).getByRole("button", { name: "取消" }).click();
  await button(page, "示例演员甲").click();
  await expect(page.getByRole("heading", { name: "示例演员甲" })).toBeVisible();
  await button(page, "返回本机影片库").click();
  await expect(page.getByRole("heading", { name: "本机影片库" })).toBeVisible();
});

test("scan rules, backup, restore confirmation and root preview", async ({ page }) => {
  await manage(page, "扫描规则");
  await page.getByRole("checkbox", { name: "MKV" }).click();
  await page.getByLabel("排除文件名关键词").fill("sample");
  await page.getByLabel("试用规则").fill("sample.mkv");
  await button(page, "预览").click();
  await expect(dialog(page)).toContainText("按规则排除");
  await button(page, "保存规则").click();
  await page.getByRole("tab", { name: "迁移与备份" }).click();
  await button(page, "立即备份").click();
  await button(page, "恢复").click();
  await expect(page.getByRole("alertdialog")).toContainText("自动备份当前资料");
  await page.getByRole("alertdialog").getByRole("button", { name: "取消" }).click();
  await button(page, "选择新根目录").click();
  await expect(dialog(page)).toContainText("确认更新影片库路径");
  await dialog(page).getByRole("button", { name: "取消" }).click();
  await page.getByRole("tab", { name: "扫描规则" }).click();
  await expect(page.getByLabel("排除文件名关键词")).toHaveValue("sample");
  await close(page);
  await button(page, "更多操作").click();
  await page.getByRole("menuitem", { name: /全部重新刮削/ }).click();
  await expect(dialog(page).getByRole("checkbox")).toBeChecked();
});

test("source selection persists independently and preserves the verified workflow", async ({
  page,
}) => {
  await button(page, "设置").click();
  await page.getByRole("tab", { name: "刮削来源" }).click();
  const settings = dialog(page);
  await expect(settings.getByRole("radio")).toHaveCount(4);
  for (const name of ["JavBus", "JavLibrary", "JavDB", "Jav321"]) {
    await expect(settings.getByRole("radio", { name, exact: true })).toBeVisible();
  }
  await settings.getByRole("radio", { name: "JavDB", exact: true }).click();
  await settings.getByLabel("JavDB 域名").fill("https://example.invalid");
  await button(page, "保存设置").click();
  await button(page, "设置").click();
  await page.getByRole("tab", { name: "刮削来源" }).click();
  await expect(settings.getByRole("radio", { name: "JavDB", exact: true })).toBeChecked();
  await expect(settings.getByLabel("JavDB 域名")).toHaveValue("https://example.invalid");
  await expect(settings.getByLabel("Jav321 域名")).toHaveValue("https://www.jav321.com");
  await expect(button(page, "验证")).toBeEnabled();
  await button(page, "备份与恢复").click();
  await expect(button(page, "立即备份")).toBeEnabled();
});
