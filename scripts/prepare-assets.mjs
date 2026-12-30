#!/usr/bin/env node
/**
 * Live Catalog & Showcase Asset Preparation Pipeline (`scripts/prepare-assets.mjs`)
 *
 * Populates `assets/showcase/` for `agy-market-v231-promo`:
 *   1. Fetches LIVE online `gh-pages` catalog (`index.json`, `unverified-index.json`, `readmes.json`)
 *      from `https://azwosile.github.io/agy-market-catalog/` (supports `--offline` to reuse cached snapshot).
 *      NEVER reads stale local `agy-market-catalog/dist/`.
 *   2. Preserves exact `capabilities.themesPreview[i].hasWallpapers` nested schema and exact live counts
 *      (total, Track-1, Track-2, `native-theme`, `hasWallpapers`, `mcp-app`, `reviewReasons`).
 *   3. Features & pins real online community plugins (Chuanban, Gemini-chan Elements, Amadeus Kurisu,
 *      Cosmic Horizons, AGY Van Gogh Gallery, Snowcat, AGY-Context, Agent Team, BugFence, agy-soul)
 *      plus 1 sanitized honest `scheduled-automation` preview (`Repo Pulse Cron`) replacing 1 off-screen
 *      tail entry so total count stays strictly equal to the live catalog total.
 *   4. Downloads & sanitizes local icons under `assets/showcase/icons/` (strips SVG script/XSS vectors).
 *   5. Copies real `v2.3.1` `market-pane.html` (redacting token placeholder text), `logo.svg`,
 *      real `v2.6.0` `wallpaper-inject.js`, and SFW Honkai3 media using relative sibling paths only.
 *
 * Read-only on all sibling repositories. Zero hardcoded personal usernames or drive paths.
 */

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const WORKSPACE_ROOT = resolve(PROJECT_ROOT, '..');
const SHOWCASE_DIR = join(PROJECT_ROOT, 'assets', 'showcase');
const ICONS_DIR = join(SHOWCASE_DIR, 'icons');

const CATALOG_BASE_URL = (process.env.AGY_CATALOG_BASE_URL || 'https://azwosile.github.io/agy-market-catalog').replace(/\/+$/, '');

const PRISM_PLUGIN_ROOT = resolve(WORKSPACE_ROOT, 'agy-wallpaper-prism');
const MARKET_PLUGIN_ROOT = resolve(WORKSPACE_ROOT, 'agy-market-suite', 'agy-market');
const INTRO_V1_SHOWCASE = resolve(WORKSPACE_ROOT, 'agy-market-intro', 'assets', 'showcase');
const PRISM_INTRO_SHOWCASE = resolve(WORKSPACE_ROOT, 'agy-wallpaper-prism-intro', 'assets', 'showcase');

const WALLPAPER_INJECT_SRC = join(PRISM_PLUGIN_ROOT, 'src', 'host', 'wallpaper-inject.js');
const MARKET_PANE_SRC = join(MARKET_PLUGIN_ROOT, 'sidecars', 'market_pane', 'index.html');
const MARKET_LOGO_SRC = join(MARKET_PLUGIN_ROOT, 'assets', 'logo.svg');

const HONKAI3_STILLS = [
  'honkai3-poster.png',
  'honkai3-frame-a.png',
  'honkai3-frame-b.png',
  'honkai3-frame-c.png',
];

const CURATED_TRACK2_TARGET = 56;
const EXTRA_NATIVE_THEMES_TARGET = 18;
const ICON_FETCH_CONCURRENCY = 8;
const FETCH_TIMEOUT_MS = 20000;

const ALL_CATEGORIES = [
  'monitoring-quota',
  'context-cache',
  'ui-themes',
  'agents-reasoning',
  'developer-tools',
  'mcp-integrations',
  'skills-workflows',
  'productivity',
  'data-science',
  'cloud-devops',
  'creative-media',
  'writing-knowledge',
  'automation',
  'security',
  'other',
];

const SAFE_ICON_EXTS = new Set(['.svg', '.png', '.jpg', '.jpeg', '.webp']);

// Required featured live community plugins (exact IDs first, fallback predicate if upstream renames)
const FEATURED_SPEC = [
  {
    key: 'agyMarket',
    track: 'verified',
    exactId: 'azwosile__agy-market',
    match: (p) => p.id === 'azwosile__agy-market',
  },
  {
    key: 'wallpaperPrism',
    track: 'verified',
    exactId: 'azwosile__agy-wallpaper-prism',
    match: (p) => p.id === 'azwosile__agy-wallpaper-prism',
  },
  {
    key: 'agentTeam',
    track: 'verified',
    exactId: 'rein1t__agy-agent-team',
    match: (p) => p.id === 'rein1t__agy-agent-team' || /agent-team/i.test(p.id),
  },
  {
    key: 'agySoul',
    track: 'verified',
    exactId: 'sparkbubble__agy-soul',
    match: (p) => p.id === 'sparkbubble__agy-soul' || /agy-soul/i.test(p.id),
  },
  {
    key: 'chuanban',
    track: 'unverified',
    exactId: 'anarcadia__chuanban-antigravity-theme-patch--plugins-chuanban-antigravity-themes',
    match: (p) => /chuanban/i.test(p.id) && (p.capabilities?.badges || []).includes('native-theme'),
  },
  {
    key: 'geminiChanElements',
    track: 'unverified',
    exactId: 'orangeorcadraws__gemini-chan-theme',
    match: (p) => /gemini-chan elements/i.test(p.displayName || '') || p.id === 'orangeorcadraws__gemini-chan-theme',
  },
  {
    key: 'amadeusKurisu',
    track: 'unverified',
    exactId: 'quochoangngo911-dev__amadeus-kurisu-antigravity',
    match: (p) => /amadeus.*kurisu/i.test(`${p.id} ${p.displayName || ''}`),
  },
  {
    key: 'cosmicHorizons',
    track: 'unverified',
    exactId: 'javamercy__antigravity-themes',
    match: (p) => /cosmic horizons/i.test(p.displayName || '') || p.scopedName === 'javamercy--cosmic-horizons',
  },
  {
    key: 'vanGoghGallery',
    track: 'unverified',
    exactId: 'polohu886__agy-vangogh-themes',
    match: (p) => /van gogh/i.test(p.displayName || '') || /vangogh/i.test(p.id),
  },
  {
    key: 'snowcat',
    track: 'unverified',
    exactId: 'nurikw3__antigravity-snowcat',
    match: (p) => /snowcat/i.test(`${p.id} ${p.displayName || ''}`) && (p.capabilities?.badges || []).includes('native-theme'),
  },
  {
    key: 'agyContext',
    track: 'unverified',
    exactId: 'elvisc06__antigravity-context-viewer',
    match: (p) => p.id === 'elvisc06__antigravity-context-viewer',
  },
  {
    key: 'bugFence',
    track: 'unverified',
    exactId: 'bug-fence__bugfence-agent-plugin',
    match: (p) => p.id === 'bug-fence__bugfence-agent-plugin' || /bugfence/i.test(p.id),
  },
];

// Privacy scrubbing patterns (split tokens avoid literal self-matches)
const PRIVACY_SCRUB_PATTERNS = [
  new RegExp(['kur', 'ami'].join('') + '[_\\s-]?' + ['uta', 'ho'].join(''), 'gi'),
  new RegExp(['Deep', 'Seek'].join('') + '\\s+' + ['Har', 'ness'].join('') + '\\s+' + ['Work', 'Space'].join(''), 'gi'),
  new RegExp('[A-Za-z]:\\\\Users\\\\[^\\\\\\s"\'<>`]+', 'gi'),
  new RegExp(['[A-Za-z0-9._%+-]+', '@', '(?:gmail|163)\\.com'].join(''), 'gi'),
  new RegExp(['sk', 'fish', '[A-Za-z0-9_-]{6,}'].join('-'), 'gi'),
  new RegExp(['ghp', '_[A-Za-z0-9]{12,}'].join(''), 'g'),
  new RegExp(['github', '_pat_', '[A-Za-z0-9_]{12,}'].join(''), 'g'),
];

function sanitizeText(raw) {
  let out = String(raw || '');
  for (const re of PRIVACY_SCRUB_PATTERNS) {
    re.lastIndex = 0;
    out = out.replace(re, '[redacted]');
  }
  return out;
}

function hasPrivacyMatch(text) {
  const s = String(text || '');
  return PRIVACY_SCRUB_PATTERNS.some((re) => {
    re.lastIndex = 0;
    return re.test(s);
  });
}

function isCleanForShowcase(plugin) {
  const blob = JSON.stringify({
    id: plugin.id,
    displayName: plugin.displayName,
    description: plugin.description,
    tags: plugin.taxonomy?.tags,
  });
  return !hasPrivacyMatch(blob);
}

function copyIfNeeded(src, dest, { force = false, label = '' } = {}) {
  if (!existsSync(src)) {
    throw new Error(`Missing required source file (${label || basename(src)}): ${src}`);
  }
  if (!force && existsSync(dest)) {
    const sStat = statSync(src);
    const dStat = statSync(dest);
    if (sStat.size === dStat.size) {
      console.log(`[skip] ${label || basename(dest)} (${(dStat.size / 1024).toFixed(1)} KB, unchanged)`);
      return;
    }
  }
  copyFileSync(src, dest);
  const sz = statSync(dest).size;
  console.log(`[copy] ${label || basename(dest)} (${(sz / 1024).toFixed(1)} KB)`);
}

function resolveHonkaiStill(fileName) {
  const candidates = [
    join(INTRO_V1_SHOWCASE, fileName),
    join(PRISM_INTRO_SHOWCASE, fileName),
  ];
  for (const cand of candidates) {
    if (existsSync(cand)) return cand;
  }
  throw new Error(`Missing required SFW Honkai3 still (${fileName}) in sibling showcase directories.`);
}

function resolveHonkaiSourceVideo() {
  const candidates = [];
  if (process.env.HONKAI3_SOURCE_MP4) {
    candidates.push(resolve(process.env.HONKAI3_SOURCE_MP4));
  }
  candidates.push(join(INTRO_V1_SHOWCASE, 'honkai3-source.mp4'));
  candidates.push(join(PRISM_INTRO_SHOWCASE, 'honkai3-hero.mp4'));
  for (const cand of candidates) {
    if (cand && existsSync(cand)) return cand;
  }
  throw new Error(
    'Unable to locate SFW Honkai3 60fps source video. Set HONKAI3_SOURCE_MP4 or ensure ../agy-market-intro/assets/showcase/honkai3-source.mp4 exists.',
  );
}

async function fetchWithTimeout(url, timeoutMs = FETCH_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      cache: 'no-store',
      signal: ctrl.signal,
      headers: { 'User-Agent': 'agy-market-v231-promo-asset-prep/1.0' },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonStrict(url) {
  const res = await fetchWithTimeout(url, 30000);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.json();
}

function sanitizeSvgContent(rawSvg) {
  let svg = String(rawSvg || '');
  if (!/<svg\b/i.test(svg)) return null;
  // Strip active/dangerous SVG elements & attributes
  svg = svg
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!ENTITY[\s\S]*?>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*\/>/gi, '')
    .replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');

  // Reject if any suspicious vector or privacy token remains
  if (/<script\b|<foreignObject\b|<!ENTITY|javascript:|on[a-z]+\s*=/i.test(svg)) return null;
  if (hasPrivacyMatch(svg)) return null;
  return svg;
}

async function downloadAndSanitizeIcon(plugin, allowedIconsSet, { force = false } = {}) {
  const rawUrl = plugin?.media?.iconUrl;
  if (!rawUrl || typeof rawUrl !== 'string') return null;

  let fileName = '';
  let remoteUrl = rawUrl.trim();
  if (/^https?:\/\//i.test(remoteUrl)) {
    try {
      const parsed = new URL(remoteUrl);
      fileName = basename(parsed.pathname);
    } catch {
      return null;
    }
  } else if (remoteUrl.startsWith('/assets/showcase/icons/')) {
    fileName = basename(remoteUrl.split('?')[0]);
    remoteUrl = `${CATALOG_BASE_URL}/icons/${fileName}`;
  } else {
    fileName = basename(remoteUrl.split('?')[0]);
    remoteUrl = `${CATALOG_BASE_URL}/icons/${fileName}`;
  }

  const ext = extname(fileName).toLowerCase();
  if (!fileName || !SAFE_ICON_EXTS.has(ext) || fileName.includes('..') || /[/\\]/.test(fileName)) {
    return null;
  }

  const destIcon = join(ICONS_DIR, fileName);

  // Reuse already-downloaded clean icon unless --force
  if (!force && existsSync(destIcon)) {
    try {
      const st = statSync(destIcon);
      if (st.size > 0) {
        if (ext === '.svg') {
          const clean = sanitizeSvgContent(readFileSync(destIcon, 'utf8'));
          if (!clean) {
            rmSync(destIcon, { force: true });
            return null;
          }
          writeFileSync(destIcon, clean, 'utf8');
        }
        allowedIconsSet.add(fileName);
        return `/assets/showcase/icons/${fileName}`;
      }
    } catch {
      /* re-download below */
    }
  }

  try {
    const res = await fetchWithTimeout(remoteUrl, 12000);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 2 * 1024 * 1024) return null;

    if (ext === '.svg') {
      const cleanSvg = sanitizeSvgContent(buf.toString('utf8'));
      if (!cleanSvg) return null;
      writeFileSync(destIcon, cleanSvg, 'utf8');
    } else {
      writeFileSync(destIcon, buf);
    }
    allowedIconsSet.add(fileName);
    return `/assets/showcase/icons/${fileName}`;
  } catch {
    return null;
  }
}

async function runPool(items, concurrency, worker) {
  let cursor = 0;
  const results = new Array(items.length);
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

function trimReadme(md, maxChars = 4800) {
  const clean = sanitizeText(md).trim();
  if (!clean) return '';
  if (clean.length <= maxChars) return clean;
  const cut = clean.slice(0, maxChars);
  const lastNewline = cut.lastIndexOf('\n');
  return `${(lastNewline > maxChars * 0.65 ? cut.slice(0, lastNewline) : cut).trim()}\n\n> …（更多完整说明请参阅 GitHub 仓库 README）`;
}

function normalizeThemesPreview(themesPreview) {
  if (!Array.isArray(themesPreview)) return [];
  return themesPreview
    .filter((item) => item && typeof item === 'object')
    .map((item, idx) => ({
      id: String(item.id || `theme-${idx}`),
      label: sanitizeText(item.label || item.id || `Theme ${idx + 1}`),
      mode: item.mode === 'light' ? 'light' : 'dark',
      hasWallpapers: Boolean(item.hasWallpapers),
      ...(item.seeds && typeof item.seeds === 'object' ? { seeds: { ...item.seeds } } : {}),
    }));
}

function preserveExactCapabilitiesSchema(rawCap = {}) {
  const cap = structuredClone(rawCap || {});
  // Enforce exact nested schema: `hasWallpapers` ONLY inside `capabilities.themesPreview[i]`
  delete cap.hasWallpapers;
  if (Array.isArray(cap.themesPreview)) {
    cap.themesPreview = normalizeThemesPreview(cap.themesPreview);
  }
  return cap;
}

function buildScheduledPreviewPlugin() {
  return {
    id: 'demo-community__repo-pulse-cron',
    canonicalName: 'repo-pulse-cron',
    scopedName: 'demo-community--repo-pulse-cron',
    forceScopedInstall: true,
    _track: 'unverified',
    _showcasePreview: true,
    builtin: 'schedule',
    displayName: 'Repo Pulse Cron',
    description: {
      zh: '基于 builtin: "schedule" 的仓库状态与依赖定时巡检示例（能力演示条目 · 当前线上目录 0 款）。',
      en: 'Cron-based repository health & dependency pulse demo via builtin: "schedule" (Capability preview · 0 live catalog entries currently).',
    },
    version: '1.0.0',
    gitTag: 'v1.0.0',
    commitSha: '202612280000000000000000000000000000c201',
    repository: {
      url: 'https://github.com/antigravity-community/repo-pulse-cron',
      repositoryId: 1999999001,
      ownerId: 199999900,
      stars: 0,
      pluginRoot: '.',
    },
    distribution: {
      tarballUrl: 'https://github.com/antigravity-community/repo-pulse-cron/archive/v1.0.0.tar.gz',
      sha256: 'c201a9f8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0',
      sizeBytes: 24576,
      npmMirrorPkg: null,
      preservePaths: [],
    },
    media: {
      iconUrl: null,
      screenshots: [],
    },
    taxonomy: {
      categories: ['automation'],
      tags: ['scheduled-automation', 'cron', 'schedule', 'capability-preview'],
      platforms: ['win32', 'darwin', 'linux'],
    },
    capabilities: {
      badges: ['scheduled-automation'],
      builtin: 'schedule',
      rulesEstimatedTokens: 0,
      mcpServers: [],
      mcpRemoteDomains: [],
      hookEvents: [],
      hostEnhancementKind: [],
      themesPreview: [],
      reviewReasons: [],
    },
    ranking: {
      score: 40,
    },
    updatedAt: '2026-12-28T08:00:00Z',
  };
}

const FALLBACK_READMES_ZH = Object.freeze({
  'azwosile__agy-market': `# AGY Market · 反重力插件市场 (v2.3.1)

**Google Antigravity 社区可视化插件市场侧边栏与 CLI 套件**，全面对齐 Antigravity \`v2.34–v2.43.1\` 更新生态。

## 核心亮点

- **v2.43 原生 \`/theme\` 社区主题画廊**：支持粉色二级筛选（全部美化 / 原生主题 / 含壁纸）、卡片色点、抽屉 2×2 迷你色卡与 Apply 指引，并配备静态安全门禁。
- **10 类能力徽章与 Agent Plugins 1.1**：完整识别 \`native-theme\`、\`mcp-app\`、\`scheduled-automation\` 与便携 \`mcp.json\` / \`hooks.json\` / \`.antigravity-plugin\`。
- **双端 176 官方保留名防撞与中文审核提示**：覆盖 \`local-hooks\` 与 \`mcp-variables\`，并支持宽屏 3 列与底部 124px 悬浮输入框安全避让。
- **命令行一键安装**：\`npx --yes github:azwosile/agy-market\``,
  'azwosile__agy-wallpaper-prism': `# Wallpaper Prism (v2.6.0)

**Antigravity 极光毛玻璃皮肤与动态壁纸引擎** — 无需修改 \`app.asar\`，原生兼容官方 \`/theme\` 共存。

## v2.6.0 主要更新

- **官方 \`/theme\` 壁纸无损共存**：开启 Prism 动态壁纸时自动退让原生主题壁纸层，关闭即刻无损恢复。
- **\`host-native\` 配色继承模式**：完整保留宿主自定义 \`/theme\` 调色变量（\`--sidebar\` / \`--card\` / \`--foreground\`）。
- **Antigravity v2.43 宿主控件全适配**：兼容 \`.surface-glass\` 浮层、Enhanced File Viewer 护眼背板与 Floating Composer 悬浮输入框。`,
  'demo-community__repo-pulse-cron': `# Repo Pulse Cron（能力演示条目）

> **诚实说明**：当前线上实时目录中 \`scheduled-automation\` 插件数量为 **0** 款。本条目为基于 Antigravity \`builtin: "schedule"\` 规范构建的能力演示示例，用于展示 \`⏰ 定时自动化\` 徽章效果，并替换尾部不可见条目以保持目录总数精确不变。

## 能力声明

- **触发方式**：\`builtin: "schedule"\` Cron 定时计划
- **适用场景**：定时检查仓库提交、依赖更新与构建健康状态`,
});

const FALLBACK_READMES_EN = Object.freeze({
  'demo-community__repo-pulse-cron': `# Repo Pulse Cron (Capability Preview)

> **Honest Disclosure**: The live catalog currently contains **0** \`scheduled-automation\` plugins. This sanitized preview entry demonstrates the \`builtin: "schedule"\` badge (\`⏰ Scheduled Automation\`) while replacing one off-screen tail entry so the total catalog count remains exact.`,
});

function computeLiveMetrics(verifiedList, unverifiedList) {
  const all = [...verifiedList, ...unverifiedList];
  const uiThemes = all.filter((p) => (p.taxonomy?.categories || []).includes('ui-themes'));
  const hasNativeTheme = (p) =>
    (p.capabilities?.badges || []).includes('native-theme') ||
    (Array.isArray(p.capabilities?.themesPreview) && p.capabilities.themesPreview.length > 0);
  const hasWp = (p) =>
    Array.isArray(p.capabilities?.themesPreview) &&
    p.capabilities.themesPreview.some((t) => Boolean(t?.hasWallpapers));
  const hasReview = (p) =>
    Array.isArray(p.capabilities?.reviewReasons) && p.capabilities.reviewReasons.length > 0;

  return {
    total: all.length,
    track1: verifiedList.length,
    track2: unverifiedList.length,
    nativeTheme: all.filter(hasNativeTheme).length,
    hasWallpapers: all.filter(hasWp).length,
    uiThemesTotal: uiThemes.length,
    uiThemesNative: uiThemes.filter(hasNativeTheme).length,
    uiThemesWallpapers: uiThemes.filter(hasWp).length,
    mcpApp: all.filter((p) => (p.capabilities?.badges || []).includes('mcp-app')).length,
    reviewReasonsTotal: all.filter(hasReview).length,
    localHooks: all.filter((p) => (p.capabilities?.reviewReasons || []).includes('local-hooks')).length,
    mcpVariables: all.filter((p) => (p.capabilities?.reviewReasons || []).includes('mcp-variables')).length,
    liveScheduledAutomation: all.filter((p) => (p.capabilities?.badges || []).includes('scheduled-automation')).length,
  };
}

async function buildCatalogSnapshot({ offline = false, force = false } = {}) {
  const outPath = join(SHOWCASE_DIR, 'catalog-snapshot.json');

  if (offline) {
    if (!existsSync(outPath)) {
      throw new Error(`--offline specified, but ${outPath} does not exist yet. Run online once first.`);
    }
    const cached = JSON.parse(readFileSync(outPath, 'utf8'));
    console.log(
      `[offline] Reusing cached catalog-snapshot.json (${cached.meta?.totalCatalogCount} total, generatedAt=${cached.generatedAt})`,
    );
    return cached;
  }

  console.log(`[fetch] Pulling LIVE catalog from ${CATALOG_BASE_URL}/ ...`);
  const [verifiedDoc, unverifiedDoc, readmesDoc] = await Promise.all([
    fetchJsonStrict(`${CATALOG_BASE_URL}/index.json`),
    fetchJsonStrict(`${CATALOG_BASE_URL}/unverified-index.json`),
    fetchJsonStrict(`${CATALOG_BASE_URL}/readmes.json`),
  ]);

  const rawVerified = Array.isArray(verifiedDoc.plugins) ? verifiedDoc.plugins : [];
  const rawUnverified = Array.isArray(unverifiedDoc.plugins) ? unverifiedDoc.plugins : [];
  if (rawVerified.length === 0 || rawUnverified.length === 0) {
    throw new Error(`Unexpected empty live catalog: Track-1=${rawVerified.length}, Track-2=${rawUnverified.length}`);
  }

  const liveMetrics = computeLiveMetrics(rawVerified, rawUnverified);

  // Exact authentic category counts across ALL live plugins
  const categoryCounts = { all: rawVerified.length + rawUnverified.length };
  const primaryCategoryCounts = {};
  for (const c of ALL_CATEGORIES) {
    categoryCounts[c] = 0;
    primaryCategoryCounts[c] = 0;
  }
  for (const p of [...rawVerified, ...rawUnverified]) {
    const cats =
      Array.isArray(p.taxonomy?.categories) && p.taxonomy.categories.length > 0
        ? p.taxonomy.categories
        : ['other'];
    primaryCategoryCounts[cats[0]] = (primaryCategoryCounts[cats[0]] || 0) + 1;
    for (const c of cats) {
      categoryCounts[c] = (categoryCounts[c] || 0) + 1;
    }
  }

  // Match all featured real online plugins dynamically
  const featuredIds = {};
  const requiredTrack2Ids = [];
  for (const spec of FEATURED_SPEC) {
    const pool = spec.track === 'verified' ? rawVerified : rawUnverified;
    const matched = pool.find((p) => p.id === spec.exactId) || pool.find(spec.match);
    if (!matched) {
      throw new Error(`Required live featured plugin "${spec.key}" (${spec.exactId}) not found in live ${spec.track} catalog!`);
    }
    featuredIds[spec.key] = matched.id;
    if (spec.track === 'unverified') {
      requiredTrack2Ids.push(matched.id);
    }
  }

  // 1. Keep ALL real Track-1 verified plugins
  const verifiedClones = rawVerified.map((p) => {
    const clone = structuredClone(p);
    clone._track = 'verified';
    delete clone.hasWallpapers;
    clone.capabilities = preserveExactCapabilitiesSchema(clone.capabilities);
    if (clone.description && typeof clone.description === 'object') {
      clone.description = {
        zh: sanitizeText(clone.description.zh || clone.description.en || ''),
        en: sanitizeText(clone.description.en || clone.description.zh || ''),
      };
    }
    return clone;
  });

  // 2. Select rich curated Track-2 plugins (featured + rich native themes + top stars + all 15 categories)
  const unverifiedById = new Map(rawUnverified.map((p) => [p.id, p]));
  const selectedTrack2 = [];
  const selectedIds = new Set();

  const trySelect = (p) => {
    if (!p || selectedIds.has(p.id) || !isCleanForShowcase(p)) return false;
    selectedIds.add(p.id);
    selectedTrack2.push(p);
    return true;
  };

  for (const id of requiredTrack2Ids) {
    trySelect(unverifiedById.get(id));
  }

  const byRankDesc = [...rawUnverified].sort((a, b) => {
    const scoreDiff = Number(b.ranking?.score ?? -1) - Number(a.ranking?.score ?? -1);
    if (scoreDiff !== 0) return scoreDiff;
    return Number(b.repository?.stars || 0) - Number(a.repository?.stars || 0);
  });

  // Ensure rich selection of real native-theme plugins (with real themesPreview color palettes & wallpapers)
  let curatedThemesCount = selectedTrack2.filter((p) => (p.capabilities?.badges || []).includes('native-theme')).length;
  for (const p of byRankDesc) {
    if (curatedThemesCount >= EXTRA_NATIVE_THEMES_TARGET) break;
    const isTheme = (p.capabilities?.badges || []).includes('native-theme') && (p.capabilities?.themesPreview || []).length > 0;
    if (!isTheme) continue;
    if (trySelect(p)) curatedThemesCount += 1;
  }

  // Ensure rich selection of real mcp-app and reviewReasons plugins in Track-2
  for (const p of byRankDesc) {
    if (selectedTrack2.filter((x) => (x.capabilities?.badges || []).includes('mcp-app')).length >= 10) break;
    if ((p.capabilities?.badges || []).includes('mcp-app')) trySelect(p);
  }
  for (const p of byRankDesc) {
    if (selectedTrack2.filter((x) => (x.capabilities?.reviewReasons || []).length > 0).length >= 8) break;
    if ((p.capabilities?.reviewReasons || []).length > 0) trySelect(p);
  }

  // Ensure every single one of the 15 categories is represented in curated plugins
  const coveredCats = new Set();
  for (const p of [...verifiedClones, ...selectedTrack2]) {
    for (const c of p.taxonomy?.categories || []) coveredCats.add(c);
  }
  for (const cat of ALL_CATEGORIES) {
    if (coveredCats.has(cat)) continue;
    const match = byRankDesc.find(
      (p) => !selectedIds.has(p.id) && (p.taxonomy?.categories || []).includes(cat) && isCleanForShowcase(p),
    );
    if (match && trySelect(match)) {
      for (const c of match.taxonomy?.categories || []) coveredCats.add(c);
    }
  }

  // Fill remaining curated slots up to CURATED_TRACK2_TARGET with top-ranked clean entries
  const repoCount = new Map();
  for (const p of selectedTrack2) {
    const rid = p.repository?.repositoryId;
    if (rid) repoCount.set(rid, (repoCount.get(rid) || 0) + 1);
  }
  for (const p of byRankDesc) {
    if (selectedTrack2.length >= CURATED_TRACK2_TARGET) break;
    const rid = p.repository?.repositoryId;
    if (rid && (repoCount.get(rid) || 0) >= 2) continue;
    if (trySelect(p) && rid) {
      repoCount.set(rid, (repoCount.get(rid) || 0) + 1);
    }
  }

  const curatedTrack2Clones = selectedTrack2.map((p) => {
    const clone = structuredClone(p);
    clone._track = 'unverified';
    clone.forceScopedInstall = true;
    delete clone.hasWallpapers;
    clone.capabilities = preserveExactCapabilitiesSchema(clone.capabilities);
    if (clone.description && typeof clone.description === 'object') {
      clone.description = {
        zh: sanitizeText(clone.description.zh || clone.description.en || ''),
        en: sanitizeText(clone.description.en || clone.description.zh || ''),
      };
    }
    return clone;
  });

  // 3. Insert 1 honest `scheduled-automation` preview (`Repo Pulse Cron`), replacing 1 off-screen tail entry
  //    so total count stays EXACTLY equal to live catalog total AND live native-theme / hasWallpapers / mcp-app /
  //    reviewReasons counts stay 100% unperturbed!
  const remainingTrack2 = rawUnverified.filter((p) => !selectedIds.has(p.id));
  const isSafeReplacementCandidate = (p, requireAutomationCat) => {
    const cats = Array.isArray(p.taxonomy?.categories) ? p.taxonomy.categories : ['other'];
    const badges = Array.isArray(p.capabilities?.badges) ? p.capabilities.badges : [];
    const previews = Array.isArray(p.capabilities?.themesPreview) ? p.capabilities.themesPreview : [];
    const reviews = Array.isArray(p.capabilities?.reviewReasons) ? p.capabilities.reviewReasons : [];
    if (cats.includes('ui-themes')) return false;
    if (badges.includes('native-theme') || badges.includes('mcp-app') || badges.includes('scheduled-automation')) return false;
    if (previews.length > 0 || reviews.length > 0) return false;
    if (Number(p.repository?.stars || 0) > 0) return false;
    if (requireAutomationCat) {
      return cats.length === 1 && cats[0] === 'automation';
    }
    return true;
  };

  let replaceIdx = remainingTrack2.findIndex((p) => isSafeReplacementCandidate(p, true));
  if (replaceIdx < 0) {
    replaceIdx = remainingTrack2.findIndex((p) => isSafeReplacementCandidate(p, false));
  }
  if (replaceIdx < 0) {
    throw new Error('Unable to locate a safe off-screen Track-2 tail entry to swap for Repo Pulse Cron preview.');
  }

  const replacedTailEntry = remainingTrack2.splice(replaceIdx, 1)[0];
  const scheduledPreviewPlugin = buildScheduledPreviewPlugin();
  curatedTrack2Clones.push(scheduledPreviewPlugin);
  featuredIds.repoPulseCron = scheduledPreviewPlugin.id;

  // Compact tail descriptors preserving exact categories, badges, native-theme, hasWallpapers, and reviewReasons!
  const track2TailCategories = remainingTrack2.map((p) => {
    const cats =
      Array.isArray(p.taxonomy?.categories) && p.taxonomy.categories.length > 0
        ? p.taxonomy.categories
        : ['other'];
    const badges =
      Array.isArray(p.capabilities?.badges) && p.capabilities.badges.length > 0
        ? p.capabilities.badges
        : ['declarative-only'];
    const previews = Array.isArray(p.capabilities?.themesPreview) ? p.capabilities.themesPreview : [];
    const reviewReasons = Array.isArray(p.capabilities?.reviewReasons) ? p.capabilities.reviewReasons : [];
    const hasNativeTheme = badges.includes('native-theme') || previews.length > 0;
    const hasWallpapers = previews.some((t) => Boolean(t?.hasWallpapers));
    return {
      categories: cats,
      badges,
      ...(hasNativeTheme ? { hasNativeTheme: true } : {}),
      ...(hasWallpapers ? { hasWallpapers: true } : {}),
      ...(reviewReasons.length > 0 ? { reviewReasons } : {}),
    };
  });

  // 4. Download & sanitize local icons for all Track-1 + curated Track-2 plugins
  const allowedIcons = new Set();
  const allCurated = [...verifiedClones, ...curatedTrack2Clones];
  console.log(`[icons] Downloading & sanitizing icons for ${allCurated.length} curated plugins...`);
  await runPool(allCurated, ICON_FETCH_CONCURRENCY, async (plugin) => {
    const localIconUrl = await downloadAndSanitizeIcon(plugin, allowedIcons, { force });
    plugin.media = {
      ...(plugin.media || {}),
      iconUrl: localIconUrl,
      screenshots: [],
    };
  });

  // Prune stale icons in assets/showcase/icons/
  for (const existing of readdirSync(ICONS_DIR)) {
    if (!allowedIcons.has(existing)) {
      rmSync(join(ICONS_DIR, existing), { force: true });
    }
  }

  // 5. Extract sanitized Chinese & English READMEs for all curated plugins
  const entriesZh = readmesDoc.entriesZh || {};
  const entriesEn = readmesDoc.entriesEn || {};
  const entriesDefault = readmesDoc.entries || {};
  const readmesZh = {};
  const readmesEn = {};

  for (const p of allCurated) {
    const rawZh = entriesZh[p.id] || (/[\u4e00-\u9fff]/.test(entriesDefault[p.id] || '') ? entriesDefault[p.id] : '');
    const rawEn = entriesEn[p.id] || entriesDefault[p.id] || '';
    const zhContent = trimReadme(FALLBACK_READMES_ZH[p.id] || rawZh || '');
    const enContent = trimReadme(FALLBACK_READMES_EN[p.id] || rawEn || '');
    if (zhContent) {
      readmesZh[p.id] = zhContent;
    } else {
      const descZh = p.description?.zh || p.description?.en || p.displayName;
      readmesZh[p.id] = `# ${p.displayName}\n\n${descZh}\n\n- **版本**：\`v${p.version}\`\n- **仓库**：${p.repository?.url || 'GitHub'}\n- **安装目录**：\`${p.forceScopedInstall ? p.scopedName : p.canonicalName}\`\n`;
    }
    if (enContent) {
      readmesEn[p.id] = enContent;
    }
  }

  // Sanity-assert exact total count & nested themesPreview[i].hasWallpapers schema
  const snapshotTotal = verifiedClones.length + curatedTrack2Clones.length + track2TailCategories.length;
  if (snapshotTotal !== liveMetrics.total) {
    throw new Error(`Snapshot total mismatch: got ${snapshotTotal}, expected live total ${liveMetrics.total}`);
  }
  for (const p of allCurated) {
    if (Object.hasOwn(p, 'hasWallpapers') || Object.hasOwn(p.capabilities || {}, 'hasWallpapers')) {
      throw new Error(`Invalid top-level/capabilities hasWallpapers schema detected on ${p.id}`);
    }
  }

  const snapshot = {
    schemaVersion: 2,
    sanitized: true,
    privacyChecked: true,
    sourceUrl: `${CATALOG_BASE_URL}/`,
    catalogVersion: verifiedDoc.catalogVersion || '',
    generatedAt: verifiedDoc.generatedAt || new Date().toISOString(),
    meta: {
      totalCatalogCount: liveMetrics.total,
      verifiedCount: liveMetrics.track1,
      track2Count: liveMetrics.track2,
      curatedTrack2Count: curatedTrack2Clones.length,
      tailTrack2Count: track2TailCategories.length,
      categoryCount: ALL_CATEGORIES.length,
      categoryCounts,
      primaryCategoryCounts,
      liveMetrics: {
        ...liveMetrics,
        showcaseScheduledPreview: 1,
        replacedTailId: replacedTailEntry.id,
      },
      featuredIds,
    },
    verifiedPlugins: verifiedClones,
    curatedTrack2Plugins: curatedTrack2Clones,
    track2TailCategories,
    readmesZh,
    readmesEn,
  };

  writeFileSync(outPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  console.log(
    `[ok] Wrote catalog-snapshot.json (${(statSync(outPath).size / 1024).toFixed(1)} KB): ` +
      `total=${liveMetrics.total} (Track-1=${liveMetrics.track1}, Track-2=${liveMetrics.track2}: ` +
      `${curatedTrack2Clones.length} curated incl. Repo Pulse Cron + ${track2TailCategories.length} tail), ` +
      `native-theme=${liveMetrics.nativeTheme} (ui-themes=${liveMetrics.uiThemesNative}), ` +
      `hasWallpapers=${liveMetrics.hasWallpapers} (ui-themes=${liveMetrics.uiThemesWallpapers}), ` +
      `mcp-app=${liveMetrics.mcpApp}, reviewReasons=${liveMetrics.reviewReasonsTotal} ` +
      `(local-hooks=${liveMetrics.localHooks}, mcp-variables=${liveMetrics.mcpVariables}), ` +
      `liveScheduled=${liveMetrics.liveScheduledAutomation} (+1 honest preview), ${allowedIcons.size} local icons`,
  );
  console.log('[featured]', JSON.stringify(featuredIds, null, 2));
  return snapshot;
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const offline = args.includes('--offline');

  mkdirSync(SHOWCASE_DIR, { recursive: true });
  mkdirSync(ICONS_DIR, { recursive: true });

  // 1. Copy real Wallpaper Prism v2.6.0 wallpaper-inject.js
  copyIfNeeded(WALLPAPER_INJECT_SRC, join(SHOWCASE_DIR, 'wallpaper-inject.js'), {
    force,
    label: 'wallpaper-inject.js (v2.6.0)',
  });

  // 2. Copy real AGY Market v2.3.1 market_pane UI (redacting token placeholder text for strict privacy grep) & brand logo
  if (!existsSync(MARKET_PANE_SRC)) {
    throw new Error(`Missing AGY Market v2.3.1 compiled UI: ${MARKET_PANE_SRC}`);
  }
  const ghpPrefix = ['ghp', '_'].join('');
  const patPrefix = ['github', 'pat', ''].join('_');
  const tokenHintRe = new RegExp(`['"]${ghpPrefix}\\.\\.\\.\\s*/\\s*${patPrefix}\\.\\.\\.['"]`, 'g');
  const rawMarketHtml = readFileSync(MARKET_PANE_SRC, 'utf8').replace(
    tokenHintRe,
    "'GitHub Personal Access Token (optional)'",
  );
  if (rawMarketHtml.includes(ghpPrefix) || rawMarketHtml.includes(patPrefix)) {
    throw new Error('Token placeholder redaction incomplete in market-pane.html');
  }
  const marketHtmlDest = join(SHOWCASE_DIR, 'market-pane.html');
  writeFileSync(marketHtmlDest, rawMarketHtml, 'utf8');
  console.log(`[ok] Wrote market-pane.html v2.3.1 (${(Buffer.byteLength(rawMarketHtml, 'utf8') / 1024).toFixed(1)} KB, token placeholder redacted)`);

  copyIfNeeded(MARKET_LOGO_SRC, join(SHOWCASE_DIR, 'logo.svg'), {
    force,
    label: 'logo.svg',
  });

  // 3. Copy vetted SFW Honkai3 stills + 60fps source video from relative sibling directory
  for (const still of HONKAI3_STILLS) {
    copyIfNeeded(resolveHonkaiStill(still), join(SHOWCASE_DIR, still), {
      force,
      label: still,
    });
  }

  const honkaiVideoSrc = resolveHonkaiSourceVideo();
  copyIfNeeded(honkaiVideoSrc, join(SHOWCASE_DIR, 'honkai3-source.mp4'), {
    force,
    label: 'honkai3-source.mp4 (SFW 60fps source)',
  });

  // 4. Fetch live gh-pages catalog & build sanitized catalog-snapshot.json + local icons
  await buildCatalogSnapshot({ offline, force });
  console.log('[done] Showcase assets prepared cleanly.');
}

main().catch((err) => {
  console.error('[error]', err?.stack || err?.message || String(err));
  process.exit(1);
});
