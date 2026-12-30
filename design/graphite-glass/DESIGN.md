---
name: "Vaultra · Graphite Glass 石墨雾银"
description: "Vaultra 0.7.0 的 Windows 本地视频资料库界面"
colors:
  primary: "#d1d2d6"
  brand-strong: "#eaebee"
  background: "#121214"
  surface-nav: "#18181b"
  surface-panel: "#1c1c20"
  surface-raised: "#242427"
  accent: "#2c2c30"
  selected: "#353539"
  lens-thumb: "#49494f"
  foreground: "#f1f1f2"
  muted-foreground: "#aaaab0"
  subtle: "#95959d"
  success: "#8dbba3"
  warning: "#d4b483"
  destructive: "#df8989"
  destructive-foreground: "#240e10"
  danger-over-glass: "#ffb2b2"
  border: "rgb(255 255 255 / 8%)"
  input: "rgb(255 255 255 / 12%)"
  highlight: "rgb(255 255 255 / 20%)"
  sheen: "rgb(255 255 255 / 5%)"
  surface-overlay: "rgb(8 8 10 / 62%)"
  glass-tint: "rgb(30 30 34 / 90%)"
typography:
  title-library:
    fontFamily: '"Segoe UI Variable Display", "Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: "21px"
    fontWeight: 600
    lineHeight: 1.35
  title-detail:
    fontFamily: '"Segoe UI Variable Display", "Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.38
  title-dialog:
    fontFamily: '"Segoe UI Variable Display", "Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.35
  heading-section:
    fontFamily: '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: "16px"
    fontWeight: 550
    lineHeight: "24px"
  body:
    fontFamily: '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  control:
    fontFamily: '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: "13px"
    fontWeight: 400
  label:
    fontFamily: '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: "13px"
    fontWeight: 500
  meta:
    fontFamily: '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: "12px"
    fontWeight: 400
rounded:
  tag: "6px"
  chip: "7px"
  control: "8px"
  nav: "10px"
  cover: "11px"
  base: "12px"
  overlay: "16px"
  dialog: "20px"
  sheet: "22px"
spacing:
  inline: "4px"
  control: "8px"
  row: "12px"
  grid: "16px"
  page: "24px"
  detail: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface-nav}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.brand-strong}"
  button-secondary:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "{colors.selected}"
  button-outline:
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "36px"
  button-ghost:
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "36px"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.destructive-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "36px"
  button-link:
    textColor: "{colors.foreground}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "0"
  input:
    backgroundColor: "{colors.surface-nav}"
    textColor: "{colors.foreground}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "4px 12px"
    height: "36px"
  navigation:
    textColor: "{colors.primary}"
    typography: "{typography.control}"
    rounded: "{rounded.nav}"
    padding: "0 12px"
    height: "36px"
  navigation-current:
    backgroundColor: "{colors.selected}"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
  filter-chip:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.primary}"
    typography: "{typography.meta}"
    rounded: "{rounded.chip}"
    padding: "0 8px"
    height: "26px"
  cover-frame:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.subtle}"
    rounded: "{rounded.cover}"
  dialog:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.dialog}"
    padding: "24px"
  detail:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.foreground}"
    typography: "{typography.control}"
    rounded: "{rounded.sheet}"
    padding: "0"
  menu:
    textColor: "{colors.foreground}"
    rounded: "{rounded.overlay}"
    padding: "5px"
---

# Design System: Vaultra · Graphite Glass 石墨雾银

## Overview

**Creative North Star: "Graphite Glass · 石墨雾银"**

Vaultra 的主界面从当前影片库开始。深石墨底托住封面，雾银标出可操作的控件。片名和番号排在图下，便于连续浏览和逐行核对。

打开详情时，封面移至右侧，取自封面的环境色在标题后方渐隐。关闭后回到原来的浏览位置。设置、编辑与确认沿用中性底色，便于阅读长文本和路径。

**Key Characteristics:**

- 封面优先，工具集中在顶部两行。
- 库和浏览范围各有选中标记。
- 局部折射，静态内容区保持清晰。

## Colors

- **雾银**用于主操作和选中描边。主按钮悬停时提亮到 `brand-strong`，键盘焦点沿用同一亮银色。
- **石墨灰**从内容底、侧栏、面板到浮起的控件逐级变亮。悬停用 `accent`，稳定选中用 `selected`。分隔线弱于输入框边界。
- **文字**按标题、元数据、辅助说明依次使用 `foreground`、`muted-foreground`、`subtle`。菜单和批量栏中的危险操作用更亮的 `danger-over-glass`。

**The Cover Rule.** 界面的彩色区域主要来自作品本身。环境色只进入当前作品的详情顶部，状态色保留给成功、警告和危险操作。

[全局变量](../../src/styles/globals.css)定义默认值。[环境色](../../src/lib/ambient.ts)仅在详情打开后采样已解码的当前封面（24 × 24），忽略过亮、过暗或接近灰色的结果。关闭取色、缺图或取色失败时保留面板底色。

## Typography

沿用 Windows 字体栈，中文回退至微软雅黑 UI 和微软雅黑。库名、详情与对话框标题用 Segoe UI Variable Display，正文使用 Segoe UI Variable。数字用等宽字形，便于对齐计数和时长。

[封面说明](../../src/styles/collection.css)保留两行，片名和元数据各占一行，超长时省略。缺少片名时用番号。[详情标题](../../src/components/app/movie-detail-sheet.tsx)默认最多三行，超出后可展开。长路径和段落允许折行。

## Layout

- [窗口与侧栏](../../src/styles/shell.css)固定标题栏高度（38px）。侧栏展开（224px）或收起（56px）时，主区同步调整。窄栏以库名首字和序号区分库，设置固定在底部。
- [工具栏](../../src/components/app/library-header.tsx)首行放库名或分类、搜索、添加和更多操作。第二行放结果范围、筛选、排序、视图和批量入口。分类关联项和任务进度按需追加。
- [工具栏容器](../../src/styles/toolbar.css)宽度降至 900px 时隐藏部分按钮文字，仅保留首个筛选标签。降至 780px 时隐藏标签组，搜索缩至 200px。降至 635px 时再收起列数和辅助计数，保留操作入口。
- [封面网格](../../src/hooks/use-cover-layout.ts)左右留白与工具栏对齐，列距和行间距相同。竖版（147 / 200）和横版（800 / 535）分别记忆列数，按可用宽度限制在 2–10 列。说明区高 46px，列表行高 88px。
- [右侧详情](../../src/styles/detail.css)距窗口边缘 8px。宽度取窗口的 47%，通常限制在 548–672px，同时保留两侧间距。窗口宽度不超过 1199px 或高度不超过 650px 时，正文边距收至 24px，标题缩至 20px。

## Elevation & Depth

[局部材质](../../src/components/ui/Material.tsx)只承载背景，文字和点击区域独立。滚动超过 6px 后，工具栏底部 48px 显示材质。菜单、批量栏和拖入提示使用玻璃投影。面板采用更深的阴影和暗色遮罩，选中行只需浅投影与顶部细光。

[Glisse 控件](../../src/components/ui/LensControls.tsx)用于分段透镜、列数滑块和开关。默认玻璃模糊 20px，折射弯曲度 0.46，色散为零。控件可局部覆盖这些值。按[设备与系统偏好](../../src/hooks/use-motion-mode.ts)回退，折射不可用时用磨砂，无模糊支持、减少透明度、高对比度或强制颜色时用实色。回退不改写偏好。

**The Focus Rule.** 悬停可见的操作也要能用键盘聚焦。收起标签时保留可访问名称，弹层关闭后尽量把焦点还给触发控件。

默认焦点轮廓宽 2px、外移 2px，封面焦点向内绘制。强制颜色模式使用系统高亮标出焦点和选中态。

## Shapes

控件采用小圆角，导航行与封面略大。封面只裁切图像区域，图下文字直接排在内容底上。菜单、居中对话框和右侧详情依次加大圆角。搜索框与分段控件采用胶囊形，封面播放按钮为圆形。

## Components

- [按钮](../../src/components/ui/button.tsx)默认高 36px，有图标时水平内边距 12px，纯文字为 16px。主操作用雾银实底，次要操作用灰底或描边，取消和工具栏操作用透明底。危险确认用红底深字。
- [输入框与弹层](../../src/styles/controls.css)使用细边界。输入框聚焦时显示雾银边框与柔和外圈，错误时改为危险色。[设置](../../src/styles/dialogs.css)按行排列说明和控件，标签页以底线标明当前位置。
- [导航](../../src/components/app/app-sidebar.tsx)用 Motion 分别移动库与浏览项的选中背景。按 Ctrl+B 收放侧栏，Alt+↑/↓ 调整库顺序。Ctrl+K 聚焦[搜索](../../src/components/app/LibrarySearch.tsx)，输入法组词结束后提交，Esc 清空。筛选标签可逐个移除。
- [封面](../../src/components/app/cover-card.tsx)悬停或聚焦时上移 2px，显示时长和播放入口。批量模式改用勾选与描边，底部弹出[操作栏](../../src/components/app/SelectionBar.tsx)。「暂无封面」与「封面读取失败」分别提示缺图和读取异常。
- [网格与列表](../../src/components/app/cover-wall.tsx)共用滚动容器和锚点。TanStack Virtual 独占行位移，切换视图只淡入集合。[共享封面](../../src/hooks/use-shared-cover.ts)仅在同图、源图已就绪且两端可见时，用一张临时图片在集合与详情之间过渡。
- [动效时间](../../src/lib/motion.ts)同时供 Motion 与 CSS 使用。菜单和对话框由 CSS 控制进出，详情展开 280ms，共享封面进入 340ms、返回 200ms，环境色淡入 480ms。减少动效时跳过共享过渡和移动高亮，分段、开关和滑块换用普通控件。

## Do's and Don'ts

- **Do** 按当前库展示分类、已保存的筛选和默认文件路径。批量操作只统计当前结果中仍选中的作品。
- **Do** 在确认框中说明作用范围。删除影片保留原视频和其他库仍引用的资料，恢复备份会替换全部库。
- **Do** 用键盘复测搜索、菜单、列数、二级确认与焦点恢复，同时检查窄窗口、高对比度和减少动效。

- **Don't** 不要在资料库首页添加营销横幅或替换应用图标。
- **Don't** 不要给虚拟行叠加 Motion 的布局动画，也不要为每张静止封面创建折射层。
- **Don't** 不要从视频抽帧或用另一比例补缺图。封面加载和取色均沿用受限的本地读取路径。

数据与权限边界见[协作指南](../../AGENTS.md)，回归场景见[验收记录](../../PLAN.md)。本地配套文件 `.impeccable/design.json` 提供组件预览、阴影、动效和断点，色阶仅供预览。日常开发以[根目录设计规范](../../DESIGN.md)为准。
