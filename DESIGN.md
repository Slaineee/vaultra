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
  switch-on: "#788594"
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
  glass-tint: "#17171b"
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
  sm: "8px"
  control: "14px"
  cover: "14px"
  overlay: "20px"
  panel: "24px"
  window: "28px"
  pill: "999px"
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
    rounded: "{rounded.pill}"
    padding: "8px 12px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.brand-strong}"
  button-secondary:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "8px 12px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "{colors.selected}"
  button-outline:
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "8px 12px"
    height: "36px"
  button-ghost:
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
    height: "36px"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.destructive-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "8px 12px"
    height: "36px"
  button-link:
    textColor: "{colors.foreground}"
    typography: "{typography.control}"
    rounded: "{rounded.pill}"
    padding: "0"
  input:
    backgroundColor: "{colors.surface-nav}"
    textColor: "{colors.foreground}"
    typography: "{typography.control}"
    rounded: "{rounded.pill}"
    padding: "4px 12px"
    height: "36px"
  navigation:
    textColor: "{colors.primary}"
    typography: "{typography.control}"
    rounded: "{rounded.pill}"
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
    rounded: "{rounded.pill}"
    padding: "0 10px"
    height: "26px"
  cover-frame:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.subtle}"
    rounded: "{rounded.cover}"
  dialog:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.panel}"
    padding: "24px"
  detail:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.foreground}"
    typography: "{typography.control}"
    rounded: "{rounded.overlay}"
    padding: "0"
  menu:
    textColor: "{colors.foreground}"
    rounded: "{rounded.overlay}"
    padding: "6px"
---

# Design System: Vaultra · Graphite Glass 石墨雾银

## Overview

本规范说明 Vaultra 的桌面布局、配色、控件和交互。产品范围见 [PRODUCT.md](PRODUCT.md)。设计与评审时须遵守下文的 [Apple 官方设计规范](#apple-官方设计规范)。涉及[液态玻璃](#液态玻璃)时还须遵守 `$liquid-glass` 技能。

Vaultra 的主界面从当前影片库开始。深石墨底托住封面，雾银标出可操作的控件。片名和番号排在图下，便于连续浏览和逐行核对。

- 封面优先，工具集中在顶部两行。
- 库和浏览范围各有选中标记。
- 局部折射，静态内容区保持清晰。

## Apple 官方设计规范

新增、修改或评审界面时，先按 [Apple 人机界面指南（Human Interface Guidelines，HIG）](https://developer.apple.com/design/human-interface-guidelines/)区分阅读内容与操作控件，再选择背景。液态玻璃和实色两种模式都要保证文字清晰、操作可辨、焦点可见。

| 场景 | Apple 官方指导 | Vaultra 在 Windows 上的要求 |
| --- | --- | --- |
| 内容与导航 | [材质指南](https://developer.apple.com/design/human-interface-guidelines/materials)区分内容层和浮在上方的操作层。[WWDC25 设计原则](https://developer.apple.com/videos/play/wwdc2025/219/?time=631)明确建议避免玻璃叠玻璃 | 侧栏、封面墙和正文使用普通背景。玻璃集中在搜索、按钮、选项和临时操作上。玻璃控件的父容器不再铺玻璃 |
| 工具栏 | [工具栏指南](https://developer.apple.com/design/human-interface-guidelines/toolbars)建议按用途组织操作，相关图标按钮可共享背景 | 窗口控制、批量操作各自成组，液态模式下组内按钮共享一块玻璃。两行工具栏共用无框布局，不加整条透明矩形底板 |
| 滚动边缘 | [滚动视图指南](https://developer.apple.com/design/human-interface-guidelines/scroll-views)优先推荐系统自动样式。密集工具栏或固定表头可用较鲜明的边界。选用柔和边缘时要在多种背景上验证可读性 | 液态模式下，工具栏和详情紧凑标题使用柔和边缘。只让滑到控件下方的内容逐渐模糊、淡出，保持文字和控件清晰。回顶时撤去效果 |
| 阅读面板 | 文字较多的浮层适合用 [`regular` 材质](https://developer.apple.com/design/human-interface-guidelines/materials)维持对比度。Apple 的[全高面板示例](https://developer.apple.com/videos/play/wwdc2025/323/?time=380)展示了面板展开时逐渐变为不透明的做法 | 设置、演员等分类目录、组合筛选、资料库管理和影片详情正文统一使用不透明石墨底。封面环境色只在图片附近渐隐，进入正文前完全消退 |
| 媒体上的控件 | [`clear` 材质](https://developer.apple.com/design/human-interface-guidelines/materials)仅适用于图像丰富的背景。亮图上可局部压暗以衬托图标 | 液态模式下，封面播放键使用玻璃按钮。封面下缘局部压暗，确保浅色、深色和图案复杂的封面上都能辨认播放图标和时长 |
| 转场与定位 | [转场连续性](https://developer.apple.com/videos/play/wwdc2024/10145/?time=94)帮助用户看清打开的内容来自哪里 | 打开和关闭详情时保留网格或列表中的原图，用副本过渡，避免原位闪黑。关闭后恢复浏览位置和焦点 |
| 悬停提示 | [操作提示](https://developer.apple.com/design/human-interface-guidelines/offering-help)应简短、临时，并与控件当前状态相关 | 收放侧栏时清除旧提示。折叠后仅在重新悬停或键盘聚焦时显示图标名称，始终保留可访问名称 |
| 可访问性 | [无障碍指南](https://developer.apple.com/design/human-interface-guidelines/accessibility)要求保持前景与背景的对比度，并尊重减少动效等系统偏好 | 高对比度、强制颜色或减少透明度时使用实色。减少动效时跳过页面位移、缩放和共享封面过渡。用键盘仍能完成搜索、筛选、播放和返回 |

表中的石墨底、柔和边缘和下文的像素值是 Vaultra 的桌面设计选择。Apple 的 `regular` 和 `clear` 描述系统材质，代码中的参数以[液态玻璃技能](#液态玻璃)为准。可读性不足时，先调整内容背景、控件分组或滚动边缘，再按[界面验收清单](PLAN.md#石墨雾银界面验收)复测。

## 液态玻璃

**所有液态玻璃组件的选型、组合、材质、尺寸和动效只按 `$liquid-glass` 执行。** 这是 [Liquid Glass UI 官方提供的技能](https://liquidglass.onemorethink.dev/docs/ai)。读取方式见[协作指南](AGENTS.md#文档读取规则)。其他设计技能、旧版样式和现有封装都不能覆盖它的规则。

- 先按操作意图选组件，再查技能内的 `references/components.md`，沿用示例的导入方式、参数和组合。文案、数据和操作接入 Vaultra 的真实业务。少量操作、带分组或单选项的菜单、表单字段选值要分别判断。
- 组合工具栏或整页控件前先读 `references/layout.md`。由技能决定玻璃的使用位置、同排尺寸和按钮间距。侧栏和长内容面板保持普通背景，玻璃只用于操作层。同组按钮共享一块玻璃，组内按钮不再单独折射。[短表单](src/components/ui/ShortFormDialog.tsx)在对话框内保留普通输入框。独立确认使用技能的警告框组合，取消在前，用户主动发起的删除使用实心确认按钮。
- 复用[官方组件源码](src/components/liquid-glass/)，安装或升级也按技能原样引入。只通过技能允许的公开参数、`className` 和 `--glass-tint` 适配。禁止修改上游文件、自制折射或用模糊滤镜模拟玻璃。
- 本文开头的 YAML、下文的圆角和时长用于应用外框、普通控件及页面过渡。玻璃组件自行处理形状、手势、动画和 WebGL2 不可用时的显示。现有版本的接入细节见[维护笔记](MEMORY.md#石墨雾银界面与兼容性)。

## Colors

- **雾银**用于主操作和选中描边。主按钮悬停时提亮到 `brand-strong`，键盘焦点沿用同一亮银色。
- **石墨灰**从内容底、侧栏、面板到浮起的控件逐级变亮。悬停用 `accent`，稳定选中用 `selected`。分隔线弱于输入框边界。
- **文字**按标题、元数据、辅助说明依次使用 `foreground`、`muted-foreground`、`subtle`。菜单和批量栏中的危险操作用更亮的 `danger-over-glass`。

**The Cover Rule.** 界面的彩色区域主要来自作品本身。环境色只进入当前作品的详情封面周围，状态色保留给成功、警告和危险操作。

[全局变量](src/styles/globals.css)定义默认值。[环境色](src/lib/ambient.ts)仅在详情打开后采样已解码的当前封面（24 × 24），忽略过亮、过暗或接近灰色的结果。关闭取色、缺图或取色失败时保留面板底色。

## Typography

沿用 Windows 字体栈，中文回退至微软雅黑 UI 和微软雅黑。库名、详情与对话框标题用 Segoe UI Variable Display，正文使用 Segoe UI Variable。数字用等宽字形，便于对齐计数和时长。

[封面说明](src/styles/collection.css)保留两行，片名和元数据各占一行，超长时省略。缺少片名时用番号。[详情标题](src/components/app/movie-detail-sheet.tsx)默认最多三行，超出后可展开。长路径和段落允许折行。

## Layout

- [侧栏](src/styles/shell.css)贯穿窗口左侧，顶部放品牌，底部固定设置和收放按钮，中间导航独立滚动。展开宽 224px，收起宽 56px，窄栏以库名首字和序号区分库。
- [工具栏](src/components/app/library-header.tsx)距窗口顶部 16px，两行各高至少 40px，行间距 12px。首行依次放库名或分类、搜索、添加、更多操作和[窗口控制组](src/components/app/app-title-bar.tsx)。拖动品牌、标题或首行留白可移动窗口，双击切换最大化。输入框和按钮各自响应操作。
- 第二行放结果范围、筛选、排序、视图和批量入口。分类关联项和任务进度按需追加。[主区容器](src/styles/toolbar.css)宽度降至 1010px 时隐藏部分按钮文字，仅保留首个筛选标签。降至 840px 时隐藏标签组，搜索缩至 208px。降至 740px 时隐藏辅助计数并收紧控件间距，保留列数调节。
- [封面网格](src/hooks/use-cover-layout.ts)左右留白与工具栏对齐，列距和行间距相同。竖版（147 / 200）和横版（800 / 535）分别记忆列数，按可用宽度限制在 2–10 列。说明区高 46px，列表行高 88px。
- [右侧详情](src/styles/detail.css)距窗口边缘 8px。宽度取窗口的 47%，通常限制在 548–672px，同时保留两侧间距。窗口宽度不超过 1199px 或高度不超过 650px 时，正文边距收至 24px，标题缩至 20px。

## Elevation & Depth

工具栏保持无框。滚动超过 6px 后，[柔和滚动边缘](src/styles/toolbar.css)让两行和追加行下面的内容逐渐模糊、淡入页面底色。详情原片名的最后一行滚出视口后才显示紧凑标题，沿用同样的过渡，不加底线或矩形玻璃。向上滚动让原片名重新可见时收起紧凑标题。实色下用相应的页面或面板底色遮住滚过的内容。

WebView2 用两档背景模糊和渐变遮罩近似[柔和滚动边缘](#apple-官方设计规范)的可变模糊。边缘只处理滚动内容，不挂载玻璃组件，不附带折射、轮廓、阴影，也不拦截指针操作。

设置只提供液态玻璃和实色，可即时预览，取消后恢复。[减少透明度、高对比度或强制颜色](src/hooks/use-motion-mode.ts)时回退到实色，保留用户偏好。

**The Focus Rule.** 悬停可见的操作也要能用键盘聚焦。收起标签时保留可访问名称，弹层关闭后尽量把焦点还给触发控件。

默认焦点轮廓宽 2px、外移 2px，封面焦点向内绘制。强制颜色模式使用系统高亮标出焦点和选中态。

## Shapes

窗口、内容区与普通控件共用[全局圆角变量](src/styles/globals.css)。相邻轮廓用相同圆心，让外圈半径等于内圈半径加间距。下表不用于强制覆盖玻璃组件的圆角。

| 位置 | 半径与用法 |
| --- | --- |
| 窗口 | 常规窗口 28px，圆角外透明。最大化时改为直角，遮罩跟随窗口 |
| 侧栏和详情 | 侧栏和详情用 20px，距相邻窗口边缘 8px。收起后，56px 宽的侧栏两侧各留 8px，背景两端半圆 |
| 对话框和菜单 | 居中对话框 24px。菜单 20px，内缩 6px 的菜单项 14px |
| 内容 | 封面、列表行、分类结果和多行文本框 14px，列表缩略图 8px。仅图像区域裁切，图下文字直接排在内容底上 |
| 单行控件与标签 | 按钮、输入框、下拉触发器、导航项、分段控件、筛选标签和详情关联标签用胶囊形。等宽高的图标按钮呈圆形 |

## Components

通过[公共组件](src/components/ui/)统一材质切换、键盘交互和焦点管理。下列要求描述 Vaultra 的操作行为，玻璃控件按[液态玻璃](#液态玻璃)一节选用。

- [普通按钮](src/components/ui/button.tsx)默认高 36px，主操作用雾银底，危险确认用红底深字。[主页和分类搜索](src/components/app/LibrarySearch.tsx)在输入法组词结束后提交，Esc 清空。Ctrl+K 聚焦主页搜索。
- [操作菜单](src/components/ui/dropdown-menu.tsx)和[下拉选择](src/components/ui/select.tsx)只滚动内部选项。关闭后将焦点还给触发控件，选择后打开新面板时将焦点交给新面板。
- [分类、组合筛选和资料库管理](src/components/ui/dialog.tsx)打开后保持键盘焦点在对话框内。只滚动内容区，控件阴影延伸出的像素不应让外框横向滚动。设置预览切换材质时保留表单草稿、滚动位置和当前焦点。
- [视图与列数](src/components/ui/LensControls.tsx)切换时保留当前作品的位置。拖动列数时读数即时更新，松开提交，键盘操作时显示焦点环。
- [导航](src/components/app/app-sidebar.tsx)用 Motion 分别移动库与浏览项的选中背景。按 Ctrl+B 收放侧栏，Alt+↑/↓ 调整库顺序。切换布局时保留触发按钮的键盘焦点，清除旧提示。
- [封面](src/components/app/cover-card.tsx)悬停或键盘聚焦时只放大图像至 102.5%。点击区域保持原位，封面下缘局部压暗，播放按钮与时长一起淡入，移出时一起淡出。静止封面不分配播放画布。批量模式改用勾选与描边，底部弹出[操作栏](src/components/app/SelectionBar.tsx)。「暂无封面」与「封面读取失败」分别提示缺图和读取异常。
- [网格与列表](src/components/app/cover-wall.tsx)共用滚动容器和锚点。TanStack Virtual 独占行位移，切换视图只淡入集合。[共享封面](src/hooks/use-shared-cover.ts)仅在同图、源图已就绪且两端可见时，用一张临时图片在集合与详情之间过渡。原图已离屏时直接关闭详情，焦点返回集合。
- [应用动效时间](src/lib/motion.ts)供 Motion、CSS 和 Web Animations 共用。详情展开 280ms，共享封面进入 340ms、返回 200ms，环境色淡入 480ms。减少动效时跳过页面移动、缩放和共享过渡，保留选中状态和键盘反馈。玻璃控件自身的动画遵循技能和系统偏好。

## Do's and Don'ts

- **Do** 按当前库展示分类、已保存的筛选和默认文件路径。批量操作只统计当前结果中仍选中的作品。
- **Do** 在确认框中说明作用范围。删除影片保留原视频和其他库仍引用的资料，恢复备份会替换全部库。
- **Do** 用键盘复测搜索、菜单、列数、二级确认与焦点恢复，同时检查窄窗口、高对比度和减少动效。

- **Don't** 不要在资料库首页添加营销横幅或替换应用图标。
- **Don't** 不要给虚拟行叠加 Motion 的布局动画，也不要为每张静止封面创建折射层。
- **Don't** 不要从视频抽帧或用另一比例补缺图。封面加载和取色均沿用受限的本地读取路径。

数据与权限边界见[协作指南](AGENTS.md)，材质降级与封面缓存的实现依据见[维护笔记](MEMORY.md)，界面回归场景见[验收记录](PLAN.md)。
