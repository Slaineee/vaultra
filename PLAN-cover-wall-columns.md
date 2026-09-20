# 修复计划：封面墙改为「每行列数 + 填满宽度」

| 项目 | 内容 |
|---|---|
| 状态 | 代码已完成，待实机验证 |
| 基准版本 | `b6d951c`（行号以此为基准，改动后会漂移，函数名与路径以实际为准） |
| 范围 | 封面墙与列表的尺寸模型、设置存储与迁移、工具栏尺寸控件、相关文档 |
| 不在范围 | 圆角档位调整、卡片事件监听优化、详情面板文案、列表行排版、工具栏折行 |

---

## 一、背景

当前布局是「固定卡片像素 + `floor()` 整数列数 + 左对齐」，右侧会出现最多约 `卡片宽 - 33px` 的空白。实测数据：

- 默认窗口 1440×900，横版：420px 档浪费 **272px**
- 1080P 全屏，横版：420px 档浪费 **316px**，320px 档浪费 **280px**
- 1080P 全屏，竖版：170px 档浪费 **136px**

根因是整数列数的余数，**和滑块粒度无关**。把滑块从四档改成无极调节、或把 `step` 改成 5px/10px，都无法消除空白：无极调节只是把布局缺陷变成"用户自己拖到不浪费为止"的任务，而"刚好填满"的宽度只对当前窗口成立，改一次窗口尺寸就失效。

本方案把「卡片多大」改成「每行几列」，卡片宽度由容器反推并填满整行。

---

## 二、决策摘要

| 决策 | 内容 | 理由 |
|---|---|---|
| 控件语义 | 从「卡片像素」改为「每行几列」 | 媒体墙的用户心智是"一屏几列"；列数与布局一一对应，不存在无效行程 |
| 布局 | `cardWidth = floor((contentWidth - (n-1)G) / n)`，模板用固定像素 | 永远填满；实际宽度永不小于目标；拖动单调 |
| 存储键 | **改用新键** `cover_columns_portrait` / `cover_columns_landscape` | 旧值是 0-3，落在新范围 2-10 内，复用键名会让旧值被误读为新列数 |
| 迁移 | 读取时把旧档位映射为"它当时实际产生的列数" | 迁移后卡片只会变大或不变，不会变小 |
| 旧键 | 保留不删 | 回滚到旧 exe 仍能正常读取 |
| 圆角 | **不在本次范围** | 布局改动会改变实际渲染宽度，与圆角改动混在一起难以判断视觉回归 |

**被否决的替代方案**

1. **无极调节 + 固定像素**：不解决空白，只是把布局缺陷变成用户任务。
2. **无极调节 + 填满宽度**：连续控件配离散结果。以 1080P 全屏横版为例，可实现的卡片宽只有 187/216/255/309/390/525/796 七种，若滑块范围是 240-620，整条轨道只有 4 个有效位置，拖 134px 毫无反应，再拖一下跳 135px。
3. **把余量摊进间距**：2 列时只有一个间距，会变成一道巨大的横沟。
4. **justified 行高不等**：照片墙算法，会破坏封面尺寸一致性，不利于比较与浏览。

---

## 三、迁移映射表

映射规则：**保留旧档位在当前默认窗口下实际产生的列数。**

| 比例 | 旧 index | 旧像素 | 旧实际列数 | 新列数 | 升级后实际宽度 |
|---|---|---|---|---|---|
| 竖版 | 0 | 130 | 8 | **8** | 127（不变） |
| 竖版 | 1 | 170 | 6 | **6** | 175（+5） |
| 竖版 | 2 | 210 | 5 | **5** | 213（+3） |
| 竖版 | 3 | 260 | 4 | **4** | 270（+10） |
| 横版 | 0 | 240 | 4 | **4** | 270（+30） |
| 横版 | 1 | 320 | 3 | **3** | 365（+45） |
| 横版 | 2 | 420 | 2 | **2** | 556（+136） |
| 横版 | 3 | 540 | 2 | **2** | 556（+16） |

新默认值：竖版 **6** 列，横版 **3** 列（对应旧默认 index 1）。

迁移策略的一个附带好处：所有档位升级后卡片宽度**只增不减**，同时空白归零。

---

## 四、实施阶段

### 阶段 1：后端存储与迁移

**`src-tauri/src/store.rs`**

- [x] `UiSettings` 结构体（约 462 行）字段重命名：
      `cover_columns_portrait: i64`、`cover_columns_landscape: i64`
- [x] `ENUM_SETTING_VALUES`（约 1300 行）删除 `cover_size_portrait`、`cover_size_landscape` 两项
- [x] `NUMBER_SETTING_RANGES`（约 1308 行）新增：
    `("cover_columns_portrait", 2, 10)`、`("cover_columns_landscape", 2, 10)`
- [x] `get_ui_settings`（约 1393 行）用迁移逻辑替换 `cover_size` 闭包：

    ```
    读取 cover_columns_<kind>
      → 存在且在 2..=10 内：直接使用
      → 缺失：读旧键 cover_size_<kind>（0..=3），按第三节映射表换算
      → 都缺失：使用新默认值（竖版 6 / 横版 3）
    ```

    **只映射不写回，也不删旧键**，保证可回滚。
- [ ] 测试（约 2387-2403 行）：
  - [x] 默认值断言改为 `cover_columns_portrait == 6`、`cover_columns_landscape == 3`
  - [x] `set_ui_setting(..., "cover_columns_landscape", "3")` 成功；`"1"` 与 `"11"` 失败
  - [x] 新增迁移测试：直接写入旧键 `cover_size_portrait = "3"`，断言读出 `cover_columns_portrait == 4`
  - [x] 保留一条断言：写旧键 `cover_size_portrait` 必须报错，防止脏数据

**`src/lib/types.ts`**（约 83 行）

- [x] 同步改名为 `cover_columns_portrait` / `cover_columns_landscape`

**`src/lib/mock.ts`**（约 126 行与 `set_ui_setting` 分支）

- [x] 默认值改为 6 / 3
- [x] `set_ui_setting` 的数字分支改判新键，并**补上 2-10 的范围钳制**

  > demo 现在完全没有校验。这正是"demo 通过、真机报错"的成因，顺手补掉。

### 阶段 2：布局测量上移到 App

**新增 `src/hooks/use-cover-layout.ts`**：把测量与计算集中到一处，供网格与列表共用。

- [x] 提供 `useCoverLayout({ hostRef, mode, columns })`，返回 `{ contentWidth, cardWidth, effectiveColumns, minColumns, maxColumns }`
- [x] 计算规则：

    ```
    G = 16                       // 间距，与现有 GAP 一致
    GUTTER = 24                  // 与 px-6 一致，抽成共享常量
    contentWidth = hostClientWidth - GUTTER * 2

    MAX_CARD = 竖版 300 / 横版 560
    MIN_CARD = 竖版 110 / 横版 200

    minColumns       = ceil((contentWidth + G) / (MAX_CARD + G))
    maxColumns       = floor((contentWidth + G) / (MIN_CARD + G))
    effectiveColumns = clamp(columns, minColumns, maxColumns)

    cardWidth = floor((contentWidth - (effectiveColumns - 1) * G) / effectiveColumns)
    ```

- [ ] 参考数值（横版）：

    | 窗口 | contentWidth | 允许列数 |
    |---|---|---|
    | 1440×900 | 1128 | 2 - 5 |
    | 1920×1080 | 1608 | 3 - 7 |

**要点**

- [x] 测量的 host 改为**滚动容器**（`App.tsx` 的 `scrollRef`，无内边距），不再测带 `px-6` 的封面墙根节点。这是当前"测量值包含 48px padding"的根因。
- [x] `MIN_CARD` / `MAX_CARD` 防止 2 列产生 796px 巨卡，也防止窄窗口挤出 12 列。
- [x] **用户选择只做显示层钳制，不写回存储**，这样把窗口拉大后原偏好会恢复。
- [x] 删除 `CoverWall` 里现有的 ResizeObserver。

### 阶段 3：封面墙布局

**`src/components/app/cover-wall.tsx`**

```diff
- const cardWidth = spec.presets[clampCoverSize(sizeIndex)];
- const columns = Math.max(1, Math.floor((width + GAP) / (cardWidth + GAP)));
+ const { cardWidth, effectiveColumns } = layout;
  const mediaHeight = Math.round(cardWidth / spec.aspect);
  const rowHeight = mediaHeight + CAPTION_HEIGHT + GAP;

- gridTemplateColumns: `repeat(${columns}, minmax(0, ${cardWidth}px))`
+ gridTemplateColumns: `repeat(${effectiveColumns}, ${cardWidth}px)`
```

- [x] `minmax(0, Npx)` **必须**改成固定像素。保留 `minmax` 会让卡片再次被压缩，问题复发。
- [x] `rowCount`、`virtualizer` 的列数依赖全部改用 `effectiveColumns`
- [x] 骨架屏的 `gridTemplateColumns` 同步改成固定像素
- [x] `Math.floor` 造成的残余 ≤ `列数 - 1` px（最多 9px），忽略即可，不要再分摊到间距

### 阶段 4：列表视图同步

**`src/components/app/movie-list.tsx`**（约 111 行）

```diff
- const cardWidth = spec.presets[clampCoverSize(sizeIndex)];
+ const { cardWidth } = layout;
```

- [x] 行高公式保持不变（`thumbWidth = round(cardWidth * 0.42)` 等）
- [x] 确认取舍：横版 3 列时 `cardWidth ≈ 525`，缩略图约 221×148，行高约 164px
  - 方案 A（推荐）：保持比例，列表行随密度变高，与网格视觉一致
  - 方案 B：给 `thumbWidth` 加上限（如 160），行保持紧凑，但与网格尺寸脱钩
  - 建议先按方案 A 实现，真机确认后再决定

### 阶段 5：控件改造

**`src/components/app/library-header.tsx`**（约 265-278 行）

```diff
- value={[sizeIndex]}
- max={COVER_SIZE_LABELS.length - 1}
- min={0}
+ value={[effectiveColumns]}
+ min={minColumns}
+ max={maxColumns}
  step={1}
- aria-label="封面尺寸"
+ aria-label="每行封面数量"
- {COVER_SIZE_LABELS[sizeIndex]} · {spec.presets[sizeIndex]}px
+ 每行 {effectiveColumns} 列 · 每张 {cardWidth}px
```

- [x] `min/max` 随窗口宽度变化，保证**每一个滑块位置都对应一种真实布局**，这正是无极调节缺失的性质
- [x] 读数由 `App` 传入的 `cardWidth` 得出，显示**实际渲染宽度**，不再出现"显示 170、实际 163"
- [x] Radix Slider 方向键在 `step={1}` 下天然可用，键盘可访问性不变
- [x] `COVER_SIZE_LABELS` 作废可删；`clampCoverSize` 换成 `clampCoverColumns`
- [x] `clampCoverSize` 当前有 4 处调用（`App.tsx`、`library-header.tsx`、`cover-wall.tsx`、`movie-list.tsx`），必须一次性全部替换，否则顶部读数会和墙不一致

### 阶段 6：持久化时机

`src/components/ui/slider.tsx` 已把 `...props` 透传给 Radix Root，因此 `onValueCommit` 直接可用。

- [x] `onValueChange` 只改本地状态，布局立即响应
- [x] `onValueCommit` 才调用 `onSettingsChange` 写库

> 方案 C 下此步可选：有效列数最多 9 种，一次拖动最多 9 次 IPC。但做了更干净，也符合仓库既有规则。

- [x] 把 `virtualizer.measure()` 收敛为在 `effectiveColumns` 或实际 `rowHeight` 变化时触发；窗口尺寸变化但列数不变也会重测，避免旧行偏移造成卡片重叠

### 阶段 7：文档同步

- [x] **`AGENTS.md`**：删除"两种比例各提供四档尺寸（竖版 130/170/210/260px，横版 240/320/420/540px）"，替换为"按每行列数调节，卡片宽度由容器填满；竖版 2-10 列、横版 2-7 列，实际范围随窗口宽度收敛"。同时检查产品 UI 要求中其他提到"尺寸档位 / 四种大小"的段落
- [x] **`DESIGN.md`**：更新 Layout 与 Cover Cards 章节中关于尺寸档位与卡片宽度的描述
- [x] **`MEMORY.md`**：记录旧的"四档像素"要求因 1080P 下右侧大面积留白而废弃

### 阶段 8：验证

**自动（已完成）**

- [x] `npm run build`
- [x] `cd src-tauri && cargo test`（包含新的迁移测试；71 passed / 0 failed / 7 ignored）

**手动，demo 模式（部分完成）**

在 1440×900、1920×1080、1280×800、960×540 四个尺寸下，竖版与横版各遍历全部列数。当前已验证 resize/测量修复和滑块读数，四个目标尺寸的完整实机遍历仍待执行：

- [ ] 四个目标尺寸下右侧残余宽度均不超过约 15px
- [ ] 四个目标尺寸下网格与列表的卡片尺寸一致
- [ ] 拖动窗口改变宽度后重新排布，不出现新的空白
- [x] resize 但列数不变时重新测量虚拟行高，卡片不重叠
- [ ] 滑块每个位置都产生不同的布局，没有"拖了没反应"的位置

**手动，真机 exe（必须）**

- [ ] 从 2 列调到 10 列，重启应用，确认设置保留
- [ ] 确认全程**没有**"偏好设置保存失败"提示
- [ ] 用旧版 exe 生成过 settings 的 data 目录启动新版，确认封面墙密度合理、没有塌陷
- [ ] 2000+ 影片的库，切换列数时滚动流畅

> 真机测试是硬性要求。demo 的 `mock.ts` 没有后端校验，上一个方案正是因此在 demo 下正常、在真机上失败。这次虽然补了 demo 的钳制，但存储层验证只有真机才会跑。

---

## 五、验收标准

1. 任何测试尺寸、任何列数下，右侧未使用宽度不超过 15px。
2. 滑块的每一个位置都对应一种不同的实际布局，不存在无效行程。
3. 网格与列表的卡片尺寸始终一致。
4. 旧版升级后卡片宽度只增不减，密度符合第三节的迁移表。
5. 打包版不存在设置保存失败提示。
6. 旧版 exe 可以回滚读取原有设置（旧键未被删除、未被改写）。

---

## 六、风险与回滚

| 风险 | 缓解 |
|---|---|
| 新键名上线后需要回滚 | 旧键保留且未被改写，旧 exe 可继续读取 |
| 迁移映射不符合预期 | 只影响首次读取；映射范围写进单元测试 |
| 极端窗口下卡片过小或过大 | `MIN_CARD` / `MAX_CARD` 钳制列数范围 |
| 列表行过高 | 先按等比实现，真机确认后再决定是否给缩略图加上限 |
| 与圆角改造互相干扰 | 分成两个提交，先布局后圆角 |

---
