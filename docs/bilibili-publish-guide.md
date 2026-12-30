# B站投稿发布指南 · `AGY Market v2.3.1` × Antigravity 近一月更新适配

> **对应成片**：`out/agy-market-v231-promo.mp4`（`1920×1080 @ 60fps` · 定稿时长 `01:44` / `104.63s` / `6,278` 帧 · `254.54 MB` · `20.41 Mbps` · `H.264 High@4.2 yuv420p bt709 +faststart (h264_nvenc)` · `AAC-LC 48kHz Stereo 194kbps · -14.04 LUFS / -1.82 dBTP`）  
> **对应双封面**：`covers/cover-16x9.png`（`1920×1080` / `1.51 MB` 横屏主封面） · `covers/cover-4x3.png`（`1600×1200` / `1.14 MB` 移动端推荐/动态封面）  
> **外挂 CC 字幕**：`out/agy-market-v231-promo.srt`（UTF-8，`15` 条精准对齐字幕）  
> **开源仓库**：[agy-market](https://github.com/azwosile/agy-market)（`v2.3.1`） · [agy-market-catalog](https://github.com/azwosile/agy-market-catalog)（实时 `1,366` 款插件目录） · [agy-wallpaper-prism](https://github.com/azwosile/agy-wallpaper-prism)（`v2.6.0`）

---

## 一、实用型标题备选（5 套，冷静客观、均 ≤ 80 字）

> 延续冷静克制、信息直给的实用风格，突出「开源 + Google Antigravity + `/theme` 原生主题画廊 + `v2.3.1` 全量适配」核心搜索词，无夸大噱头：

1. **【主力推荐 · 痛点直给 + 版本号明确】（56 字符）**  
   `【开源】Antigravity 侧边栏插件市场 AGY Market v2.3.1：补齐官方原生 /theme 社区画廊`
2. **【更新同步向 · 覆盖老用户与检索】（55 字符）**  
   `Antigravity 近一月更新适配！AGY Market v2.3.1：127 款原生主题、MCP 应用界面与浅色模式`
3. **【新手检索向 · 生态规模清晰】（52 字符）**  
   `Google Antigravity 装主题和扩展：开源插件市场 AGY Market v2.3.1 上手一览`
4. **【开发者硬核向 · 规范与安全亮点】（56 字符）**  
   `【开源工具】AGY Market v2.3.1：1,366 款插件、Agent Plugins 1.1、176 官方防撞与宽屏适配`
5. **【移动端精炼短标题 · 零截断】（45 字符）**  
   `开源！AGY Market v2.3.1：Antigravity 原生 /theme 主题画廊与插件市场`

> **A/B 测试建议**：默认主标题推荐 **方案 1**，投稿页可搭配 **方案 2** 或 **方案 3** 开启标题对比测试，根据前 2–4 小时点击率择优保留。

---

## 二、视频简介（直接复制粘贴）

> **章节时间核验**：下方 6 段 `MM:SS` 章节已与定稿 `audio/timeline.json`（`104.625s` / `6,278` 帧 @ 60fps，各幕起点 `0.000s / 15.569s / 25.040s / 50.546s / 69.298s / 89.067s`）完全一致，并可通过 `node scripts/publish-release.mjs --print-chapters` 复核。粘贴至 B 站简介后将自动生成分段进度条：

```text
Antigravity 开源侧边栏插件市场 AGY Market 升至 v2.3.1，同步完成近一月官方 v2.34–v2.43.1 五项生态更新适配。
全新 Obsidian Aurora 极光玻璃界面、实时收录 1,366 款开源扩展，并补齐官方未提供的原生 /theme 社区主题画廊。

✦ 本次 v2.3.1 核心更新
• 原生 /theme 社区画廊：已汇聚 127 款真实社区原生主题（125 款含原生壁纸），「界面美化与汉化」提供粉色二级筛选、卡片色板预览、抽屉 2×2 迷你色卡与零 CDP Apply 指引（卸载自动还原）；目录静态门禁自动拦截 .gif、路径穿越、SVG XSS/XXE 与超限图
• 浅色模式 & 10 类能力徽章：清爽高对比浅色模式上线，能力徽章新增「原生主题」「MCP 应用界面」（线上已识别 63 款）与「定时自动化」（扫描器与徽章已就绪，当前线上目录 0 款，视频中以脱敏条目作能力演示）
• Agent Plugins 1.1 & GitHub 链接预检：完整对齐 mcp.json 覆写、便携 hooks.json 与 .antigravity-plugin/plugin.json 优先级；未收录仓库贴入 GitHub 链接即可静态解析预检，更新新增权限提前确认
• 安全底座与宽屏避让：双端接入 176 个官方保留名防撞库与每周自动同步，冲突检测覆盖 21 个内置技能与 ~/.agents/skills；审核与受限工作区提示全面中文化（线上识别 98 款）；最大化 3 列布局底部预留 124px 安全留白，不遮挡 Floating Composer 悬浮输入框
• 生态共存彩蛋：配套壁纸插件 Wallpaper Prism v2.6.0 已实现与官方 /theme 壁纸与配色（host-native）无损共存

✦ 开源仓库与一行安装
• 客户端仓库（AGY Market v2.3.1）：https://github.com/azwosile/agy-market
• 实时插件目录（1,366 款）：https://github.com/azwosile/agy-market-catalog
• 配套壁纸插件（Wallpaper Prism v2.6.0）：https://github.com/azwosile/agy-wallpaper-prism

快速安装 / 升级：
• 老用户：在侧边栏直接点击「检查更新」原地升至 v2.3.1
• 新用户（Node.js >= 22，推荐）：npx --yes github:azwosile/agy-market
• Windows PowerShell（免 npm）：irm https://raw.githubusercontent.com/azwosile/agy-market/main/scripts/install.ps1 | iex
• macOS / Linux Shell（免 npm）：curl -fsSL https://raw.githubusercontent.com/azwosile/agy-market/main/scripts/install.sh | sh

✦ 视频章节
00:00 Antigravity 近一月更新与 AGY Market v2.3.1
00:15 Obsidian Aurora 界面与 1,366 款开源目录
00:25 核心亮点：v2.43 原生 /theme 社区主题画廊
00:50 浅色模式、十类能力徽章与 Agent Plugins 1.1
01:09 176 官方防撞、宽屏避让与 Prism v2.6.0 共存
01:29 一键升 v2.3.1、一行 npx 安装与开源仓库

✦ 制作信息、BGM 署名与合规声明
• BGM：MIMI（mimi_music）《マシュマリー / Mashmary》（Off-Vocal 去人声伴奏版）
• 语音合成：Fish Audio（s3-pro-free 中文 AI 语音合成，本视频含 AI 生成内容）
• 本项目为独立社区开源项目，非 Google LLC 官方附属或背书。
```

---

## 三、推荐标签（10 个，直接填满标签位）

1. `Google Antigravity`
2. `antigravity`
3. `开源`
4. `插件`
5. `主题美化`
6. `AI编程`
7. `MCP`
8. `开发者工具`
9. `GitHub`
10. `效率工具`

---

## 四、分区选择、AI 内容声明与外挂 CC 字幕

### 1. 分区建议
- **首选分区：`科技 → 软件应用`**（界面美化、工具更新与插件市场演示受众精准，收藏转化高）。
- **备选分区：`科技 → 计算机技术`**（偏重 MCP Apps、Agent Plugins 1.1 与开发者生态受众）。

### 2. 投稿必填与平台合规清单
- **视频类型**：`自制`。
- **必须勾选「含 AI 生成内容」创作声明**：本片中文旁白由 Fish Audio `s3-pro-free` AI 语音合成生成，投稿时**务必在 B 站创作声明中勾选「含 AI 生成内容」**，并在简介末尾保留对应标注，确保完全符合平台合规规范。
- **挂载外挂 CC 字幕**：在投稿页或审核通过后的创作中心字幕管理中上传 **`out/agy-market-v231-promo.srt`**（UTF-8，`15` 条精准时间轴），提升静音浏览完播率与无障碍体验。
- **母带技术参数核对**：`1920×1080 @ 60fps`（`104.63s` / `6,278` 帧，文件大小 `254.54 MB` / 总码率 `20.41 Mbps`）、`H.264 High@4.2 (yuv420p, bt709, +faststart, h264_nvenc)`、`AAC-LC 48kHz Stereo 194kbps (-14.04 LUFS / -1.82 dBTP)`。
- **粉丝动态同步文案**：
  > 开源侧边栏插件市场 AGY Market 升至 v2.3.1，同步适配了 Antigravity 近一月更新：1,366 款实时目录、127 款原生 /theme 社区主题画廊（125 款含壁纸）、浅色模式、63 款 MCP 应用界面识别、176 官方保留名防撞与宽屏 124px 悬浮输入框避让。安装命令 `npx --yes github:azwosile/agy-market` 和开源地址都在简介与置顶评论里。
- **推荐发布时段**：工作日 `18:00–20:30`，周末/节假日 `11:30–13:00` 或 `19:00–21:00`。

---

## 五、双封面槽位配置（`16:9` + `4:3` 独立排版）

| B 站封面槽位 | 文件路径 | 分辨率 | 构图重点与安全区 |
|---|---|---|---|
| **16:9 横屏主封面** | `covers/cover-16x9.png` | `1920×1080` | 左侧大字主标 `AGY Market v2.3.1`（`98px`）+ `补齐官方原生 /theme 社区画廊` + 三枚数据胶囊；右侧微斜 3D 玻璃卡片展示粉色二级筛选与 2×2 色卡；右下角 `220×90px` 严格留空避让时长角标。 |
| **4:3 推荐 / 动态封面** | `covers/cover-4x3.png` | `1600×1200` | 专为移动端 `240px` 小缩略图独立构图：仅保留顶栏 `AGY Market v2.3.1`（`118px`）、中区 `原生 /theme 主题画廊` + `1,366 款开源扩展` 与底栏色板预览条，已通过 5-box 防重叠与安全区断言。 |

---

## 六、置顶评论模板（发布后第一时间置顶）

```text
开源地址、正确安装命令、BGM 署名与常见问题整理在这里：

🔗 开源仓库：
• AGY Market 客户端（v2.3.1）：https://github.com/azwosile/agy-market
• 实时插件目录（1,366 款）：https://github.com/azwosile/agy-market-catalog
• Wallpaper Prism（v2.6.0，与官方 /theme 共存）：https://github.com/azwosile/agy-wallpaper-prism

⚡ 安装与升级（注意供应链安全，请使用下方带 github: 前缀的命令）：
• 新用户（Node.js >= 22）：
  npx --yes github:azwosile/agy-market
• 老用户升级：在侧边栏直接点击「检查更新」即可原地升至 v2.3.1
• Windows PowerShell（免 npm）：
  irm https://raw.githubusercontent.com/azwosile/agy-market/main/scripts/install.ps1 | iex
• macOS / Linux Shell（免 npm）：
  curl -fsSL https://raw.githubusercontent.com/azwosile/agy-market/main/scripts/install.sh | sh

🎵 BGM 原曲署名：
MIMI（mimi_music）《マシュマリー / Mashmary》（Off-Vocal 去人声伴奏版）

💡 常见问题速答：
Q1：原生 /theme 主题和 Wallpaper Prism 有什么区别，能一起用吗？
👉 原生 /theme 主题走官方原生规范，无需 CDP，卸载自动还原；Wallpaper Prism v2.6.0 已支持官方 /theme 无损共存与 host-native 配色继承，可按需搭配使用。

Q2：为什么视频里「定时自动化」标了能力演示？
👉 v2.3.1 扫描器与 ⏰ 定时自动化徽章已上线就绪，但录制时线上目录实测为 0 款，因此用脱敏预览条目如实标注演示，后续社区上架对应插件后会自动识别。

Q3：遇到「Antigravity 宿主审核 / 配置提示」蓝框是报错吗？
👉 不是报错。含本地生命周期钩子（hooks.json）或 MCP 凭证变量的插件在宿主侧需要用户确认，v2.3.1 已将提示全面中文化，装前即可看清能力边界。

声明：AGY Market 为独立社区开源项目，非 Google LLC 官方附属；本视频旁白采用 AI 语音合成（Fish Audio s3-pro-free）。欢迎在评论区反馈使用体验或分享好用的主题与插件！
```
