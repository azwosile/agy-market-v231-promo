# AGY Market `v2.3.1` × Antigravity 近一月更新适配 — 分镜与制作蓝图 (`storyboard.md`)

> **目标版本**：`AGY Market v2.3.1`（`4a37f95`）+ 线上实时目录 `agy-market-catalog`（**`1,366`** 款插件：Track-1 认证 `60` + Track-2 社区 `1,306`）+ `Wallpaper Prism v2.6.0`（`9de83b1`，Act 5 末尾 `4–5s` 实渲彩蛋）  
> **对标宿主更新**：Antigravity App `v2.34.0` → **`v2.43.1`**、CLI `v1.5.14` → **`v1.5.30`**（近一月 5 项生态更新同步适配）  
> **母带规格**：`1920×1080 @ 60fps` · `H.264 High@4.2 (yuv420p, bt709, +faststart)` · `AAC-LC 48kHz Stereo ~192kbps (-14.04 LUFS / -1.82 dBTP)`  
> **实测成片时长**：**`104.625s`**（`01:44` / **`6,278` 帧 @ 60fps**，以定稿 `audio/timeline.json` 为唯一真值：6 幕 15 句，`490` 语音单位 / 均速 `4.68 u/s`；Act 1 `0.000–15.569s` · Act 2 `15.569–25.040s` · Act 3 `25.040–50.546s` · Act 4 `50.546–69.298s` · Act 5 `69.298–89.067s` · Act 6 `89.067–104.625s`）  
> **基准 BGM**：`audio/MIMI - Mashmary (Off Vocal).mp3`（原曲署名：`MIMI (mimi_music) - マシュマリー / Mashmary (Off Vocal)`；实测精确 **`181.99 BPM`**，定稿下拍起点 `bgmStartSec: 38.110s`，Chorus 1 于视频 `25.19s` 落入 Act 3，Chorus 2 于 `85.04s` 托举 Act 6，叠加 5 款 48kHz 程序化 UI 音效）  
> **配音方案**：Fish Audio `s3-pro-free`（HTTP Header `model: s3-pro-free`，`referenceId: 0f08cacd3e354471a4b94dd00b4cc4a3`，原生语速 `1.0x`，已完成 Stage 1 声学 + Stage 2 本地 `faster-whisper` ASR + Stage 3 15/15 逐句耳检定稿）  
> **渲染管线**：Google Colab GPU 云端优先（优先尝试 `L4`/`A100`，配额不足时诚实一次性回退 `T4`；`127.0.0.1` loopback HTTP 主通道 + CDP Fetch 回退；先跑 `--benchmark` 验证 `gl=egl` 与 `h264_nvenc`；8-chunk 断点续传 + `17 MiB` 分片回传）

---

## 1. 叙事调性、核验数据与诚实披露原则

本片延续 `agy-market-intro` `v1.0.0` 的**冷静、客观、简洁、易懂**风格，不使用夸大修饰词，也不干念技术更新日志：

1. **新老兼顾的清晰定位**：
   - **Act 1 前 3 秒**直接向新观众交代「开源侧边栏插件市场 AGY Market 升至 v2.3.1」与 Antigravity 寻找社区扩展、`/theme` 原生主题的痛点，随后概览近一月官方更新对齐。
   - **Act 4 / Act 5 口播只讲用户收益**，具体技术文件名与路径（`mcp.json`、`hooks.json`、`.antigravity-plugin/plugin.json`、`~/.agents/skills`、`Inline ≤10000px when scrollable:false`）统一下沉至画面 HUD 标牌，听感自然顺畅。
2. **全片核验指标（2026-12-28 实时目录快照）**：
   - 收录总数：**`1,366`** 款（Track-1 认证 **`60`** + Track-2 社区 **`1,306`**；口播统一表述为「一千三百多款 / `1,300+`」）。
   - 原生主题（`native-theme`）：**`127`** 款，其中 **`125`** 款自带原生壁纸（`hasWallpapers: true`）。
   - MCP 应用界面（`mcp-app`）：**`63`** 款。
   - 宿主审核提示（`reviewReasons > 0`）：**`98`** 款（`local-hooks` `97` 款、`mcp-variables` `3` 款，2 款同时命中）。
   - 定时自动化（`scheduled-automation`）：线上当前实测 **`0`** 款。
   - 冲突雷达与防撞库：**`176`** 个官方保留名防撞、`21` 个内置技能、`~/.agents/skills` 路径体检。
   - 宽屏 3 列避让：底部实测预留 **`124px`** 安全留白，完整避开悬浮输入框（`Floating Composer`）。
3. **两项必须透明披露的演示处理**：
   - **Act 4 `scheduled-automation` 诚实演示**：因扫描器与 `⏰ 定时自动化` 徽章已在 `v2.3.1` 就绪，但当前线上目录实测为 **`0`** 款，Act 4 同屏展示 3 枚新徽章时使用 1 条脱敏预览条目 **`Repo Pulse Cron`**（`builtin: "schedule"`，替换尾部不可见条目以维持总数精确为 `1,366`），并在卡片与 HUD 明确标注 **`能力演示 · 线上 0 款`**，绝不虚报线上数量。
   - **Act 5 `Wallpaper Prism v2.6.0` 真机实渲彩蛋**：严格控制在 **`4–5s`（仅 1 句 `13_prism_cameo`，`24` 语音单位 <= `25`）**，通过扩展 `/hub?mode=prism-v26` 静态壳加载真实 `v2.6.0` `wallpaper-inject.js` 实时渲染官方 `/theme` 无损共存效果（绝不贴静态假图）。
4. **供应链安全与文案红线**：
   - 全片所有安装命令一律锁死为 **`npx --yes github:azwosile/agy-market`**（避免与无关 npm 同名包混淆）。
   - 全片面向观众统一使用 **`Sidebar 侧边栏`** / **`Sidebar Panel`**、**`纯声明式技能`**、**`Plugins (Customizations)`**，杜绝旧版内部侧栏术语、零令牌旧文案、常驻重启标签及聊天药丸复制弹窗。
   - 明确声明 AGY Market 为独立社区开源项目，非 Google LLC 官方附属；全仓零个人用户名、零盘符绝对路径、零 API Key / PAT / 个人邮箱，动态底景严格采用已核验的全年龄 SFW《崩坏3》60fps 帧序列。

---

## 2. 七层舞台架构与移动端可读性设计 (`scene/`)

`scene/index.html`、`scene/styles.css`、`scene/webgl-prism.js` 与 `scene/choreography.js` 维持确定性 `1920×1080 @ 60fps` 渲染架构，并迁入 v2 视觉稳定性修复：

| 渲染层 | 节点 / 模块 | 核心职责与 v2.3.1 升级要点 |
|---|---|---|
| **Layer 0 · WebGL2 光学底景** | `<canvas id="webgl-bg">` | GLSL ES 3.00 极光焦散、菲涅尔折射环与散景光斑，仅由 `audio/bgm-energy.json` 驱动光学辉光与极光律动，不干扰前景文字与窗口缩放。 |
| **Layer 1 · SFW 动态底景与对比压暗** | `<canvas id="honkai-ambient">` + `.ambient-scrim` | 复用 721 帧全年龄《崩坏3》60fps 帧序列；在 **Act 3（主题色卡）** 与 **Act 4（浅色模式）** 动态加深 `.ambient-scrim` 毛玻璃压暗并配合外框阴影，保证 B 站手机端高对比可读。 |
| **Layer 2 · 3D 摄像机与真实双窗体** | `#market-window` (`/market`) & `#hub-window` (`/hub?mode=prism-v26`) | • 解除旧版 2 列 `!important` 锁与 4 层浅色硬编码（切浅色时清空深色 inline CSS 变量），Act 5 宽屏拓宽至 `1280px` 稳定呈现原生 3 列与真实 `124px` 底部留白；<br>• 窄侧栏特写（Act 3 色板/2×2 抽屉、Act 4 三枚新徽章）采用 **`1.35×–1.55×` 局部聚焦放大 / 双联构图**；<br>• 移除节拍瞬态 `camScale` 抖动，保持跨镜头平滑插值与 `scrollbar-gutter: stable`。 |
| **Layer 3 · 液态玻璃 HUD 信息层** | `.hud-layer` | 承接 Act 1 版本时间轴、Act 2 `852 → 1,366` 统计滚轮、Act 3 静态门禁护盾、Act 4/5 全部技术文件名（`mcp.json` / `hooks.json` / `.antigravity-plugin` / `~/.agents/skills`）及 Act 6 确定性自更新与终端命令卡。 |
| **Layer 4 · 零漂移局部光标** | `#market-cursor` & `#market-ripple-1..3` | 直接挂载于 `#market-viewport` 内部（与 `#market-frame` 共享 1:1 局部坐标系，尖端偏移 `(-5px, -3.5px)`），在 `await reconcileMarketUI(...)` 完成后解析目标坐标并按节拍缓存，彻底消除 3D 透视漂移。 |
| **Layer 5 · 安全区字幕** | `.subtitle-layer` | 固定居中底部安全带，避让 B 站右下角播放器控件，同步输出外挂 `.srt` CC 字幕。 |
| **Layer 6 · 转场与尾帧收束** | `#chromatic-wipe` / `#outro-fade` | 幕间柔和色散擦屏与结尾 `2.5s` 随音乐淡出收束。 |

### Act 5 `/hub?mode=prism-v26` 实渲 5 项 DOM 契约（真实 `Wallpaper Prism v2.6.0`）

| # | 静态壳 DOM / 配置契约 | 验证目标 |
| :-: | :--- | :--- |
| **1** | `#root` 内挂载全屏 `<img data-theme-wallpaper src="/assets/showcase/honkai3-poster.png">` | 触发 `wallpaper-inject.js` 识别官方 `/theme` 原生壁纸层并写入 `[data-agy-prism-native-wall="1"]` 无损共存 |
| **2** | 注入配置显式设为 `colorScheme: 'host-native'` | 保留宿主 `/theme` 调色变量（`--sidebar`/`--card`/`--foreground`），不覆写官方主题配色 |
| **3** | 浮层节点使用 `.surface-glass`（如 `.agy-popover.surface-glass`） | 验证弹出层与气泡清晰无穿透糊字 |
| **4** | 右侧 `[data-side-panel-body]` 挂载 Enhanced File Viewer（含 `[data-testid="table-viewer"]`、`[data-testid="svg-preview"]`、`[data-testid="file-tree-filter"]` 及 `.monaco-editor .margin`） | 验证表格、预览与代码 diff 边栏在动态壁纸上保持高对比可读 |
| **5** | 底部挂载 `.agy-floating-composer-pill.surface-composer`（内含 `.surface-composer-card`） | 验证悬浮输入框玻璃质感与零双层边框 |

---

## 3. BGM 节奏规划与确定性渲染协议

- **音乐选曲**：`audio/MIMI - Mashmary (Off Vocal).mp3`（`44.1kHz Stereo`，时长 `213.5s`）。
- **定稿起播锚点**：实测 **`181.99 BPM`**（`beatPeriod = 0.330s`，`115` 个节拍锚点），定稿下拍起点 **`bgmStartSec: 38.110s`**（`bgmStartAnchorStatus: "measured-downbeat"`）：前段 Pre-Chorus 铺垫 Act 1–2，Chorus 1 在视频 **`25.19s`** 精准切入 **Act 3 原生 `/theme` 社区画廊核心段落**（Act 3 起点 `25.040s`），Chorus 2 在 **`85.04s`** 自然推高并托举 **Act 6 一键升级与开源收尾**；60fps 能量曲线已写入 `audio/bgm-energy.json`（`6,278` 帧）。
- **程序化 UI 音效**：由 `scripts/generate-sfx.mjs` 生成 5 款零版权 48kHz 轻量切换、点击、抽屉展开与终卡提示音（`15` 处提示音，电平比人声低 `12–16 dB`），全轨经 2-pass EBU R128 压制（WAV `-14.01 LUFS / -1.50 dBTP`，AAC `-14.04 LUFS / -1.82 dBTP`）与人声侧链闪避，尾段保留 `2.4s` 尾帧与 `2.5s qsin` 淡出。
- **幂等帧驱动**：`window.__setTime(tSec)` 支持任意时间戳一步收敛深浅主题、视口宽度、滚动位置、二级筛选、抽屉状态、`/hub` 彩蛋与 Act 6 确定性自更新状态机，确保 8-chunk 并行渲染与 15 张审片静帧（`window.__sceneStills`）完全一致。

---

## 4. 六幕十五镜逐镜分镜与定稿时间轴表

> 下表时间与帧区间已与最终定稿的 `audio/timeline.json`（总时长 **`104.625s` / `6,278` 帧 @ 60fps**，Fish Audio `s3-pro-free` 15/15 逐句耳检定稿）100% 同步；语音单位按 `scripts/audit-tts.py` 原版 `count_spoken_units(subtitle)` 公式实算，全片 **15 句 / `490` 单位**（均速 `4.68 u/s`）。

### Act 1 · 定位破冰与近一月更新对齐（`00:00` / `0.000s–15.569s` · 帧 `0–934` · `70u`）

| 句号 (`id`) | 实测时间（帧区间） | 单位数 | 旁白字幕 (`subtitle`) | 画面与交互编排 | 下沉 HUD 标牌 |
|---|---|:-:---|---|---|
| **`01_hook_positioning`** | `0.400–8.915s` (`24–535`) | `40` | 开源侧边栏插件市场 AGY Market 升至 v2.3.1，给 Antigravity 装扩展和 /theme 主题不再翻仓库。 | 开场 0–3 秒直接建立「Antigravity 开源侧边栏插件市场」定位并呈现找扩展与 `/theme` 主题翻仓库的日常困扰，镜头平稳推入。 | `AGY Market v2.3.1 · Antigravity 开源侧边栏插件市场` |
| **`02_month_sync`** | `9.165–15.269s` (`550–916`) | `30` | 近一月官方连更十余版，开放原生主题与多项新规，市场已同步完成适配。 | 横向时间轴轻快掠过 `v2.34 → v2.43.1` 五项生态更新节点，柔和棱镜转场切入 `v2.3.1` 真实界面。 | `Antigravity v2.34–v2.43.1 · 五项生态更新同步对齐` |

### Act 2 · Obsidian Aurora 极光界面与 1,366 款目录规模（`00:15` / `15.569s–25.040s` · 帧 `934–1502` · `47u`）

| 句号 (`id`) | 实测时间（帧区间） | 单位数 | 旁白字幕 (`subtitle`) | 画面与交互编排 | 下沉 HUD 标牌 |
|---|---|:-:---|---|---|
| **`03_aurora_scale`** | `15.569–24.740s` (`934–1484`) | `47` | 界面换上通透的 Obsidian Aurora 极光玻璃风格，双轨目录从八百多款增至一千三百多款，全程本地运行零追踪。 | 3D 展示 `Obsidian Aurora` 玻璃界面与双轨分类概览，数字滚轮由 `852` 平滑增至精确 **`1,366`**（Track-1 认证 `60` + Track-2 社区 `1,306`）。 | `Obsidian Aurora UI · 1,366 款开源扩展 (60 认证 + 1,306 社区) · 本地零追踪` |

### Act 3 · 核心亮点：v2.43 原生 `/theme` 社区主题画廊（`00:25` / `25.040s–50.546s` · 帧 `1502–3033` · `121u`）

| 句号 (`id`) | 实测时间（帧区间） | 单位数 | 旁白字幕 (`subtitle`) | 画面与交互编排 | 下沉 HUD 标牌 |
|---|---|:-:---|---|---|
| **`04_theme_gap`** | `25.040–31.175s` (`1502–1871`) | `33` | 本次重点补齐官方缺少的社区原生主题画廊，已收录百余款真实主题与壁纸包。 | 随 Chorus 1（`25.19s`）推入深色主题画廊，加深 `.ambient-scrim` 提升对比；展示 `127` 款真实社区原生主题（`125` 款含原生壁纸）。 | `v2.43 原生 /theme 社区画廊 · 127 款原生主题 / 125 款含壁纸` |
| **`05_theme_filter`** | `31.425–37.987s` (`1886–2279`) | `32` | 切到界面美化分类，粉色二级筛选可滤出原生主题和壁纸，卡片直接预览色点。 | 零漂移局部光标点击 `[data-category="ui-themes"]` → 粉色 `原生主题` → `含壁纸`，局部 `1.4×` 聚焦 `Gemini-chan Elements`、`AGY Van Gogh Gallery`、`Chuanban` 色板点。 | `粉色二级筛选 · 全部美化 / 原生主题 / 含壁纸 · 卡片色板预览` |
| **`06_theme_drawer`** | `38.237–44.460s` (`2294–2668`) | `30` | 详情抽屉提供四格迷你色卡与 Apply 指引，无需 CDP 换肤，卸载自动还原。 | 光标点开真实纯原生主题 `Cosmic Horizons` 详情抽屉，平滑 `1.5×` 推进 2×2 深浅迷你色卡与一键 `Apply` 应用指引。 | `Cosmic Horizons · 2×2 深浅色卡预览 · 零 CDP Apply · 卸载自动还原` |
| **`07_theme_gate`** | `44.710–50.246s` (`2683–3015`) | `26` | 目录门禁自动拦截违规动图、越界路径与 SVG 注入，安装更省心。 | 侧边浮现主题静态安全门禁检查卡片，逐条点亮绿色通过态（拦 `.gif`、拦路径穿越、拦 SVG XSS/XXE、核验体积上限）。 | `主题静态安全门禁 · 拦截 .gif / 路径穿越 / SVG XSS·XXE / 超限图` |

### Act 4 · 浅色模式、十类能力徽章与 Agent Plugins 1.1（`00:50` / `50.546s–69.298s` · 帧 `3033–4158` · `91u`）

| 句号 (`id`) | 实测时间（帧区间） | 单位数 | 旁白字幕 (`subtitle`) | 画面与交互编排 | 下沉 HUD 标牌 |
|---|---|:-:---|---|---|
| **`08_light_badges`** | `50.546–57.243s` (`3033–3435`) | `32` | 切到清爽浅色模式，十类能力徽章新增原生主题、MCP 应用界面与定时自动化。 | 无缝切换高对比浅色模式（清空深色 inline CSS 变量），同屏局部放大展示 3 枚新徽章：真实 `AGY Van Gogh Gallery`（原生主题）、真实 `Agent Team`（MCP 应用界面）、以及诚实标注 **`能力演示 · 线上 0 款`** 的 `Repo Pulse Cron`（定时自动化）。 | `浅色模式 · 10 类能力徽章 · 定时自动化为能力演示 · 线上 0 款` |
| **`09_mcp_apps`** | `57.493–63.011s` (`3450–3781`) | `28` | 带面板的 MCP 应用与跨工具便携插件，装前就能一眼看清能力边界。 | 口播保持纯用户收益；画面右侧展开 `63` 款真实 MCP Apps 与跨客户端便携规范对照卡，承接全部具体技术文件名。 | `63 款 MCP Apps (Inline ≤10000px when scrollable:false) · Agent Plugins 1.1: mcp.json / hooks.json / .antigravity-plugin` |
| **`10_url_preflight`** | `63.261–68.998s` (`3796–4140`) | `31` | 未收录仓库贴入 GitHub 链接即可自动解析预检，新增权限也会提前提示。 | 演示顶栏 GitHub 链接解析与静态预检卡片，展示 `.antigravity-plugin/plugin.json` 优先解析与更新增量权限确认。 | `GitHub URL 静态预检 · .antigravity-plugin/plugin.json 优先 · 权限增量确认` |

### Act 5 · 安全体检、中文化审核、宽屏避让与 Prism v2.6.0 共存（`01:09` / `69.298s–89.067s` · 帧 `4158–5344` · `98u`）

> Act 5 拆分为 **AGY Market 安全与避让 `14.60s`（`74u`）** + **Wallpaper Prism `v2.6.0` 真机实渲彩蛋 `4.871s`（`24u`，严格 `1` 句 `<= 25u` 且严控 `4.0–5.0s` 区间）**。

| 句号 (`id`) | 实测时间（帧区间） | 单位数 | 旁白字幕 (`subtitle`) | 画面与交互编排 | 下沉 HUD 标牌 |
|---|---|:-:---|---|---|
| **`11_conflicts_review`** | `69.298–75.718s` (`4158–4543`) | `34` | 双端接入一百七十六个官方保留名防撞库，冲突检测也同步覆盖内置与新增技能。 | 展示客户端冲突雷达与目录每周自动同步摘要：命中 `official-slug-collision` 时支持一键命名空间隔离，同步扫描 `21` 个内置技能与 `~/.agents/skills`。 | `176 官方保留名防撞 (official-slug-collision) · 21 内置技能 · ~/.agents/skills` |
| **`12_review_clearance`** | `75.968–83.646s` (`4558–5019`) | `40` | 需审核或受限工作区给出清晰中文提示；宽屏三列底部预留一百二十四像素，不遮挡悬浮输入框。 | 前半段聚焦真实 `BugFence` 抽屉的中文化蓝色宿主审核提示（`98` 款命中，零原始英文内部枚举）与 Workspace Trust 温和说明；后半段将 `#market-frame` 拓宽至 `1280px` 呈现原生 3 列网格并滚至底部，叠加半透明模拟 `Floating Composer` 与 `124px` 留白标尺。 | `98 款中文化审核提示 (local-hooks / Workspace Trust) · 宽屏 3 列底部 124px 避让 Floating Composer` |
| **`13_prism_cameo`** *(4.87s 彩蛋)* | `83.896–88.767s` (`5034–5326`) | **`24`** | 配套壁纸插件 Prism 升至 v2.6.0，无损共存官方 /theme。 | 切至扩展 `/hub?mode=prism-v26` 静态壳，加载真实 `v2.6.0` `wallpaper-inject.js` 实时渲染：官方 `/theme` 壁纸无损退让共存、`host-native` 配色继承、`.surface-glass` 浮层、Enhanced File Viewer 清透背板与悬浮输入框。 | `Wallpaper Prism v2.6.0 · /hub 实渲 · 官方 /theme host-native 无损共存` |

### Act 6 · 一键升 v2.3.1、一行 npx 安装与开源收尾（`01:29` / `89.067s–104.625s` · 帧 `5344–6278` · 含 `2.4s` 尾帧 · `63u`）

| 句号 (`id`) | 实测时间（帧区间） | 单位数 | 旁白字幕 (`subtitle`) | 画面与交互编排 | 下沉 HUD 标牌 |
|---|---|:-:---|---|---|
| **`14_upgrade_install`** | `89.067–96.522s` (`5344–5791`) | `34` | 老用户在侧边栏点检查更新原地升至 v2.3.1，新朋友一条 npx 命令几十秒装好。 | 随 Chorus 2（`85.04s` 起势）双栏展开：左侧以纯时间轴确定性状态机演示侧边栏一键自更新进度条 → 绿色 `v2.3.1 已就绪`；右侧终端卡片清晰高亮 **`npx --yes github:azwosile/agy-market`**。 | `侧边栏原地更新 v2.3.1 · 新装命令：npx --yes github:azwosile/agy-market` |
| **`15_opensource_cta`** | `96.772–102.225s` (`5806–6134`, +`2.4s` 尾帧至 `104.625s` / `6278`) | `29` | 项目已在 GitHub 开源，欢迎三连收藏并点颗 Star 支持，我们下期见。 | 展示三个开源仓卡片（`azwosile/agy-market`、`agy-market-catalog`、`agy-wallpaper-prism`）与克制清爽的三连胶囊，保留 `2.4s` 尾帧并随 `2.5s` 音乐淡出温柔暗场收束。 | `github.com/azwosile/agy-market · 独立社区开源项目 · 三连与 Star 支持` |

---

## 5. Fish Audio `s3-pro-free` 专词注音规范

字幕 (`subtitle`) 保留标准英文与版本号，仅在 TTS 合成字段 (`text`) 做防误读、防吞音处理：

| 字幕标准写法 | TTS `text` 注音写法 | 说明 |
|---|---|---|
| `AGY Market` | `A-G-Y Market` | 逐字母清晰读出缩写 |
| `v2.3.1` | `二点三点一版本` | 避免英文数字与小数点吞音 |
| `v2.6.0` | `二点六版本` | 简洁自然且控制彩蛋时长在 4–5s 内 |
| `/theme` | `斜杠 theme` | 避免斜杠被静音跳过 |
| `Obsidian Aurora` | `Obsidian, Aurora` | 轻顿防词尾粘连 |
| `Apply` | `Apply` | 前后空格防吞尾音 |
| `CDP` / `SVG` / `MCP` | `C-D-P` / `S-V-G` / `M-C-P` | 逐字母拼读 |
| `npx` | `N, P, X` | 逗号轻顿拼读，防 `s3-pro-free` 吞音或混淆 `P`/`T` |
| `Star` | `"Star"` | 清晰英文发音 |

---

## 6. 双比例封面与 B 站合规交付清单

### 6.1 双比例封面规范 (`scripts/render-covers.mjs`)

| 封面输出 | 尺寸 | 构图与可读性约束 | 安全区校验 |
|---|---|---|---|
| `covers/cover-16x9.png` | `1920×1080` | 左侧主标 **`AGY Market v2.3.1`**（`>= 96px`）+ 副标 **`补齐官方原生 /theme 社区画廊`** + 三枚精简胶囊（`1,366 款插件` · `127 款原生主题` · `10 类能力徽章`）；右侧微斜 3D 玻璃卡片展示粉色二级筛选与 2×2 迷你色卡。 | 右下角 `220×90px` 严格留空避让时长角标，通过 5-box 防碰撞断言。 |
| `covers/cover-4x3.png` | `1600×1200` | 面向移动端 `240px` 缩略图设计，仅保留 3 个大字视觉要素：顶栏 **`AGY Market v2.3.1`**（`>= 112px`）、中区 **`原生 /theme 主题画廊`** + **`1,366 款开源扩展`**、底栏纯净色板预览条。 | 右下角留空避让角标，四周留足圆角安全边距。 |

### 6.2 最终交付物与平台合规要求
1. **视频母带**：`out/agy-market-v231-promo.mp4`（`1920×1080 @ 60fps`）。
2. **双比例封面**：`covers/cover-16x9.png`、`covers/cover-4x3.png`。
3. **外挂 CC 字幕**：`out/agy-market-v231-promo.srt`（由 `scripts/export-srt.mjs` 基于 `audio/timeline.json` 自动生成）。
4. **B 站发布指南 (`docs/bilibili-publish-guide.md`)**：已同步定稿 `audio/timeline.json` 精确 6 幕 `MM:SS` 章节（`00:00` / `00:15` / `00:25` / `00:50` / `01:09` / `01:29`）、**「含 AI 生成内容」创作声明勾选提示**（Fish Audio `s3-pro-free` 语音合成）、BGM 原曲规范署名（`MIMI (mimi_music) - マシュマリー / Mashmary (Off Vocal)`）、锁定安装命令 `npx --yes github:azwosile/agy-market` 以及独立社区开源声明。
