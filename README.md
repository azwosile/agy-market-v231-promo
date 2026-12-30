# AGY Market `v2.3.1` × Antigravity Update Promo Video Studio (`agy-market-v231-promo`)

> **AGY Market Client**: [https://github.com/azwosile/agy-market](https://github.com/azwosile/agy-market) (`v2.3.1`)  
> **Live Plugin Catalog**: [https://github.com/azwosile/agy-market-catalog](https://github.com/azwosile/agy-market-catalog) (`1,366` plugins · `127` native `/theme` packs / `125` with wallpapers · `63` MCP Apps)  
> **Wallpaper Prism**: [https://github.com/azwosile/agy-wallpaper-prism](https://github.com/azwosile/agy-wallpaper-prism) (`v2.6.0`, live `/hub` coexistence cameo in Act 5)  
> **Quick Install AGY Market**: `npx --yes github:azwosile/agy-market`

Reproducible **7-layer WebGL2 + CSS3D** showcase video studio, **Fish Audio `s3-pro-free`** 3-stage audited Mandarin narration pipeline, procedural 48kHz UI SFX + `MIMI (mimi_music) - マシュマリー / Mashmary (Off Vocal)` audio mastering, dual `16:9` / `4:3` Bilibili cover generator, UTF-8 `.srt` subtitle exporter, and **Google Colab GPU** cloud render bundle for **AGY Market `v2.3.1`** (`Antigravity v2.34.0–v2.43.1` adaptation).

---

## Verified Specifications · 成片与音频定稿规格

| Item | Verified Value |
| :--- | :--- |
| **Master Video** | `out/agy-market-v231-promo.mp4` (`1920×1080 @ 60fps`, `254.54 MB`, `20.41 Mbps`, `H.264 High@4.2` `h264_nvenc`, `yuv420p`, `bt709`, `+faststart`) |
| **Locked Duration** | **`104.63s`** (`104.631s` MP4 / `104.625s` `audio/timeline.json` / **`6,278`** frames @ 60fps, incl. `2.4s` outro pad) |
| **Voiceover (TTS)** | Fish Audio `s3-pro-free` (HTTP Header `model: s3-pro-free`), `15` lines (`490` spoken units), 15/15 Stage 1 + Stage 2 ASR + Stage 3 ear-audit PASS |
| **BGM & SFX** | `audio/MIMI - Mashmary (Off Vocal).mp3` (`181.99 BPM`, measured downbeat `bgmStartSec: 38.110s`, Chorus 1 @ `25.19s`, Chorus 2 @ `85.04s`) + 5 procedural 48kHz WAV SFX |
| **Master Audio** | `audio/master-mix.aac` (`48kHz Stereo`, `194kbps`, **`-14.04 LUFS`** / **`-1.82 dBTP`**) · `audio/master-mix.wav` (**`-14.01 LUFS`** / **`-1.50 dBTP`**) |
| **Covers & Subtitles** | `covers/cover-16x9.png` (`1920×1080`, `1.51 MB`) · `covers/cover-4x3.png` (`1600×1200`, `1.14 MB`) · `out/agy-market-v231-promo.srt` (`15` UTF-8 cues, `2,048 B`) |

### 6-Act Chapter Timestamps (`audio/timeline.json`)

```text
00:00 Antigravity 近一月更新与 AGY Market v2.3.1
00:15 Obsidian Aurora 界面与 1,366 款开源目录
00:25 核心亮点：v2.43 原生 /theme 社区主题画廊
00:50 浅色模式、十类能力徽章与 Agent Plugins 1.1
01:09 176 官方防撞、宽屏避让与 Prism v2.6.0 共存
01:29 一键升 v2.3.1、一行 npx 安装与开源仓库
```

---

## Key Studio Upgrades (`v2.3.1` vs `v1.0.0`)

1. **Live `gh-pages` Catalog Snapshot (`scripts/prepare-assets.mjs`)**:
   - Fetches real-time `index.json`, `unverified-index.json`, and `readmes.json` from `https://azwosile.github.io/agy-market-catalog/` (`1,366` plugins = `60` Track-1 + `1,306` Track-2, `127` `native-theme` / `125` `hasWallpapers`, `63` `mcp-app`, `98` `reviewReasons`), preserving exact nested `capabilities.themesPreview[i].hasWallpapers` schema, SVG XSS sanitization, and token-placeholder redaction in `market-pane.html`.
   - Honestly discloses `scheduled-automation` (`0` live online) using a single sanitized preview entry (`Repo Pulse Cron`, `能力演示 · 线上 0 款`) replacing one off-screen tail item so total count stays exact at `1,366`.
2. **Unlocked Light Mode, Maximized 3-Col `124px` Clearance & Live Prism `v2.6.0` Shell (`assets/showcase/showcase-server.mjs`)**:
   - Removes legacy 2-column `!important` lock and all 4 light-mode hardcodes (clearing dark inline CSS variables when switching to `?theme=light` / `theme-change`).
   - Implements `v2.3.1` `/api/reconcile-disabled`, `/api/conflicts/ignore`, `official-slug-collision` (`176` official slugs + `21` built-in skills + `~/.agents/skills`), localized Chinese host-review reasons, and `/hub?mode=prism-v26` fulfilling all 5 live `Wallpaper Prism v2.6.0` `wallpaper-inject.js` DOM contracts (`[data-agy-prism-native-wall="1"]`, `colorScheme: 'host-native'`, `.surface-glass`, Enhanced File Viewer, Floating Composer).
3. **Zero Cursor Drift, Zero Camera Jitter & Mobile Readability (`scene/`)**:
   - Mounts `#market-cursor` and `#market-ripple-1..3` directly inside `#market-viewport` (1:1 coordinate space, `(-5px, -3.5px)` tip offset), removes beat-transient `camScale` jitter, deepens `.ambient-scrim` with `1.36×–1.50×` mobile focus framing in Acts 3–4, widens `#market-frame` to `1280px` for native 3-column `124px` bottom clearance in Act 5, and runs a 100% idempotent `window.__setTime(tSec)` state machine across 8-chunk cloud rendering.
4. **Centralized Config & Upgraded Compliance Gate (`video.config.json`, `scripts/check-privacy.mjs`)**:
   - Centralizes target version, paths, TTS/BGM config, verified metrics, and 6 chapters in `video.config.json`.
   - Enforces zero PII/Windows user paths, zero secrets, SFW-only media allowlist, locked install command `npx --yes github:azwosile/agy-market`, and Red Line 10 editorial hygiene across the entire repository.

---

## Repository Structure · 目录结构

```text
agy-market-v231-promo/
├── video.config.json                 # Single source of truth for version, BGM, TTS, metrics & chapters
├── package.json                      # Pipeline scripts (assets, sfx, tts, audit, mix, srt, privacy, colab, release)
├── assets/
│   └── showcase/
│       ├── showcase-server.mjs       # Loopback HTTP + CDP Fetch /hub?mode=prism-v26 & /market mock server
│       ├── catalog-snapshot.json     # Live gh-pages snapshot (1,366 plugins, 127 native-theme, 63 mcp-app)
│       ├── market-pane.html          # Authentic built AGY Market v2.3.1 Sidebar Panel UI (redacted placeholders)
│       ├── wallpaper-inject.js       # Authentic Wallpaper Prism v2.6.0 host engine
│       ├── icons/                    # Sanitized local plugin icons
│       └── honkai3-*                 # Vetted SFW (everyone-rated) 60fps ambient backdrop assets
├── audio/
│   ├── MIMI - Mashmary (Off Vocal).mp3
│   ├── sfx/                          # 5 procedural 48kHz zero-copyright UI SFX WAVs
│   ├── timeline.json                 # Authoritative 104.625s / 6,278-frame timeline
│   ├── vo-audit.json                 # Stage 1 acoustic + Stage 2 local faster-whisper ASR audit report
│   ├── bgm-energy.json               # 60fps RMS/bass/treble/beat curve (181.99 BPM, start 38.110s)
│   └── master-mix.{wav,aac}          # -14.0 LUFS EBU R128 sidechain-ducked audio master
├── covers/
│   ├── cover-16x9.png                # 1920×1080 Bilibili widescreen cover
│   └── cover-4x3.png                 # 1600×1200 Bilibili mobile-readable 4:3 cover
├── docs/
│   ├── narration-script.json         # Calm, objective 6-act / 15-line Mandarin script (490 units)
│   ├── storyboard.md                 # Complete 6-act / 15-shot blueprint & verified timeline
│   └── bilibili-publish-guide.md     # Titles, description, chapters, AI disclosure, BGM credits & pinned FAQ
├── out/
│   ├── agy-market-v231-promo.srt     # Auto-exported UTF-8 Bilibili CC subtitles
│   └── agy-market-v231-promo.mp4     # 1080p60 Master MP4 (published via GitHub Releases)
├── scene/
│   ├── index.html                    # 7-layer 1920×1080 deterministic optical stage
│   ├── styles.css                    # Obsidian Aurora glass, light mode shell & 124px clearance overlay
│   ├── webgl-prism.js                # WebGL2 GLSL ES 3.00 optical backdrop + Canvas2D fallback
│   └── choreography.js               # Idempotent 15-shot state machine & viewport-local cursor driver
└── scripts/
    ├── prepare-assets.mjs            # Live gh-pages catalog fetcher & asset bundler (--offline supported)
    ├── generate-sfx.mjs              # 48kHz procedural zero-copyright UI SFX synthesizer
    ├── generate-tts.mjs              # Fish Audio s3-pro-free TTS synthesizer (env FISH_API_KEY)
    ├── audit-tts.py                  # Stage 1 acoustic + Stage 2 local faster-whisper ASR verifier
    ├── mix-audio.mjs                 # BPM/downbeat detector, 60fps energy extractor & -14 LUFS master mixer
    ├── export-srt.mjs                # Exports out/agy-market-v231-promo.srt from audio/timeline.json
    ├── check-privacy.mjs             # Privacy, secret, Windows-path, supply-chain & Red Line 10 gate
    ├── render-covers.mjs             # Dual 16:9 & 4:3 cover renderer with 5-box collision/safe-zone checks
    ├── render-video.mjs              # 127.0.0.1 loopback + 8-chunk checkpointed 1080p60 renderer + --benchmark
    ├── pack-colab-bundle.mjs         # Privacy-gated Colab bundle packer + 17 MiB split parts
    ├── colab-render.sh               # Strict LF-only Colab GPU render pipeline (benchmark -> covers -> stills -> MP4)
    └── publish-release.mjs           # Zero-gh GitHub Release publisher & --print-chapters utility
```

---

## Workflow · 本地准备与云端渲染流程

### Prerequisites
- **Node.js** `>= 22.0.0` (zero external `npm` runtime dependencies)
- **FFmpeg / FFprobe** on `PATH`
- **Python 3.12+** environment with `faster-whisper` and `numpy` (set `PYTHON_BIN` or reuse `../agy-video-notes/.venv`)
- **Google Colab** GPU runtime (`L4`/`A100` preferred; gracefully falls back once to `T4` if quota-limited)

### 1. Assets, SFX, TTS, 3-Stage Audit & Mastering

```powershell
# 1. Fetch live gh-pages catalog (1,366 plugins) and bundle sanitized UI assets
npm run assets:prepare

# 2. Generate 48kHz procedural UI SFX
npm run sfx:generate

# 3. Synthesize 15 lines via Fish Audio s3-pro-free (load key in memory only; never log or commit)
$env:FISH_API_KEY = [Environment]::GetEnvironmentVariable('FISH_API_KEY', 'User')
npm run tts:generate

# 4. Run Stage 1 acoustic + Stage 2 local ASR verification -> audio/vo-audit.json
npm run tts:audit

# 5. After mandatory Stage 3 15/15 ear-audit PASS, master audio and export UTF-8 CC subtitles
npm run audio:mix
npm run srt:export

# 6. Verify privacy, secret, supply-chain & Red Line 10 compliance
npm run privacy:check
```

### 2. Google Colab GPU Cloud Rendering

```powershell
# Run privacy gate, check LF-only colab-render.sh, and build out/colab-render-bundle.tar.gz (+ 17 MiB parts)
npm run colab:pack
```

On Google Colab (via `colab-bridge` MCP):
1. Upload `out/colab-render-bundle.tar.gz` (or split parts) and `scripts/colab-render.sh` to `/content/`.
2. Run `bash /content/colab-render.sh` asynchronously. The script runs `node scripts/render-video.mjs --benchmark` first to verify `gl=egl` + `h264_nvenc`, renders both covers and 15 stills, encodes `out/agy-market-v231-promo.mp4` via 8-chunk checkpointing, verifies with `ffprobe`, and packs `/content/render-outputs.tar.gz` (+ `17 MiB` split parts).
3. Download, unpack, verify `ffprobe` + 15 stills + dual covers locally, and **immediately stop the Colab VM**.

### 3. Bilibili Chapters & GitHub Release

```powershell
# Print exact 6-act Bilibili MM:SS timestamps from audio/timeline.json
npm run release:chapters

# Dry-run release metadata and asset discovery offline
npm run release:dry-run

# Publish Release assets (MP4, 16:9 & 4:3 covers, .srt) via stdin curl config
node scripts/publish-release.mjs --ensure-repo --tag=v1.0.0
```

---

## Credits, Compliance & Disclaimers · 署名与免责声明

- **BGM Credits**: `MIMI (mimi_music) - マシュマリー / Mashmary (Off Vocal)`
- **AI Voiceover Disclosure**: Mandarin narration is synthesized using Fish Audio (`s3-pro-free`); Bilibili uploads must check **「含 AI 生成内容」** per platform rules (see [docs/bilibili-publish-guide.md](docs/bilibili-publish-guide.md)).
- **Supply-Chain Command**: Always install AGY Market via `npx --yes github:azwosile/agy-market`.
- **Independent Community Project**: AGY Market Suite, Wallpaper Prism, and this video studio are independent community open-source projects, not affiliated with or endorsed by Google LLC.
