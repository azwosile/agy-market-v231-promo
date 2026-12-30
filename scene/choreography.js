// Deterministic 15-Shot Optical Choreography Engine for AGY Market v2.3.1
// - Ported v2 Zero Cursor Drift: viewport-local #market-cursor & #market-ripple-1..3 inside #market-viewport
//   (1:1 coordinate space with #market-frame, tip offset (-5px, -3.5px), resolved AFTER reconcileMarketUI
//   with per-beat coordinate caching).
// - Ported v2 Zero UI Jitter: NO beat-transient scale bumps on camScale; smooth continuous camera across
//   all shot boundaries; scrollbar-gutter: stable & hidden scrollbars inside /market.
// - Adaptive mobile Bilibili readability: deepened .ambient-scrim & 1.35x-1.50x focused framing in Acts 3-4.
// - 100% idempotent window.__setTime(tSec) safe for 8-chunk parallel Colab rendering & arbitrary still jumps.

import { MarketPrismWebGL } from '/scene/webgl-prism.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / Math.max(1e-6, b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeInOutCubic = (t) => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const easeOutBack = (t) => {
  const x = clamp(t, 0, 1);
  const c1 = 1.38;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const bezier2 = (p0, p1, p2, t) => {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * p1 + t * t * p2;
};

// Exact live gh-pages catalog plugin IDs (verified by @assets-backend against 2026-12-28T11:00:08Z snapshot)
const FEATURED_IDS = {
  agyMarket: 'azwosile__agy-market',
  wallpaperPrism: 'azwosile__agy-wallpaper-prism',
  agentTeam: 'rein1t__agy-agent-team',
  agySoul: 'sparkbubble__agy-soul',
  chuanban: 'anarcadia__chuanban-antigravity-theme-patch--plugins-chuanban-antigravity-themes',
  geminiChanElements: 'orangeorcadraws__gemini-chan-theme',
  amadeusKurisu: 'quochoangngo911-dev__amadeus-kurisu-antigravity',
  cosmicHorizons: 'javamercy__antigravity-themes',
  vanGoghGallery: 'polohu886__agy-vangogh-themes',
  snowcat: 'nurikw3__antigravity-snowcat',
  agyContext: 'elvisc06__antigravity-context-viewer',
  bugFence: 'bug-fence__bugfence-agent-plugin',
  repoPulseCron: 'demo-community__repo-pulse-cron',

  // Act 2 Obsidian Aurora showcase pinned order (100% clean first-party + flagship community cards)
  act2AuroraPins: [
    'azwosile__agy-market',
    'azwosile__agy-wallpaper-prism',
    'rein1t__agy-agent-team',
    'elvisc06__antigravity-context-viewer',
    'orangeorcadraws__gemini-chan-theme',
    'polohu886__agy-vangogh-themes',
  ],

  // Act 3 theme showcase pinned order & detail drawer target (Cosmic Horizons -> 2x2 swatches + Apply guide)
  act3ThemePins: [
    'orangeorcadraws__gemini-chan-theme',
    'polohu886__agy-vangogh-themes',
    'javamercy__antigravity-themes',
    'anarcadia__chuanban-antigravity-theme-patch--plugins-chuanban-antigravity-themes',
  ],
  themeDrawerPrimary: [
    'javamercy__antigravity-themes',
    'orangeorcadraws__gemini-chan-theme',
    'polohu886__agy-vangogh-themes',
  ],
  themeDrawerTitleHints: ['Cosmic Horizons', 'Gemini-chan Elements', 'AGY Van Gogh Gallery', 'Chuanban'],

  // Act 4 Light Mode 3 new badges pinned order (native-theme + mcp-app + honest scheduled-automation preview)
  act4BadgePins: [
    'polohu886__agy-vangogh-themes',
    'rein1t__agy-agent-team',
    'demo-community__repo-pulse-cron',
  ],

  // Act 5 BugFence Chinese blue host-review drawer & 3-column maximized grid pins
  reviewDrawerPrimary: [
    'bug-fence__bugfence-agent-plugin',
    'sparkbubble__agy-soul',
  ],
  reviewDrawerTitleHints: ['BugFence', 'agy-soul'],
  act5MaximizedPins: [
    'azwosile__agy-market',
    'azwosile__agy-wallpaper-prism',
    'elvisc06__antigravity-context-viewer',
    'rein1t__agy-agent-team',
    'bug-fence__bugfence-agent-plugin',
    'sparkbubble__agy-soul',
  ],
};

const INSTALL_CMD = 'npx --yes github:azwosile/agy-market';
const DEMO_GH_URL = 'https://github.com/demo-org/agy-portable-plugin';

// Built-in 15-line fallback schedule (exact IDs 01_hook_positioning .. 15_opensource_cta, ~100s)
const FALLBACK_LINES = [
  { id: '01_hook_positioning', act: 1, stepTag: 'ACT 01', callout: 'Antigravity 开源侧边栏插件市场 · v2.3.1', startSec: 0.40, endSec: 7.20, subtitle: '用 Antigravity 装社区扩展总靠翻仓库？开源侧边栏插件市场 AGY Market 升至 v2.3.1。' },
  { id: '02_month_sync', act: 1, stepTag: 'ACT 01', callout: 'Antigravity v2.34–v2.43.1 近一月更新对齐', startSec: 7.60, endSec: 13.70, subtitle: '近一月官方连更十余版，开放原生 /theme 主题与多项新规，市场已第一时间对齐。' },
  { id: '03_aurora_scale', act: 2, stepTag: 'ACT 02', callout: 'Obsidian Aurora 界面 · 1,366 款开源扩展', startSec: 14.20, endSec: 23.60, subtitle: '界面全面换上通透的 Obsidian Aurora 极光玻璃风格，双轨目录从八百多款涨到超一千三百款，本地运行零追踪。' },
  { id: '04_theme_gap', act: 3, stepTag: 'ACT 03', callout: 'v2.43 原生 /theme 社区主题画廊 · 127 款主题', startSec: 24.10, endSec: 30.30, subtitle: '最大亮点是补上官方空缺的社区原生主题画廊，已汇聚百余款真实主题与壁纸包。' },
  { id: '05_theme_filter', act: 3, stepTag: 'ACT 03', callout: '粉色二级筛选：原生主题 / 含壁纸', startSec: 30.70, endSec: 36.50, subtitle: '切进界面美化分类，粉色二级筛选一键滤出原生主题和壁纸，卡片直览色点。' },
  { id: '06_theme_drawer', act: 3, stepTag: 'ACT 03', callout: '2×2 迷你色卡预览 · 零 CDP 一键 Apply', startSec: 36.90, endSec: 42.40, subtitle: '详情抽屉提供四格迷你色卡与 Apply 指引，零 CDP 换肤、卸载自动还原。' },
  { id: '07_theme_gate', act: 3, stepTag: 'ACT 03', callout: '目录静态安全门禁：拦截非法 .gif 与 SVG 注入', startSec: 42.80, endSec: 47.70, subtitle: '目录门禁自动拦截非法动图、越界路径与 SVG 注入，美观又省心。' },
  { id: '08_light_badges', act: 4, stepTag: 'ACT 04', callout: '浅色模式 · 10 类能力徽章（含 3 类新增）', startSec: 48.20, endSec: 54.40, subtitle: '切到清爽浅色模式，十类能力徽章新增原生主题、MCP 应用界面与定时自动化。' },
  { id: '09_mcp_apps', act: 4, stepTag: 'ACT 04', callout: '63 款 MCP Apps · Agent Plugins 1.1 规范', startSec: 54.80, endSec: 60.20, subtitle: '带面板的 MCP 应用与跨工具便携插件，装前就能一眼看清能力边界。' },
  { id: '10_url_preflight', act: 4, stepTag: 'ACT 04', callout: 'GitHub 链接直装预检 · 权限增量守护', startSec: 60.60, endSec: 65.70, subtitle: '未收录仓库贴入 GitHub 链接就能自动解析，并纳入权限增量守护。' },
  { id: '11_conflicts_review', act: 5, stepTag: 'ACT 05', callout: '176 官方保留名防撞 · 21 内置技能体检', startSec: 66.20, endSec: 73.40, subtitle: '安全底座双端接入一百七十六个官方保留名防撞库，冲突雷达全面体检内置与新增技能。' },
  { id: '12_review_clearance', act: 5, stepTag: 'ACT 05', callout: '中文审核提示 · 宽屏 3 列 124px 悬浮框避让', startSec: 73.80, endSec: 80.90, subtitle: '需审核或受限工作区给出温和中文提示；宽屏三列底留一百二十四像素，不挡悬浮输入框。' },
  { id: '13_prism_cameo', act: 5, stepTag: 'PRISM v2.6', callout: 'Wallpaper Prism v2.6.0 · 官方 /theme 无损共存', startSec: 81.30, endSec: 85.80, subtitle: '配套壁纸插件 Prism 升至 v2.6.0，无损共存官方 /theme。' },
  { id: '14_upgrade_install', act: 6, stepTag: 'ACT 06', callout: '侧边栏原地升 v2.3.1 · 一行 npx 安装', startSec: 86.20, endSec: 92.50, subtitle: '老用户在侧边栏点检查更新原地升至 v2.3.1，新朋友一行 npx 命令几十秒装好。' },
  { id: '15_opensource_cta', act: 6, stepTag: 'OPEN SOURCE', callout: 'GitHub 完整开源 · 欢迎三连与 Star 支持', startSec: 92.90, endSec: 97.50, subtitle: '项目已在 GitHub 开源，欢迎收藏三连并点亮 Star 支持，我们下期见。' },
];

// Frame-exact 60fps prefetching player for honkai3-frames/%04d.jpg (0000..0720)
class HonkaiFramePlayer {
  constructor({
    baseUrl = '/media/honkai3-frames',
    startIndex = 0,
    totalFrames = 721,
    fps = 60,
    fallbackPoster = '/media/honkai3-poster.png',
  } = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.startIndex = Number(startIndex || 0);
    this.totalFrames = Math.max(1, Number(totalFrames || 721));
    this.fps = Number(fps || 60);
    this.fallbackPoster = fallbackPoster;
    this.cache = new Map();
    this.inflight = new Map();
    this.maxCache = 6;
    this.posterImg = null;
    this.framesUnavailable = false;
  }

  frameUrl(offset) {
    const wrapped = ((offset % this.totalFrames) + this.totalFrames) % this.totalFrames;
    const fileNum = this.startIndex + wrapped;
    return `${this.baseUrl}/${String(fileNum).padStart(4, '0')}.jpg`;
  }

  _loadImg(url) {
    return new Promise((resolve) => {
      const img = new Image();
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        img.onload = null;
        img.onerror = null;
        resolve(val);
      };
      const timer = setTimeout(() => done(null), 5000);
      img.decoding = 'sync';
      img.onload = () => done(img);
      img.onerror = () => done(null);
      img.src = url;
    });
  }

  async ensurePoster() {
    if (!this.posterImg) {
      this.posterImg = await this._loadImg(this.fallbackPoster);
    }
    return this.posterImg;
  }

  prefetch(offset, count = 2) {
    if (this.framesUnavailable) return;
    for (let k = 1; k <= count; k++) {
      const n = ((offset + k) % this.totalFrames + this.totalFrames) % this.totalFrames;
      if (!this.cache.has(n) && !this.inflight.has(n)) {
        const p = this._loadImg(this.frameUrl(n)).then((img) => {
          this.inflight.delete(n);
          if (img) this._put(n, img);
          return img;
        });
        this.inflight.set(n, p);
      }
    }
  }

  _put(n, img) {
    if (this.cache.has(n)) {
      const prev = this.cache.get(n);
      this.cache.delete(n);
      if (prev && prev !== img) { prev.onload = null; prev.onerror = null; prev.src = ''; }
    }
    this.cache.set(n, img);
    while (this.cache.size > this.maxCache) {
      const oldestKey = this.cache.keys().next().value;
      const old = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      if (old && old !== img) { old.onload = null; old.onerror = null; old.src = ''; }
    }
  }

  async getFrameForTime(tSec) {
    if (this.framesUnavailable) return this.ensurePoster();
    const offset = Math.floor(Math.max(0, tSec) * this.fps) % this.totalFrames;
    this.prefetch(offset, 2);
    if (this.cache.has(offset)) return this.cache.get(offset);
    if (this.inflight.has(offset)) {
      const img = await this.inflight.get(offset);
      if (img) return img;
    }
    const p = this._loadImg(this.frameUrl(offset)).then((img) => {
      this.inflight.delete(offset);
      if (img) this._put(((offset % this.totalFrames) + this.totalFrames) % this.totalFrames, img);
      return img;
    });
    this.inflight.set(offset, p);
    const img = await p;
    if (img) return img;
    if (this.cache.size === 0) this.framesUnavailable = true;
    return this.ensurePoster();
  }
}

function drawCoverParallax(ctx, img, cw, ch, px = 0, py = 0, extraScale = 1.0) {
  if (!ctx || !img || !img.naturalWidth) return;
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const scale = Math.max(cw / iw, ch / ih) * Math.max(1.0, extraScale);
  const dw = iw * scale;
  const dh = ih * scale;
  const maxX = Math.max(0, (dw - cw) * 0.45);
  const maxY = Math.max(0, (dh - ch) * 0.45);
  const dx = (cw - dw) * 0.5 + clamp(px, -maxX, maxX);
  const dy = (ch - dh) * 0.5 + clamp(py, -maxY, maxY);
  ctx.drawImage(img, dx, dy, dw, dh);
}

const el = (id) => document.getElementById(id);

const DOM = {
  webglCanvas: el('webgl-bg'),
  ambientCanvas: el('honkai-ambient'),
  ambientScrim: el('ambient-scrim'),
  cameraRig: el('camera-rig'),
  hubWindow: el('hub-window'),
  marketWindow: el('market-window'),
  hubFrame: el('hub-frame'),
  marketFrame: el('market-frame'),
  hubTitleText: el('hub-title-text'),
  hubBadgeText: el('hub-badge-text'),
  marketTitleText: el('market-title-text'),
  marketWinBadge: el('market-win-badge'),
  marketBadgeText: el('market-badge-text'),
  introGapOverlay: el('intro-gap-overlay'),
  painFracture: el('pain-fracture-line'),
  composerOverlay: el('composer-clearance-overlay'),
  shatterLayer: el('shatter-layer'),
  opticalRingPulse: el('optical-ring-pulse'),
  stepPill: el('step-pill'),
  stepBadgeTag: el('step-badge-tag'),
  stepText: el('step-text'),
  metricPrimary: el('metric-primary'),
  metricVal: el('metric-val'),
  metricTitle: el('metric-title'),
  metricSub: el('metric-sub'),
  metricSecondary: el('metric-secondary'),
  metric2Dot: el('metric2-dot'),
  metric2Title: el('metric2-title'),
  metric2Sub: el('metric2-sub'),
  heroBanner: el('hero-reveal-banner'),
  auroraScaleCard: el('aurora-scale-card'),
  scaleCounterVal: el('scale-counter-val'),
  scaleBarFill: el('scale-bar-fill'),
  themeGalleryCard: el('theme-gallery-card'),
  tfItems: [el('tf-item-0'), el('tf-item-1'), el('tf-item-2')],
  themeGateCard: el('theme-gate-card'),
  tgateChecks: [el('tgate-check-0'), el('tgate-check-1'), el('tgate-check-2')],
  lightBadgesCard: el('light-badges-card'),
  nbRows: [el('nb-row-0'), el('nb-row-1'), el('nb-row-2')],
  urlPreflightCard: el('url-preflight-card'),
  upfSteps: [el('upf-0'), el('upf-1'), el('upf-2')],
  safetyRadarCard: el('safety-radar-card'),
  safetyRows: [el('sr-0'), el('sr-1'), el('sr-2')],
  prismCameoBadge: el('prism-cameo-badge'),
  act6UpgradePanel: el('act6-upgrade-panel'),
  u6StatusPill: el('u6-status-pill'),
  u6ProgressFill: el('u6-progress-fill'),
  u6StageText: el('u6-stage-text'),
  u6ActionBtn: el('u6-action-btn'),
  u6ReadyTag: el('u6-ready-tag'),
  termSpot: el('terminal-spotlight'),
  termTypedCmd: el('term-typed-cmd'),
  termCursor: el('term-cursor'),
  termOut1: el('term-out-1'),
  termOut2: el('term-out-2'),
  termOut3: el('term-out-3'),
  outroPanel: el('outro-panel'),
  tripleCtaDock: el('triple-cta-dock'),
  ctaLike: el('cta-like'),
  ctaCoin: el('cta-coin'),
  ctaFav: el('cta-fav'),
  ctaStar: el('cta-star'),
  // Viewport-local zero-drift cursor inside #market-viewport
  marketCursor: el('market-cursor'),
  marketRipples: [el('market-ripple-1'), el('market-ripple-2'), el('market-ripple-3')],
  // Stage-level cursor for HUD / Act 6 CTA interactions
  stageCursor: el('virtual-cursor'),
  stageRipples: [el('ripple-1'), el('ripple-2'), el('ripple-3')],
  subtitleBox: el('subtitle-box'),
  subtitleText: el('subtitle-text'),
  subtitleEq: el('subtitle-eq'),
  subtitleProgress: el('subtitle-progress'),
  chromaticWipe: el('chromatic-wipe'),
  bottomSpectrum: el('bottom-spectrum'),
  outroFade: el('outro-fade'),
};

const SHARDS = [];
function buildShatterShards() {
  DOM.shatterLayer.innerHTML = '';
  SHARDS.length = 0;
  for (let i = 0; i < 16; i++) {
    const div = document.createElement('div');
    div.className = 'crystal-shard';
    const angle = (i / 16) * Math.PI * 2 + (i % 2 === 0 ? 0.12 : -0.16);
    const w = 86 + ((i * 53) % 144);
    const h = 68 + ((i * 37) % 118);
    const speed = 540 + ((i * 197) % 740);
    const spin = (i % 2 === 0 ? 1 : -1) * (88 + ((i * 43) % 165));
    const p1 = `${10 + ((i * 17) % 35)}% 0%`;
    const p2 = `100% ${18 + ((i * 29) % 45)}%`;
    const p3 = `${55 + ((i * 19) % 40)}% 100%`;
    const p4 = `0% ${45 + ((i * 23) % 45)}%`;
    div.style.width = `${w}px`;
    div.style.height = `${h}px`;
    div.style.marginLeft = `${-w / 2}px`;
    div.style.marginTop = `${-h / 2}px`;
    div.style.clipPath = `polygon(${p1}, ${p2}, ${p3}, ${p4})`;
    DOM.shatterLayer.appendChild(div);
    SHARDS.push({ el: div, angle, speed, spin });
  }
}

const STATE = {
  ready: false,
  webgl: null,
  ambientCtx: null,
  honkai: null,
  timeline: null,
  energy: null,
  shots: [],
  shotById: new Map(),
  totalDurationSec: 100.0,
  bpm: 138.0,
  hubReady: false,
  marketReady: false,
  currentTheme: 'dark',
  appliedPinKey: '',
  cachedLocalPts: {},
};

function normalizeTimeline(tlJson, scriptJson) {
  const rawLines = (tlJson && Array.isArray(tlJson.lines) && tlJson.lines.length)
    ? tlJson.lines
    : (scriptJson && Array.isArray(scriptJson.lines) && scriptJson.lines.length)
      ? scriptJson.lines
      : FALLBACK_LINES;

  const fallbackById = new Map(FALLBACK_LINES.map((f) => [f.id, f]));
  const shots = [];
  for (let i = 0; i < rawLines.length; i++) {
    const ln = rawLines[i];
    const fb = fallbackById.get(ln.id) || FALLBACK_LINES[i] || {};
    const startSec = Number(ln.startSec ?? ln.targetStartSec ?? fb.startSec ?? i * 6.4);
    const nextRaw = rawLines[i + 1];
    const nextFb = FALLBACK_LINES[i + 1];
    const nextStart = nextRaw
      ? Number(nextRaw.startSec ?? nextRaw.targetStartSec ?? nextFb?.startSec ?? startSec + 6.4)
      : Number(tlJson?.totalDurationSec ?? scriptJson?.meta?.targetDurationSec ?? startSec + 7.2);
    const durationSec = Number(
      ln.durationSec
      ?? (ln.endSec != null ? ln.endSec - startSec : null)
      ?? (fb.endSec != null && fb.startSec != null ? fb.endSec - fb.startSec : null)
      ?? Math.max(2.0, nextStart - startSec - 0.35),
    );
    const endSec = Number(ln.endSec ?? (startSec + durationSec));
    shots.push({
      index: i,
      id: ln.id || fb.id || `shot_${String(i + 1).padStart(2, '0')}`,
      act: Number(ln.act ?? fb.act ?? 1),
      stepTag: ln.stepLabel || ln.stepTag || fb.stepTag || `ACT 0${Number(ln.act ?? 1)}`,
      callout: ln.callout || fb.callout || '',
      startSec,
      endSec,
      durationSec: Math.max(0.6, endSec - startSec),
      slotEndSec: nextStart,
      text: ln.text || '',
      subtitle: ln.subtitle || fb.subtitle || ln.text || '',
    });
  }

  const last = shots[shots.length - 1];
  const totalDurationSec = Number(
    tlJson?.totalDurationSec
    ?? (last ? Math.max(last.endSec + 2.4, last.slotEndSec) : 100.0),
  );
  if (last) last.slotEndSec = totalDurationSec;

  const bpm = Number(tlJson?.bgmBpm ?? scriptJson?.meta?.bgmBpm ?? 138.0);
  return { shots, totalDurationSec, bpm };
}

function computeSceneStills(shots, totalDurationSec) {
  const byId = new Map(shots.map((s) => [s.id, s]));
  const pick = (id, idx, frac, overrideFn) => {
    const s = byId.get(id) || shots[idx] || FALLBACK_LINES[idx];
    const start = Number(s?.startSec ?? idx * 6.4);
    const end = Number(s?.endSec ?? start + 4.5);
    const rawT = overrideFn ? overrideFn(start, end, totalDurationSec) : lerp(start, end, frac);
    const tSec = Number(clamp(rawT, 0.1, Math.max(0.2, totalDurationSec - 2.45)).toFixed(3));
    return {
      id: s?.id || id,
      tSec,
      label: s?.callout || s?.subtitle || id,
    };
  };

  return [
    pick('01_hook_positioning', 0, 0.52),
    pick('02_month_sync', 1, 0.62),
    pick('03_aurora_scale', 2, 0.72),
    pick('04_theme_gap', 3, 0.64),
    pick('05_theme_filter', 4, 0.76),
    pick('06_theme_drawer', 5, 0.68),
    pick('07_theme_gate', 6, 0.66),
    pick('08_light_badges', 7, 0.66),
    pick('09_mcp_apps', 8, 0.60),
    pick('10_url_preflight', 9, 0.72),
    pick('11_conflicts_review', 10, 0.78),
    pick('12_review_clearance', 11, 0.76),
    pick('13_prism_cameo', 12, 0.56),
    pick('14_upgrade_install', 13, 0.74),
    pick('15_opensource_cta', 14, 0.64, (start, end, total) => Math.min(lerp(start, end, 0.64), total - 2.60)),
  ];
}

// Synchronous fallback stills so callers can inspect immediately
window.__sceneStills = computeSceneStills(
  FALLBACK_LINES.map((f, i) => ({
    ...f,
    index: i,
    durationSec: f.endSec - f.startSec,
    slotEndSec: FALLBACK_LINES[i + 1]?.startSec ?? 100.0,
  })),
  100.0,
);

function sampleEnergy(tSec) {
  const e = STATE.energy;
  const bpm = Number(e?.bpm || STATE.bpm || 138.0);
  if (!e || !Array.isArray(e.rms) || !e.rms.length) {
    const phase = tSec * (bpm / 60) * Math.PI * 2;
    const pulse = 0.5 + 0.5 * Math.sin(phase);
    return {
      rms: 0.34 + pulse * 0.22,
      bass: 0.30 + pulse * 0.36,
      treble: 0.24 + pulse * 0.26,
      beat: Math.pow(pulse, 4),
    };
  }
  const fps = Number(e.fps || 60);
  const idx = clamp(Math.floor(tSec * fps), 0, e.rms.length - 1);
  const rms = Number(e.rms[idx] || 0);
  const bass = Number(e.bass?.[idx] ?? rms);
  const treble = Number(e.treble?.[idx] ?? rms);

  let beat = Array.isArray(e.beat) ? Number(e.beat[idx] || 0) : 0;
  const beatList = Array.isArray(e.beatTimesSec) ? e.beatTimesSec : (Array.isArray(e.beats) ? e.beats : null);
  if (beatList && beatList.length) {
    for (let i = 0; i < beatList.length; i++) {
      const dt = tSec - beatList[i];
      if (dt >= -0.02 && dt <= 0.32) {
        const b = Math.exp(-Math.max(0, dt) * 11.2);
        if (b > beat) beat = b;
      }
    }
  }
  return { rms, bass, treble, beat: clamp(beat, 0, 1) };
}

function getHubWin() { try { return DOM.hubFrame?.contentWindow || null; } catch { return null; } }
function getHubDoc() { try { return DOM.hubFrame?.contentDocument || null; } catch { return null; } }
function getMarketWin() { try { return DOM.marketFrame?.contentWindow || null; } catch { return null; } }
function getMarketDoc() { try { return DOM.marketFrame?.contentDocument || null; } catch { return null; } }

// Wait up to n animation frames with a safe timer cap so headless Chromium never stalls a render tick
const waitFrames = (n = 2) => new Promise((resolve) => {
  let rem = Math.max(1, n);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    resolve();
  };
  const guard = setTimeout(finish, Math.max(80, rem * 40));
  const step = () => {
    if (done) return;
    rem -= 1;
    if (rem <= 0) {
      clearTimeout(guard);
      finish();
    } else {
      requestAnimationFrame(step);
    }
  };
  requestAnimationFrame(step);
});

async function waitUntil(predicate, timeoutMs = 420, pollMs = 24) {
  const t0 = performance.now();
  while (performance.now() - t0 < timeoutMs) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, pollMs));
  }
  return Boolean(predicate());
}

// Frame-accurate Honkai3 canvas sync into #honkai-ambient AND /hub wallpaper layer (supports Prism v2.6.0 coexistence)
function syncHonkaiStage(img, ambientOpacity, cam, deepFocusScrim) {
  const px = clamp(-cam.x * 0.06 - cam.ry * 2.8, -32, 32);
  const py = clamp(-cam.y * 0.06 + cam.rx * 2.4, -22, 22);

  DOM.ambientScrim.classList.toggle('is-deep-focus', Boolean(deepFocusScrim));

  if (ambientOpacity > 0.01 && img) {
    DOM.ambientCanvas.style.opacity = String(ambientOpacity.toFixed(3));
    const scrimAlpha = deepFocusScrim ? 0.96 : Math.min(1, ambientOpacity * 1.45);
    DOM.ambientScrim.style.opacity = String(scrimAlpha.toFixed(3));
    drawCoverParallax(STATE.ambientCtx, img, 1920, 1080, px * 0.65, py * 0.65, 1.08);
  } else {
    DOM.ambientCanvas.style.opacity = '0';
    DOM.ambientScrim.style.opacity = '0';
  }

  const hubWin = getHubWin();
  if (hubWin?.__showcaseHub) {
    try {
      if (typeof hubWin.__showcaseHub.setParallax === 'function') {
        hubWin.__showcaseHub.setParallax(px, py);
      }
      if (typeof hubWin.__showcaseHub.setVideoFrame === 'function' && img?.src) {
        hubWin.__showcaseHub.setVideoFrame(img.src);
      }
    } catch {}
  }

  const hubDoc = getHubDoc();
  if (!hubDoc || !img) return;
  const stage = hubDoc.getElementById('agy-prism-stage');
  if (!stage) return;

  const staticBootCvs = hubDoc.getElementById('agy-showcase-frame-canvas');
  if (staticBootCvs) {
    staticBootCvs.style.display = 'none';
    staticBootCvs.style.opacity = '0';
  }

  let wrap = stage.querySelector('.agy-prism-media-wrap');
  if (!wrap) {
    wrap = hubDoc.createElement('div');
    wrap.className = 'agy-prism-media-wrap';
    wrap.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:hidden;';
    stage.insertBefore(wrap, stage.firstChild);
  }
  wrap.style.transform = 'none';

  let cv = wrap.querySelector('canvas[data-honkai-sync="1"]');
  if (!cv) {
    cv = hubDoc.createElement('canvas');
    cv.setAttribute('data-honkai-sync', '1');
    cv.className = 'agy-prism-media-el';
    cv.width = 1640;
    cv.height = 840;
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;z-index:2;';
    wrap.appendChild(cv);
  }
  cv.style.display = 'block';
  for (const v of wrap.querySelectorAll('video')) {
    v.pause?.();
    v.style.opacity = '0';
  }
  const ctx = cv.getContext('2d');
  drawCoverParallax(ctx, img, cv.width, cv.height, px, py, 1.08);
}

// Inject v2 scrollbar stability & clean typography guard inside /market iframe (prevents layout jitter)
function ensureMarketVisualPolish(doc) {
  if (!doc || !doc.head || doc.getElementById('agy-v231-stage-polish')) return;
  // Inject v2 scrollbar stability, clean typography, and suppress ephemeral refresh toast clutter during video capture
  const style = doc.createElement('style');
  style.id = 'agy-v231-stage-polish';
  style.textContent = [
    'html, body, .main-scroll, #market-drawer-body, .app-main, main { scrollbar-width: none !important; scrollbar-gutter: stable !important; }',
    '::-webkit-scrollbar { width: 0 !important; height: 0 !important; }',
    '.toast-host, .toast-bar { display: none !important; }',
    '.drawer-body .mono, .gh-meta-grid .mono { word-break: normal !important; overflow-wrap: break-word !important; }',
    '.prism-toggle, .prism-toggle-label { white-space: nowrap !important; flex-shrink: 0 !important; }',
    '.card-dock { flex-wrap: nowrap !important; gap: 6px !important; }',
  ].join('\n');
  doc.head.appendChild(style);
}

// Idempotently apply dark or light theme to /market iframe using backend contract + inline CSS var cleanup
function applyMarketTheme(doc, win, desiredTheme) {
  const theme = desiredTheme === 'light' ? 'light' : 'dark';
  const cur = doc.documentElement.getAttribute('data-theme');
  if (cur === theme && STATE.currentTheme === theme) return;
  STATE.currentTheme = theme;

  if (typeof win?.__setMarketTheme === 'function') {
    try {
      win.__setMarketTheme(theme);
    } catch {}
  }

  if (theme === 'light') {
    // Belt-and-suspenders: clear any dark inline CSS variables so light theme is crisp high-contrast
    const st = doc.documentElement.style;
    for (let i = st.length - 1; i >= 0; i--) {
      const prop = st[i];
      if (prop && prop.startsWith('--')) {
        st.removeProperty(prop);
      }
    }
  }

  doc.documentElement.setAttribute('data-theme', theme);
  doc.documentElement.style.colorScheme = theme;
  try {
    win?.postMessage({ type: 'theme-change', theme, payload: { theme, themeType: theme } }, '*');
  } catch {}
}

// Idempotently pin featured cards to top of Recommended sort via showcase-server.mjs POST /api/showcase/pin
async function syncMarketPinOrder(doc, pinIds) {
  const list = Array.isArray(pinIds) ? pinIds.filter(Boolean) : [];
  const key = list.join(',');
  if (key === STATE.appliedPinKey) return;
  STATE.appliedPinKey = key;
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 3000);
    await fetch('/api/showcase/pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: list }),
      signal: ac.signal,
    }).finally(() => clearTimeout(timer));
    const refreshBtn = doc.querySelector('[data-action="refresh"]:not([disabled])');
    if (refreshBtn) {
      refreshBtn.click();
      await waitFrames(3);
    }
  } catch {}
}

async function closeAllMarketOverlays(doc, win, keepSelector = '') {
  for (let attempt = 0; attempt < 4; attempt++) {
    const hasOverlay = doc.querySelector('.modal-backdrop, .drawer-backdrop, .drawer-panel, .gh-url-modal');
    if (!hasOverlay) return;
    if (keepSelector && doc.querySelector(keepSelector)) return;
    const closeBtn = doc.querySelector('[data-action="close-modal"]:not([disabled])');
    if (closeBtn) {
      closeBtn.click();
    } else if (win) {
      win.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }
    await waitFrames(2);
  }
}

function findDetailTrigger(doc, preferredIds = [], titleHints = []) {
  for (const pid of preferredIds) {
    if (!pid) continue;
    const hit = doc.querySelector(`[data-action="detail"][data-id="${CSS.escape(pid)}"]`);
    if (hit) return hit;
  }
  if (titleHints.length) {
    const cards = doc.querySelectorAll('.plugin-card');
    for (const hint of titleHints) {
      const lower = hint.toLowerCase();
      for (const card of cards) {
        if ((card.textContent || '').toLowerCase().includes(lower)) {
          const btn = card.querySelector('[data-action="detail"]');
          if (btn) return btn;
        }
      }
    }
  }
  return doc.querySelector('.plugin-card [data-action="detail"]');
}

// Viewport-local target resolution in exact 1:1 #market-viewport coordinates (Zero Cursor Drift!)
function resolveMarketLocalPoint(cacheKey, selectors, fallbackX, fallbackY, mkScale = 1.0) {
  try {
    const doc = getMarketDoc();
    if (!doc) return STATE.cachedLocalPts[cacheKey] || { x: fallbackX, y: fallbackY };
    const list = Array.isArray(selectors) ? selectors : [selectors];
    let target = null;
    for (const sel of list) {
      if (!sel) continue;
      target = doc.querySelector(sel);
      if (target) break;
    }
    if (!target) {
      return STATE.cachedLocalPts[cacheKey] || { x: fallbackX, y: fallbackY };
    }
    const r = target.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) {
      return STATE.cachedLocalPts[cacheKey] || { x: fallbackX, y: fallbackY };
    }
    const logicalW = Number(DOM.marketFrame.getAttribute('width')) || 1140;
    const logicalH = Number(DOM.marketFrame.getAttribute('height')) || 840;
    if (r.bottom < 0 || r.top > logicalH || r.right < 0 || r.left > logicalW) {
      return STATE.cachedLocalPts[cacheKey] || { x: fallbackX, y: fallbackY };
    }
    const pt = {
      x: clamp((r.left + r.width * 0.5) * mkScale, 14, logicalW * mkScale - 14),
      y: clamp((r.top + r.height * 0.5) * mkScale, 14, logicalH * mkScale - 14),
    };
    STATE.cachedLocalPts[cacheKey] = pt;
    return pt;
  } catch {
    return STATE.cachedLocalPts[cacheKey] || { x: fallbackX, y: fallbackY };
  }
}

// Render cursor with exact (-5px, -3.5px) tip offset + 3 concentric click ripples
function renderCursorLayer(cursorEl, rippleEls, spec) {
  if (!cursorEl) return;
  if (!spec || !spec.visible) {
    cursorEl.style.opacity = '0';
    for (const r of rippleEls) if (r) r.style.opacity = '0';
    return;
  }
  const dt = spec.clickDt ?? -1;
  const pressScale = (dt >= 0 && dt < 0.14) ? lerp(1.0, 0.84, Math.sin((dt / 0.14) * Math.PI)) : 1.0;
  cursorEl.style.opacity = '1';
  // (-5, -3.5) aligns the SVG arrow tip dead-center on (x, y)
  cursorEl.style.transform = `translate3d(${(spec.x - 5).toFixed(1)}px, ${(spec.y - 3.5).toFixed(1)}px, 0) scale(${pressScale.toFixed(3)})`;

  const ringDefs = [
    { delay: 0.00, dur: 0.54, maxScale: 1.85 },
    { delay: 0.08, dur: 0.60, maxScale: 2.40 },
    { delay: 0.16, dur: 0.66, maxScale: 2.95 },
  ];
  for (let i = 0; i < rippleEls.length; i++) {
    const rEl = rippleEls[i];
    if (!rEl) continue;
    const def = ringDefs[i];
    const p = (dt - def.delay) / def.dur;
    if (p > 0 && p < 1) {
      const e = easeOutCubic(p);
      rEl.style.opacity = String(((1 - e) * 0.90).toFixed(3));
      rEl.style.transform = `translate3d(${spec.x.toFixed(1)}px, ${spec.y.toFixed(1)}px, 0) scale(${(0.28 + e * def.maxScale).toFixed(3)})`;
    } else {
      rEl.style.opacity = '0';
    }
  }
}

// Idempotent, DOM-inspected reconciliation of the real v2.3.1 /market iframe UI across all 6 Acts
async function reconcileMarketUI(desired) {
  const doc = getMarketDoc();
  const win = getMarketWin();
  if (!doc || !doc.querySelector('.app-header')) return;
  ensureMarketVisualPolish(doc);

  // 1. Dark / Light mode & pinned card ordering (idempotent)
  applyMarketTheme(doc, win, desired.theme || 'dark');
  if (Array.isArray(desired.pinIds)) {
    await syncMarketPinOrder(doc, desired.pinIds);
  }

  // 2. Overlay hygiene (runs BEFORE refresh or tab switch so overlays close cleanly)
  if (!desired.detail && !desired.ghModal) {
    await closeAllMarketOverlays(doc, win);
  } else if (desired.detail && !desired.ghModal) {
    if (doc.querySelector('.gh-url-modal')) {
      await closeAllMarketOverlays(doc, win);
    }
  } else if (desired.ghModal) {
    if (doc.querySelector('.drawer-panel') && !doc.querySelector('.gh-url-modal')) {
      await closeAllMarketOverlays(doc, win);
    }
  }

  // 3. Navigation tab ('discover' | 'installed' | 'conflicts' | 'sources')
  const curTab = doc.querySelector('.segmented-nav .nav-pill.active')?.getAttribute('data-tab') || 'discover';
  if (desired.tab && curTab !== desired.tab) {
    const tabBtn = doc.querySelector(`.segmented-nav [data-action="tab"][data-tab="${desired.tab}"]`);
    if (tabBtn) {
      tabBtn.click();
      await waitUntil(() => doc.querySelector('.segmented-nav .nav-pill.active')?.getAttribute('data-tab') === desired.tab, 320);
      await waitFrames(2);
    }
  }

  // 4. Discover tab: Track-2, Category, Theme Subfilter
  if (desired.tab === 'discover') {
    const track2El = doc.getElementById('track2-checkbox');
    if (track2El && typeof desired.track2 === 'boolean' && Boolean(track2El.checked) !== desired.track2) {
      track2El.checked = desired.track2;
      track2El.dispatchEvent(new Event('change', { bubbles: true }));
      await waitUntil(() => {
        const cb = doc.getElementById('track2-checkbox');
        return cb && Boolean(cb.checked) === desired.track2;
      }, 450);
      await waitFrames(2);
    }

    if (desired.category) {
      const activeCat = doc.querySelector('.cat-chip.active')?.getAttribute('data-category') || 'all';
      if (activeCat !== desired.category) {
        const chip = doc.querySelector(`[data-action="category"][data-category="${desired.category}"]`)
          || doc.querySelector('[data-action="category"][data-category="all"]');
        if (chip) {
          chip.click();
          await waitFrames(2);
        }
      }
    }

    if (desired.category === 'ui-themes' && desired.themeSubfilter) {
      const activeSub = doc.querySelector('.theme-filter-pill.active')?.getAttribute('data-subfilter') || 'all';
      if (activeSub !== desired.themeSubfilter) {
        const subBtn = doc.querySelector(`[data-action="theme-subfilter"][data-subfilter="${desired.themeSubfilter}"]`);
        if (subBtn) {
          subBtn.click();
          await waitFrames(2);
        }
      }
    }
  }

  // 5. Detail drawer (supports switching cleanly between different plugin drawers!)
  if (desired.detail) {
    const wantKey = desired.detail.key || (desired.detail.ids || []).join(',');
    let drawer = doc.querySelector('.drawer-panel');
    const curDrawerKey = drawer?.getAttribute('data-stage-drawer-key') || '';
    if (drawer && curDrawerKey && curDrawerKey !== wantKey) {
      await closeAllMarketOverlays(doc, win);
      drawer = null;
    }
    if (!drawer) {
      const trigger = findDetailTrigger(doc, desired.detail.ids || [], desired.detail.titleHints || []);
      if (trigger) {
        trigger.click();
        await waitUntil(() => Boolean(doc.querySelector('.drawer-panel')), 460);
        await waitFrames(2);
        drawer = doc.querySelector('.drawer-panel');
        if (drawer) drawer.setAttribute('data-stage-drawer-key', wantKey);
      }
    }
    if (drawer && typeof desired.detail.scrollTop === 'number') {
      const body = doc.getElementById('market-drawer-body');
      if (body) body.scrollTop = desired.detail.scrollTop;
    }
  }

  // 6. GitHub URL Preflight Modal (Act 4 S10)
  if (desired.ghModal) {
    const gm = desired.ghModal;
    let modal = doc.querySelector('.gh-url-modal');
    if (!modal && gm.phase !== 'installed') {
      const openBtn = doc.querySelector('[data-action="open-github-url-modal"]');
      if (openBtn) {
        openBtn.click();
        await waitUntil(() => Boolean(doc.querySelector('.gh-url-modal')), 320);
        await waitFrames(2);
      }
    }
    modal = doc.querySelector('.gh-url-modal');
    if (modal) {
      const isPreview = Boolean(modal.querySelector('.gh-preview-card'));
      const inputEl = doc.getElementById('github-url-input');
      if (gm.phase === 'input') {
        if (isPreview) {
          modal.querySelector('[data-action="reset-github-url-modal"]')?.click();
          await waitUntil(() => Boolean(doc.getElementById('github-url-input')), 320);
        }
        const inp = doc.getElementById('github-url-input');
        if (inp && inp.value !== gm.typedUrl) {
          inp.value = gm.typedUrl;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          await waitFrames(1);
        }
      } else if (gm.phase === 'preview') {
        if (!isPreview) {
          if (inputEl && inputEl.value !== gm.url) {
            inputEl.value = gm.url;
            inputEl.dispatchEvent(new Event('input', { bubbles: true }));
            await waitFrames(1);
          }
          const inspectBtn = doc.getElementById('gh-inspect-submit-btn') || modal.querySelector('[data-action="inspect-github-url"]');
          if (inspectBtn && !inspectBtn.disabled) {
            inspectBtn.click();
            await waitUntil(() => Boolean(doc.querySelector('.gh-url-modal .gh-preview-card')), 700);
            await waitFrames(2);
          }
        }
      }
    }
  }

  // 7. Deterministic main scroller position (supports Act 5 exact bottom 124px clearance!)
  const scroller = doc.querySelector('.main-scroll') || doc.scrollingElement;
  if (scroller) {
    if (desired.scrollBottomFraction != null) {
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      scroller.scrollTop = desired.scrollBottomFraction >= 0.99
        ? maxScroll
        : Math.round(maxScroll * clamp(desired.scrollBottomFraction, 0, 1));
    } else if (typeof desired.scrollTop === 'number') {
      scroller.scrollTop = desired.scrollTop;
    } else if (!desired.detail && !desired.ghModal) {
      scroller.scrollTop = 0;
    }
  }
}

function getShot(id, fallbackIdx) {
  const s = STATE.shotById.get(id) || STATE.shots[fallbackIdx];
  if (s) return { start: s.startSec, end: s.endSec, slotEnd: s.slotEndSec, duration: s.durationSec, shot: s };
  const fb = FALLBACK_LINES[fallbackIdx] || FALLBACK_LINES[0];
  return { start: fb.startSec, end: fb.endSec, slotEnd: fb.endSec + 0.35, duration: fb.endSec - fb.startSec, shot: fb };
}

function setTransform(node, x, y, scale, rx = 0, ry = 0, rz = 0) {
  node.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0px) scale(${scale.toFixed(4)}) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg)`;
}

function setTelemetry(primary, secondary) {
  if (primary && primary.opacity > 0.01) {
    DOM.metricPrimary.style.opacity = String(primary.opacity.toFixed(3));
    DOM.metricPrimary.style.transform = `translate3d(${lerp(32, 0, easeOutCubic(primary.opacity)).toFixed(1)}px, 0, 0)`;
    DOM.metricVal.textContent = primary.val;
    DOM.metricTitle.textContent = primary.title;
    DOM.metricSub.textContent = primary.sub;
  } else {
    DOM.metricPrimary.style.opacity = '0';
  }

  if (secondary && secondary.opacity > 0.01) {
    DOM.metricSecondary.style.opacity = String(secondary.opacity.toFixed(3));
    DOM.metricSecondary.style.transform = `translate3d(${lerp(32, 0, easeOutCubic(secondary.opacity)).toFixed(1)}px, 0, 0)`;
    DOM.metric2Dot.textContent = secondary.dot || '✓';
    DOM.metric2Title.textContent = secondary.title;
    DOM.metric2Sub.textContent = secondary.sub;
  } else {
    DOM.metricSecondary.style.opacity = '0';
  }
}

// Master 100% idempotent frame renderer exposed as window.__setTime(tSec)
async function renderFrameAt(tSec) {
  const t = clamp(Number(tSec || 0), 0, STATE.totalDurationSec);
  const en = sampleEnergy(t);

  const s01 = getShot('01_hook_positioning', 0);
  const s02 = getShot('02_month_sync', 1);
  const s03 = getShot('03_aurora_scale', 2);
  const s04 = getShot('04_theme_gap', 3);
  const s05 = getShot('05_theme_filter', 4);
  const s06 = getShot('06_theme_drawer', 5);
  const s07 = getShot('07_theme_gate', 6);
  const s08 = getShot('08_light_badges', 7);
  const s09 = getShot('09_mcp_apps', 8);
  const s10 = getShot('10_url_preflight', 9);
  const s11 = getShot('11_conflicts_review', 10);
  const s12 = getShot('12_review_clearance', 11);
  const s13 = getShot('13_prism_cameo', 12);
  const s14 = getShot('14_upgrade_install', 13);
  const s15 = getShot('15_opensource_cta', 14);

  const revealT = Math.max(s02.start + 0.25, s01.end + 0.45);

  let activeLine = null;
  for (const sh of STATE.shots) {
    if (t >= sh.startSec - 0.08 && t <= sh.endSec + 0.24) {
      activeLine = sh;
      break;
    }
  }
  let currentSlot = STATE.shots[0] || null;
  for (const sh of STATE.shots) {
    if (t >= sh.startSec - 0.14) currentSlot = sh;
  }

  // Defaults (strictly continuous, ZERO beat-transient camScale bumps!)
  let cam = { x: 0, y: 0, scale: 1.0, rx: 0, ry: 0, rz: 0 };
  let hubGeom = { left: 140, top: 66, width: 1640, height: 876, opacity: 1, rx: 0, ry: 0, scale: 1 };
  let marketGeom = { left: 740, top: 66, width: 1120, height: 876, logicalW: 1120, logicalH: 840, opacity: 0, tx: 180, rx: 0, ry: 0, scale: 1 };
  let mood = 1.0;
  let burst = 0;
  let sweep = 0;
  let ambientOpacity = 0.24;
  let deepFocusScrim = false;
  let accent = [0.388, 0.400, 0.945]; // Obsidian Aurora Indigo
  let marketCursorSpec = null;
  let stageCursorSpec = null;

  const desiredMarket = {
    theme: 'dark',
    tab: 'discover',
    track2: true,
    category: 'all',
    themeSubfilter: null,
    pinIds: null,
    detail: null,
    ghModal: null,
    scrollTop: 0,
    scrollBottomFraction: null,
  };

  // Deterministically reset all contextual overlays
  DOM.hubFrame.style.filter = 'none';
  DOM.introGapOverlay.style.opacity = '0';
  DOM.painFracture.style.opacity = '0';
  DOM.composerOverlay.style.opacity = '0';
  DOM.shatterLayer.style.opacity = '0';
  DOM.opticalRingPulse.style.opacity = '0';
  DOM.heroBanner.style.opacity = '0';
  DOM.auroraScaleCard.style.opacity = '0';
  DOM.themeGalleryCard.style.opacity = '0';
  DOM.themeGateCard.style.opacity = '0';
  DOM.lightBadgesCard.style.opacity = '0';
  DOM.urlPreflightCard.style.opacity = '0';
  DOM.safetyRadarCard.style.opacity = '0';
  DOM.prismCameoBadge.style.opacity = '0';
  DOM.act6UpgradePanel.style.opacity = '0';
  DOM.termSpot.style.opacity = '0';
  DOM.outroPanel.style.opacity = '0';
  DOM.tripleCtaDock.style.opacity = '0';
  DOM.chromaticWipe.style.opacity = '0';
  DOM.marketWindow.classList.remove('is-light-mode');
  setTelemetry(null, null);

  // =========================================================================
  // ACT 1 (01_hook_positioning + 02_month_sync): Open Positioning -> Timeline -> Crystal Reveal
  // =========================================================================
  if (t < revealT) {
    const p = clamp(t / Math.max(0.5, revealT), 0, 1);
    mood = lerp(0.28, 0.55, p);
    ambientOpacity = 0.14;
    accent = [0.388, 0.400, 0.945];
    cam = {
      x: 0,
      y: lerp(8, 2, easeInOutCubic(p)),
      scale: lerp(0.96, 1.03, easeInOutCubic(p)),
      rx: lerp(1.6, 1.0, p),
      ry: lerp(-2.0, 0.4, p),
      rz: 0,
    };
    DOM.hubFrame.style.filter = 'saturate(0.45) brightness(0.74)';
    DOM.introGapOverlay.style.opacity = '1';
    DOM.hubTitleText.textContent = 'Antigravity v2.34 → v2.43.1 · 生态更新同步';
    DOM.hubBadgeText.textContent = 'AGY Market v2.3.1 · Sidebar Ready';

    const charge = smoothstep(revealT - 0.52, revealT, t);
    if (charge > 0.01) {
      DOM.painFracture.style.opacity = String(charge.toFixed(3));
      DOM.painFracture.style.transform = `scaleY(${(0.28 + charge * 0.92).toFixed(3)})`;
      burst = charge * 0.40;
    }
  } else if (t < s03.start) {
    // Crystal reveal into AGY Market v2.3.1 hero banner & Antigravity host
    const dtR = t - revealT;
    const p = clamp(dtR / Math.max(0.5, s03.start - revealT), 0, 1);
    mood = 1.0;
    ambientOpacity = lerp(0.46, 0.24, easeOutCubic(p));
    burst = Math.exp(-dtR * 3.4);
    sweep = clamp(dtR / 0.72, 0, 1);
    accent = [0.220, 0.741, 0.973];
    DOM.hubTitleText.textContent = 'Antigravity v2.43.1 · AGY Market Sidebar';
    DOM.hubBadgeText.textContent = 'AGY Market v2.3.1 · Sidebar Ready';

    if (dtR < 0.72) {
      const wp = dtR / 0.72;
      DOM.chromaticWipe.style.opacity = String((Math.sin(wp * Math.PI) * 0.80).toFixed(3));
      DOM.chromaticWipe.style.transform = `translate3d(${lerp(-1450, 1450, wp).toFixed(1)}px, 0, 0)`;
    }

    if (dtR < 1.12) {
      const sp = easeOutCubic(dtR / 1.12);
      DOM.shatterLayer.style.opacity = String(((1 - sp) * 0.94).toFixed(3));
      for (const sh of SHARDS) {
        const dx = Math.cos(sh.angle) * sh.speed * sp;
        const dy = Math.sin(sh.angle) * sh.speed * sp;
        sh.el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) rotate(${(sh.spin * sp).toFixed(1)}deg) scale(${(1.06 - sp * 0.46).toFixed(3)})`;
      }
      DOM.opticalRingPulse.style.opacity = String(((1 - sp) * 0.82).toFixed(3));
      DOM.opticalRingPulse.style.transform = `scale(${(0.35 + sp * 3.6).toFixed(3)})`;
    }

    const e = easeInOutCubic(p);
    cam = {
      x: lerp(0, -18, e),
      y: lerp(2, 14, e),
      scale: lerp(1.03, 0.98, e),
      rx: lerp(1.0, 2.8, e),
      ry: lerp(0.4, -2.4, e),
      rz: 0,
    };

    const bIn = smoothstep(0.16, 0.65, dtR);
    const bOut = 1 - smoothstep(s03.start - 0.55, s03.start - 0.04, t);
    DOM.heroBanner.style.opacity = String((bIn * bOut).toFixed(3));
    DOM.heroBanner.style.transform = `translate(-50%, ${lerp(-24, 0, easeOutBack(bIn)).toFixed(1)}px)`;

    setTelemetry(
      { opacity: bIn * bOut, val: 'v2.3.1', title: 'v2.34–v2.43.1 全量对齐', sub: '5 项官方新规实时适配' },
      null,
    );

  // =========================================================================
  // ACT 2 (03_aurora_scale): Obsidian Aurora Glass UI + Animated 852 -> 1,366 Counter
  // =========================================================================
  } else if (t < s04.start) {
    const p = clamp((t - s03.start) / Math.max(0.5, s04.start - s03.start), 0, 1);
    const enter = easeInOutCubic(smoothstep(0.0, 0.22, p));
    ambientOpacity = 0.22;
    accent = [0.388, 0.400, 0.945];
    DOM.marketBadgeText.textContent = 'v2.3.1 · Obsidian Aurora · 1,366 款开源扩展';

    desiredMarket.theme = 'dark';
    desiredMarket.tab = 'discover';
    desiredMarket.track2 = true;
    desiredMarket.category = 'all';
    desiredMarket.pinIds = FEATURED_IDS.act2AuroraPins;
    desiredMarket.scrollTop = 0;

    hubGeom = {
      left: lerp(140, 36, enter),
      top: 66,
      width: lerp(1640, 660, enter),
      height: 876,
      opacity: lerp(1.0, 0.28, enter),
      rx: 0,
      ry: lerp(0, 4.0, enter),
      scale: lerp(1.0, 0.95, enter),
    };
    marketGeom = {
      left: 664,
      top: 98,
      width: 1180,
      height: 844,
      logicalW: 1180,
      logicalH: 808,
      opacity: smoothstep(0.0, 0.18, p),
      tx: lerp(110, 0, enter),
      rx: 0,
      ry: lerp(-4.5, -1.6, enter),
      scale: 1,
    };

    cam = {
      x: lerp(-18, -14, easeInOutCubic(p)),
      y: lerp(14, 6, easeInOutCubic(p)),
      scale: lerp(0.98, 1.01, easeInOutCubic(p)),
      rx: lerp(2.8, 1.6, easeInOutCubic(p)),
      ry: lerp(-2.4, -1.2, easeInOutCubic(p)),
      rz: 0,
    };

    // Animated counter 852 -> 1,366 + smooth progress fill
    const countP = easeOutCubic(clamp((p - 0.18) / 0.48, 0, 1));
    const countVal = Math.round(lerp(852, 1366, countP));
    DOM.scaleCounterVal.textContent = countVal.toLocaleString('en-US');
    DOM.scaleBarFill.style.width = `${lerp(62, 100, countP).toFixed(1)}%`;

    const cardOp = smoothstep(0.08, 0.24, p) * (1 - smoothstep(0.92, 1.0, p));
    DOM.auroraScaleCard.style.opacity = String(cardOp.toFixed(3));
    DOM.auroraScaleCard.style.transform = `translate3d(${lerp(-28, 0, easeOutCubic(clamp(p / 0.24, 0, 1))).toFixed(1)}px, 0, 0)`;

    setTelemetry(
      { opacity: cardOp, val: countVal.toLocaleString('en-US'), title: '双轨实时开源目录', sub: 'TRACK-1 60 · TRACK-2 1,306' },
      { opacity: cardOp, dot: '✓', title: '本地运行 · 零后端追踪', sub: 'OBSIDIAN AURORA 极光界面' },
    );

  // =========================================================================
  // ACT 3 (04_theme_gap .. 07_theme_gate): PRIMARY HIGHLIGHT — Native /theme Gallery
  // Deepened scrim + 1.38x-1.48x focused framing for mobile Bilibili readability!
  // =========================================================================
  } else if (t < s05.start) {
    // 04_theme_gap: Click [data-category="ui-themes"] -> open Theme Gallery
    const p = clamp((t - s04.start) / Math.max(0.5, s05.start - s04.start), 0, 1);
    const catClickT = s04.start + (s05.start - s04.start) * 0.44;
    const inThemes = t >= catClickT;

    deepFocusScrim = true;
    ambientOpacity = 0.24;
    accent = [0.925, 0.282, 0.600]; // Theme Pink #ec4899
    DOM.marketBadgeText.textContent = 'v2.3.1 · 原生 /theme 社区画廊 (127 款)';

    desiredMarket.tab = 'discover';
    desiredMarket.track2 = true;
    desiredMarket.category = inThemes ? 'ui-themes' : 'all';
    desiredMarket.themeSubfilter = inThemes ? 'all' : null;
    desiredMarket.pinIds = FEATURED_IDS.act3ThemePins;

    const zoomEnter = easeInOutCubic(smoothstep(0.0, 0.42, p));
    hubGeom = { left: 36, top: 66, width: 620, height: 876, opacity: lerp(0.28, 0, zoomEnter), rx: 0, ry: 4, scale: 0.95 };
    // Responsive sidebar width (740px) zoomed 1.38x -> crisp 1021px on screen with zero mobile text blur!
    marketGeom = {
      left: lerp(664, 830, zoomEnter),
      top: 66,
      width: lerp(1180, 740, zoomEnter),
      height: 876,
      logicalW: Math.round(lerp(1180, 740, zoomEnter)),
      logicalH: 840,
      opacity: 1,
      tx: 0,
      rx: 0,
      ry: lerp(-1.6, -0.6, zoomEnter),
      scale: 1,
    };

    cam = {
      x: lerp(-14, -46, zoomEnter),
      y: lerp(6, 152, zoomEnter),
      scale: lerp(1.01, 1.36, zoomEnter),
      rx: lerp(1.6, 0.6, zoomEnter),
      ry: lerp(-1.2, -0.4, zoomEnter),
      rz: 0,
    };

    const gOp = smoothstep(0.10, 0.28, p);
    DOM.themeGalleryCard.style.opacity = String(gOp.toFixed(3));
    DOM.themeGalleryCard.style.transform = `translate3d(${lerp(-24, 0, easeOutCubic(gOp)).toFixed(1)}px, 0, 0)`;
    DOM.tfItems[0].classList.add('is-active');
    DOM.tfItems[1].classList.remove('is-active');
    DOM.tfItems[2].classList.remove('is-active');

    marketCursorSpec = {
      cacheKey: 'act3_cat_themes',
      selectors: ['[data-action="category"][data-category="ui-themes"]'],
      fallbackX: 520,
      fallbackY: 196,
      startX: 340,
      startY: 360,
      ctrlX: 430,
      ctrlY: 240,
      moveP: easeOutCubic(clamp(p / 0.42, 0, 1)),
      clickDt: t - catClickT,
    };

    setTelemetry(
      { opacity: gOp, val: '127', title: '127 款真实原生主题', sub: '125 款含原生壁纸 · 零 CDP' },
      null,
    );
  } else if (t < s06.start) {
    // 05_theme_filter: Click pink [data-subfilter="native-theme"] -> [data-subfilter="wallpapers"]
    const p = clamp((t - s05.start) / Math.max(0.5, s06.start - s05.start), 0, 1);
    const nativeClickT = s05.start + (s06.start - s05.start) * 0.24;
    const wallClickT = s05.start + (s06.start - s05.start) * 0.62;

    deepFocusScrim = true;
    ambientOpacity = 0.24;
    accent = [0.925, 0.282, 0.600];
    DOM.marketBadgeText.textContent = t >= wallClickT ? 'v2.3.1 · 粉色筛选：含原生壁纸 (125 款)' : 'v2.3.1 · 粉色筛选：原生主题 (127 款)';

    desiredMarket.tab = 'discover';
    desiredMarket.track2 = true;
    desiredMarket.category = 'ui-themes';
    desiredMarket.themeSubfilter = t >= wallClickT ? 'wallpapers' : (t >= nativeClickT ? 'native-theme' : 'all');
    desiredMarket.pinIds = FEATURED_IDS.act3ThemePins;

    hubGeom = { left: 36, top: 66, width: 620, height: 876, opacity: 0, rx: 0, ry: 4, scale: 0.95 };
    marketGeom = { left: 830, top: 66, width: 740, height: 876, logicalW: 740, logicalH: 840, opacity: 1, tx: 0, rx: 0, ry: -0.6, scale: 1 };

    cam = {
      x: lerp(-46, -54, easeInOutCubic(p)),
      y: lerp(152, 138, easeInOutCubic(p)),
      scale: lerp(1.36, 1.40, easeInOutCubic(p)),
      rx: 0.6,
      ry: -0.4,
      rz: 0,
    };

    DOM.themeGalleryCard.style.opacity = '1';
    DOM.themeGalleryCard.style.transform = 'translate3d(0, 0, 0)';
    DOM.tfItems[0].classList.add('is-active');
    DOM.tfItems[1].classList.toggle('is-active', p >= 0.42);
    DOM.tfItems[2].classList.remove('is-active');

    if (p < 0.48) {
      marketCursorSpec = {
        cacheKey: 'act3_sub_native',
        selectors: ['[data-action="theme-subfilter"][data-subfilter="native-theme"]'],
        fallbackX: 252,
        fallbackY: 262,
        startX: 520,
        startY: 196,
        ctrlX: 380,
        ctrlY: 220,
        moveP: easeOutCubic(clamp(p / 0.24, 0, 1)),
        clickDt: t - nativeClickT,
      };
    } else {
      marketCursorSpec = {
        cacheKey: 'act3_sub_wallpapers',
        selectors: ['[data-action="theme-subfilter"][data-subfilter="wallpapers"]'],
        fallbackX: 412,
        fallbackY: 262,
        startX: 252,
        startY: 262,
        ctrlX: 332,
        ctrlY: 244,
        moveP: easeOutCubic(clamp((p - 0.48) / 0.14, 0, 1)),
        clickDt: t - wallClickT,
      };
    }

    setTelemetry(
      { opacity: 1, val: t >= wallClickT ? '125' : '127', title: t >= wallClickT ? '125 款含原生壁纸' : '127 款原生主题', sub: 'GEMINI-CHAN · VAN GOGH · CHUANBAN' },
      null,
    );
  } else if (t < s07.start) {
    // 06_theme_drawer: Open Cosmic Horizons detail drawer & smoothly zoom 1.50x onto 2x2 swatches + Apply guide!
    const p = clamp((t - s06.start) / Math.max(0.5, s07.start - s06.start), 0, 1);
    const openClickT = s06.start + (s07.start - s06.start) * 0.22;
    const drawerOpen = t >= openClickT;

    deepFocusScrim = true;
    ambientOpacity = 0.24;
    accent = [0.925, 0.282, 0.600];
    DOM.marketBadgeText.textContent = 'v2.3.1 · 2×2 迷你色卡预览 & Apply 指引';

    desiredMarket.tab = 'discover';
    desiredMarket.track2 = true;
    desiredMarket.category = 'ui-themes';
    desiredMarket.themeSubfilter = 'wallpapers';
    desiredMarket.pinIds = FEATURED_IDS.act3ThemePins;
    desiredMarket.detail = drawerOpen
      ? {
          key: 'theme-drawer',
          ids: FEATURED_IDS.themeDrawerPrimary,
          titleHints: FEATURED_IDS.themeDrawerTitleHints,
          scrollTop: 0,
        }
      : null;

    hubGeom = { left: 36, top: 66, width: 620, height: 876, opacity: 0, rx: 0, ry: 4, scale: 0.95 };
    marketGeom = { left: 830, top: 66, width: 740, height: 876, logicalW: 740, logicalH: 840, opacity: 1, tx: 0, rx: 0, ry: -0.4, scale: 1 };

    const zPush = easeInOutCubic(smoothstep(0.20, 0.68, p));
    cam = {
      x: lerp(-54, -76, zPush),
      y: lerp(138, 178, zPush),
      scale: lerp(1.40, 1.50, zPush),
      rx: lerp(0.6, 0.3, zPush),
      ry: -0.3,
      rz: 0,
    };

    DOM.themeGalleryCard.style.opacity = String((1 - smoothstep(0.88, 1.0, p)).toFixed(3));
    DOM.themeGalleryCard.style.transform = 'translate3d(0, 0, 0)';
    DOM.tfItems[0].classList.add('is-active');
    DOM.tfItems[1].classList.add('is-active');
    DOM.tfItems[2].classList.toggle('is-active', p >= 0.45);

    if (p < 0.46) {
      marketCursorSpec = {
        cacheKey: 'act3_open_theme_detail',
        selectors: [
          ...FEATURED_IDS.themeDrawerPrimary.map((id) => `[data-action="detail"][data-id="${CSS.escape(id)}"]`),
          '.plugin-card [data-action="detail"]',
        ],
        fallbackX: 380,
        fallbackY: 420,
        startX: 412,
        startY: 262,
        ctrlX: 396,
        ctrlY: 340,
        moveP: easeOutCubic(clamp(p / 0.22, 0, 1)),
        clickDt: t - openClickT,
      };
    }

    setTelemetry(
      { opacity: 1, val: '2×2', title: '四格迷你色卡预览', sub: 'ZERO-CDP APPLY · 卸载自动还原' },
      null,
    );
  } else if (t < s08.start) {
    // 07_theme_gate: Static security gate shield (.gif / traversal / SVG XSS blocked)
    const p = clamp((t - s07.start) / Math.max(0.5, s08.start - s07.start), 0, 1);

    deepFocusScrim = true;
    ambientOpacity = 0.24;
    accent = [0.063, 0.725, 0.506];
    DOM.marketBadgeText.textContent = 'v2.3.1 · 主题静态安全门禁通过 ✓';

    desiredMarket.tab = 'discover';
    desiredMarket.track2 = true;
    desiredMarket.category = 'ui-themes';
    desiredMarket.themeSubfilter = 'wallpapers';
    desiredMarket.detail = {
      key: 'theme-drawer',
      ids: FEATURED_IDS.themeDrawerPrimary,
      titleHints: FEATURED_IDS.themeDrawerTitleHints,
      scrollTop: 0,
    };

    hubGeom = { left: 36, top: 66, width: 620, height: 876, opacity: 0, rx: 0, ry: 4, scale: 0.95 };
    marketGeom = { left: 830, top: 66, width: 740, height: 876, logicalW: 740, logicalH: 840, opacity: 1, tx: 0, rx: 0, ry: -0.4, scale: 1 };

    cam = {
      x: lerp(-76, -54, easeInOutCubic(p)),
      y: lerp(178, 148, easeInOutCubic(p)),
      scale: lerp(1.50, 1.38, easeInOutCubic(p)),
      rx: 0.4,
      ry: -0.4,
      rz: 0,
    };

    const gateOp = smoothstep(0.06, 0.22, p) * (1 - smoothstep(0.90, 1.0, p));
    DOM.themeGateCard.style.opacity = String(gateOp.toFixed(3));
    DOM.themeGateCard.style.transform = `translate3d(${lerp(-24, 0, easeOutCubic(clamp((p - 0.06) / 0.20, 0, 1))).toFixed(1)}px, 0, 0)`;
    DOM.tgateChecks.forEach((item, idx) => {
      item.classList.toggle('is-passed', p >= 0.14 + idx * 0.18);
    });

    setTelemetry(
      { opacity: gateOp, val: '3/3', title: '静态安全门禁校验', sub: 'NO .GIF · NO TRAVERSAL · NO SVG XSS' },
      null,
    );

  // =========================================================================
  // ACT 4 (08_light_badges .. 10_url_preflight): Crisp Light Mode + 10 Badges + URL Preflight
  // Deepened scrim around bright light window + 1.38x focused zoom for razor-sharp mobile readability!
  // =========================================================================
  } else if (t < s09.start) {
    // 08_light_badges: Switch #market-frame to Light Mode + showcase 3 new badges (incl. honest 0-count disclosure)
    const p = clamp((t - s08.start) / Math.max(0.5, s09.start - s08.start), 0, 1);
    if (p < 0.14) sweep = p / 0.14;

    deepFocusScrim = true;
    ambientOpacity = 0.22;
    accent = [0.220, 0.741, 0.973];
    DOM.marketWindow.classList.add('is-light-mode');
    DOM.marketBadgeText.textContent = 'v2.3.1 · 浅色模式 · 10 类能力徽章';

    desiredMarket.theme = 'light';
    desiredMarket.tab = 'discover';
    desiredMarket.track2 = true;
    desiredMarket.category = 'all';
    desiredMarket.pinIds = FEATURED_IDS.act4BadgePins;
    desiredMarket.detail = null;
    // Keep scrollTop=0 across 08_light_badges so top cards (AGY Van Gogh Gallery & Agent Team) NEVER clip under the sticky header!
    desiredMarket.scrollTop = 0;

    hubGeom = { left: 36, top: 66, width: 620, height: 876, opacity: 0, rx: 0, ry: 4, scale: 0.95 };
    // Logical 960px + 1.18x zoom fits 3 clean columns (Van Gogh + Agent Team + Repo Pulse Cron) side-by-side in Row 1 with ZERO clipping!
    marketGeom = { left: 688, top: 96, width: 1020, height: 844, logicalW: 1020, logicalH: 808, opacity: 1, tx: 0, rx: 0, ry: -0.4, scale: 1 };

    cam = {
      x: lerp(-54, -22, easeInOutCubic(p)),
      y: lerp(148, 38, easeInOutCubic(p)),
      scale: lerp(1.38, 1.12, easeInOutCubic(p)),
      rx: 0.4,
      ry: -0.4,
      rz: 0,
    };

    const cardOp = smoothstep(0.08, 0.24, p);
    DOM.lightBadgesCard.style.opacity = String(cardOp.toFixed(3));
    DOM.lightBadgesCard.style.transform = `translate3d(${lerp(-24, 0, easeOutCubic(clamp((p - 0.08) / 0.20, 0, 1))).toFixed(1)}px, 0, 0)`;
    DOM.nbRows[0].classList.toggle('is-active', p >= 0.14);
    DOM.nbRows[1].classList.toggle('is-active', p >= 0.40);
    DOM.nbRows[2].classList.toggle('is-active', p >= 0.66);

    setTelemetry(
      { opacity: cardOp, val: '10 类', title: '10 类透明能力徽章', sub: '127 原生主题 · 63 MCP APPS · 0 定时自动化' },
      null,
    );
  } else if (t < s10.start) {
    // 09_mcp_apps: Light Mode MCP Apps + Agent Plugins 1.1 HUD filenames (mcp.json / hooks.json / .antigravity-plugin)
    const p = clamp((t - s09.start) / Math.max(0.5, s10.start - s09.start), 0, 1);

    deepFocusScrim = true;
    ambientOpacity = 0.22;
    accent = [0.388, 0.400, 0.945];
    DOM.marketWindow.classList.add('is-light-mode');
    DOM.marketBadgeText.textContent = 'v2.3.1 · 63 款 MCP Apps · Agent Plugins 1.1';

    desiredMarket.theme = 'light';
    desiredMarket.tab = 'discover';
    desiredMarket.track2 = true;
    desiredMarket.category = 'all';
    desiredMarket.pinIds = FEATURED_IDS.act4BadgePins;
    // Keep scrollTop=0 so Row 1 (Van Gogh + Agent Team + Repo Pulse Cron) stays 100% unclipped!
    desiredMarket.scrollTop = 0;

    hubGeom = { left: 36, top: 66, width: 620, height: 876, opacity: 0, rx: 0, ry: 4, scale: 0.95 };
    marketGeom = { left: 688, top: 96, width: 1020, height: 844, logicalW: 1020, logicalH: 808, opacity: 1, tx: 0, rx: 0, ry: -0.4, scale: 1 };

    cam = {
      x: lerp(-22, -26, easeInOutCubic(p)),
      y: lerp(38, 34, easeInOutCubic(p)),
      scale: lerp(1.12, 1.14, easeInOutCubic(p)),
      rx: 0.4,
      ry: -0.4,
      rz: 0,
    };

    const cardOp = 1 - smoothstep(0.90, 1.0, p);
    DOM.lightBadgesCard.style.opacity = String(cardOp.toFixed(3));
    DOM.lightBadgesCard.style.transform = 'translate3d(0, 0, 0)';
    DOM.nbRows.forEach((r) => r.classList.add('is-active'));

    setTelemetry(
      { opacity: cardOp, val: '63', title: '63 款 MCP 应用界面', sub: 'INLINE ≤10000PX WHEN SCROLLABLE:FALSE' },
      null,
    );
  } else if (t < s11.start) {
    // 10_url_preflight: GitHub URL Modal preflight & incremental permission guard (Light Mode)
    const p = clamp((t - s10.start) / Math.max(0.5, s11.start - s10.start), 0, 1);
    const openModalT = s10.start + (s11.start - s10.start) * 0.14;
    const inspectT = s10.start + (s11.start - s10.start) * 0.56;
    const urlChars = Math.round(clamp((p - 0.18) / 0.34, 0, 1) * DEMO_GH_URL.length);

    deepFocusScrim = true;
    ambientOpacity = 0.22;
    accent = [0.220, 0.741, 0.973];
    DOM.marketWindow.classList.add('is-light-mode');
    DOM.marketBadgeText.textContent = 'v2.3.1 · GitHub 链接预检 & 权限守护';

    desiredMarket.theme = 'light';
    desiredMarket.tab = 'discover';
    desiredMarket.track2 = true;
    desiredMarket.category = 'all';
    desiredMarket.ghModal = t >= openModalT
      ? {
          phase: t >= inspectT ? 'preview' : 'input',
          url: DEMO_GH_URL,
          typedUrl: DEMO_GH_URL.slice(0, urlChars),
        }
      : null;

    hubGeom = { left: 36, top: 66, width: 620, height: 876, opacity: 0, rx: 0, ry: 4, scale: 0.95 };
    marketGeom = { left: 740, top: 94, width: 980, height: 846, logicalW: 980, logicalH: 810, opacity: 1, tx: 0, rx: 0, ry: -0.6, scale: 1 };

    cam = {
      x: lerp(-26, -24, easeInOutCubic(p)),
      y: lerp(34, 18, easeInOutCubic(p)),
      scale: lerp(1.14, 1.05, easeInOutCubic(p)),
      rx: 0.6,
      ry: -0.6,
      rz: 0,
    };

    const upfOp = smoothstep(0.08, 0.24, p) * (1 - smoothstep(0.92, 1.0, p));
    DOM.urlPreflightCard.style.opacity = String(upfOp.toFixed(3));
    DOM.urlPreflightCard.style.transform = `translate3d(${lerp(-24, 0, easeOutCubic(clamp((p - 0.08) / 0.20, 0, 1))).toFixed(1)}px, 0, 0)`;
    DOM.upfSteps.forEach((st, idx) => st.classList.toggle('is-passed', p >= 0.20 + idx * 0.22));

    if (p < 0.72) {
      marketCursorSpec = {
        cacheKey: 'act4_inspect_url',
        selectors: ['#gh-inspect-submit-btn', '[data-action="inspect-github-url"]', '[data-action="open-github-url-modal"]'],
        fallbackX: 620,
        fallbackY: 460,
        startX: 780,
        startY: 96,
        ctrlX: 700,
        ctrlY: 280,
        moveP: easeOutCubic(clamp((p - 0.26) / 0.30, 0, 1)),
        clickDt: t - inspectT,
      };
    }

    setTelemetry(
      { opacity: upfOp, val: 'PREFLIGHT', title: '未收录仓库链接直装', sub: '176 官方保留名防撞 · 权限增量守护' },
      null,
    );

  // =========================================================================
  // ACT 5 (11_conflicts_review + 12_review_clearance + 13_prism_cameo)
  // First 15s: Conflict Radar (176 slugs) -> BugFence Chinese Blue Review -> 1280px 3-Col + 124px Clearance
  // Final 4-5s: Live Wallpaper Prism v2.6.0 /hub?mode=prism-v26 Coexistence Cameo
  // =========================================================================
  } else if (t < s12.start) {
    // 11_conflicts_review: First half Conflicts tab (176 official slugs / 21 skills / ~/.agents/skills);
    // Second half switches to Discover & opens BugFence Chinese blue review drawer!
    const p = clamp((t - s11.start) / Math.max(0.5, s12.start - s11.start), 0, 1);
    if (p < 0.12) sweep = p / 0.12;
    const reviewPhase = p >= 0.50;

    ambientOpacity = 0.22;
    accent = reviewPhase ? [0.220, 0.741, 0.973] : [0.063, 0.725, 0.506];
    DOM.marketBadgeText.textContent = reviewPhase
      ? 'v2.3.1 · 98 款宿主审核提示中文化 (BugFence)'
      : 'v2.3.1 · 冲突雷达 (176 官方保留名 · 21 内置技能)';

    desiredMarket.theme = 'dark';
    desiredMarket.tab = reviewPhase ? 'discover' : 'conflicts';
    desiredMarket.track2 = true;
    desiredMarket.category = 'all';
    desiredMarket.pinIds = FEATURED_IDS.act5MaximizedPins;
    desiredMarket.detail = reviewPhase
      ? {
          key: 'review-drawer',
          ids: FEATURED_IDS.reviewDrawerPrimary,
          titleHints: FEATURED_IDS.reviewDrawerTitleHints,
          scrollTop: 0,
        }
      : null;

    hubGeom = { left: 36, top: 66, width: 620, height: 876, opacity: 0, rx: 0, ry: 4, scale: 0.95 };
    marketGeom = { left: 684, top: 96, width: 1140, height: 844, logicalW: 1140, logicalH: 808, opacity: 1, tx: 0, rx: 0, ry: -1.0, scale: 1 };

    cam = {
      x: lerp(-24, -18, easeInOutCubic(p)),
      y: lerp(18, 10, easeInOutCubic(p)),
      scale: lerp(1.05, 1.03, easeInOutCubic(p)),
      rx: 0.8,
      ry: -0.8,
      rz: 0,
    };

    const sOp = smoothstep(0.06, 0.20, p);
    DOM.safetyRadarCard.style.opacity = String(sOp.toFixed(3));
    DOM.safetyRadarCard.style.transform = `translate3d(${lerp(-24, 0, easeOutCubic(clamp((p - 0.06) / 0.18, 0, 1))).toFixed(1)}px, 0, 0)`;
    DOM.safetyRows[0].classList.toggle('is-active', !reviewPhase);
    DOM.safetyRows[1].classList.toggle('is-active', reviewPhase);
    DOM.safetyRows[2].classList.remove('is-active');

    setTelemetry(
      { opacity: sOp, val: reviewPhase ? '98' : '176', title: reviewPhase ? '98 款审核提示中文化' : '176 官方保留名防撞', sub: reviewPhase ? 'MCP VARIABLES + LOCAL-HOOKS' : '21 内置技能 · ~/.agents/skills' },
      null,
    );
  } else if (t < s13.start) {
    // 12_review_clearance: Widen #market-frame to 1280px (3-column grid!) + scroll to true 100% bottom showing real 124px clearance & Floating Composer!
    // Uses `installed` tab (5 real installed plugins, incl. workspace-scoped plugin) so every visible card is real and scrolling to bottom shows exact 124px clearance!
    const p = clamp((t - s12.start) / Math.max(0.5, s13.start - s12.start), 0, 1);
    const widenP = easeInOutCubic(smoothstep(0.0, 0.24, p));
    const scrollP = easeInOutCubic(smoothstep(0.20, 0.56, p));
    const composerOp = smoothstep(0.46, 0.64, p) * (1 - smoothstep(0.94, 1.0, p));

    ambientOpacity = 0.22;
    accent = [0.388, 0.400, 0.945];
    DOM.marketBadgeText.textContent = 'v2.3.1 · 1280px 宽屏 3 列 · 底部 124px 安全留白';

    desiredMarket.theme = 'dark';
    desiredMarket.tab = 'installed';
    desiredMarket.track2 = true;
    desiredMarket.category = 'all';
    desiredMarket.pinIds = FEATURED_IDS.act5MaximizedPins;
    desiredMarket.detail = null;
    desiredMarket.scrollBottomFraction = scrollP;

    hubGeom = { left: 140, top: 66, width: 1640, height: 876, opacity: 0, rx: 0, ry: 0, scale: 1 };
    // Full centered 1280px maximized Market window hitting @container market (min-width: 1020px) -> 3 columns!
    marketGeom = {
      left: lerp(684, 320, widenP),
      top: 66,
      width: lerp(1140, 1280, widenP),
      height: 876,
      logicalW: Math.round(lerp(1140, 1280, widenP)),
      logicalH: 840,
      opacity: 1,
      tx: 0,
      rx: 0,
      ry: lerp(-1.0, 0.0, widenP),
      scale: 1,
    };

    cam = {
      x: lerp(-18, 0, widenP),
      y: lerp(10, 0, widenP),
      scale: lerp(1.04, 1.00, widenP),
      rx: lerp(0.8, 0.4, widenP),
      ry: lerp(-0.8, 0.0, widenP),
      rz: 0,
    };

    // Hide left HUD card cleanly as 1280px 3-column window centers!
    const cardFadeOut = 1 - smoothstep(0.0, 0.24, p);
    DOM.safetyRadarCard.style.opacity = String(cardFadeOut.toFixed(3));
    DOM.safetyRows[2].classList.add('is-active');

    // Translucent simulated Floating Composer pill + 124px ruler inside #market-viewport bottom
    DOM.composerOverlay.style.opacity = String(composerOp.toFixed(3));

    setTelemetry(
      { opacity: smoothstep(0.28, 0.48, p) * (1 - smoothstep(0.94, 1.0, p)), val: '124px', title: '宽屏 3 列底部留白', sub: 'FLOATING COMPOSER 零遮挡' },
      null,
    );
  } else if (t < s14.start) {
    // 13_prism_cameo (4-5s): Smoothly transition to #hub-window running LIVE Wallpaper Prism v2.6.0 (/hub?mode=prism-v26)!
    const p = clamp((t - s13.start) / Math.max(0.5, s14.start - s13.start), 0, 1);
    const cross = smoothstep(0.0, 0.22, p);
    if (p < 0.16) sweep = p / 0.16;

    ambientOpacity = 0.34;
    accent = [0.659, 0.333, 0.969]; // Prism Violet
    DOM.hubTitleText.textContent = 'Antigravity v2.43.1 · Official /theme × Wallpaper Prism v2.6.0';
    DOM.hubBadgeText.textContent = 'Wallpaper Prism v2.6.0 · host-native 共存实渲';

    hubGeom = {
      left: 140,
      top: 122,
      width: 1640,
      height: 824,
      opacity: cross,
      rx: 0,
      ry: lerp(-1.8, 1.4, easeInOutCubic(p)),
      scale: 1,
    };
    marketGeom = {
      left: 320,
      top: 66,
      width: 1280,
      height: 876,
      logicalW: 1280,
      logicalH: 840,
      opacity: 1 - cross,
      tx: 0,
      rx: 0,
      ry: 0,
      scale: 1,
    };

    cam = {
      x: 0,
      y: lerp(0, 4, easeInOutCubic(p)),
      scale: lerp(1.00, 0.99, easeInOutCubic(p)),
      rx: lerp(0.4, 1.6, easeInOutCubic(p)),
      ry: lerp(0.0, -1.2, easeInOutCubic(p)),
      rz: 0,
    };

    const badgeOp = smoothstep(0.14, 0.34, p) * (1 - smoothstep(0.88, 1.0, p));
    DOM.prismCameoBadge.style.opacity = String(badgeOp.toFixed(3));
    DOM.prismCameoBadge.style.transform = `translate3d(${lerp(28, 0, easeOutCubic(clamp((p - 0.14) / 0.22, 0, 1))).toFixed(1)}px, 0, 0)`;

  // =========================================================================
  // ACT 6 (14_upgrade_install + 15_opensource_cta): Self-Update + Terminal + Open-Source CTA + 2.4s Fade
  // =========================================================================
  } else if (t < s15.start) {
    // 14_upgrade_install: Left deterministic pure-timeline self-update state machine; Right terminal locked to npx --yes github:azwosile/agy-market!
    const p = clamp((t - s14.start) / Math.max(0.5, s15.start - s14.start), 0, 1);
    if (p < 0.14) sweep = p / 0.14;

    ambientOpacity = 0.30;
    accent = [0.220, 0.741, 0.973];
    DOM.hubTitleText.textContent = 'Antigravity v2.43.1 · AGY Market v2.3.1';
    DOM.hubBadgeText.textContent = 'AGY Market v2.3.1 · Sidebar Ready';

    hubGeom = { left: 140, top: 66, width: 1640, height: 876, opacity: 0.18, rx: 0, ry: 0, scale: 0.96 };
    marketGeom = { left: 1980, top: 66, width: 1140, height: 876, logicalW: 1140, logicalH: 840, opacity: 0, tx: 220, rx: 0, ry: 0, scale: 1 };

    cam = {
      x: 0,
      y: lerp(4, 0, easeInOutCubic(p)),
      scale: lerp(0.99, 1.00, easeInOutCubic(p)),
      rx: lerp(1.6, 0.6, easeInOutCubic(p)),
      ry: lerp(-1.2, 0.0, easeInOutCubic(p)),
      rz: 0,
    };

    // Left deterministic Sidebar Self-Update state machine (pure function of p!)
    const u6In = smoothstep(0.04, 0.18, p) * (1 - smoothstep(0.92, 1.0, p));
    DOM.act6UpgradePanel.style.opacity = String(u6In.toFixed(3));
    DOM.act6UpgradePanel.style.transform = `translate3d(${lerp(-28, 0, easeOutCubic(clamp(p / 0.20, 0, 1))).toFixed(1)}px, 0, 0)`;

    const checkClickP = 0.22;
    const progP = clamp((p - checkClickP) / 0.34, 0, 1);
    const doneUp = p >= 0.56;
    DOM.u6ProgressFill.style.width = `${(easeOutCubic(progP) * 100).toFixed(1)}%`;
    DOM.u6ActionBtn.classList.toggle('is-pressed', p >= checkClickP - 0.03 && p < checkClickP + 0.07);
    DOM.u6StatusPill.classList.toggle('is-done', doneUp);
    DOM.u6StatusPill.textContent = doneUp ? 'v2.3.1 已就绪' : (p >= checkClickP ? '正在更新…' : '检查更新');
    DOM.u6StageText.textContent = doneUp
      ? '✓ SHA-256 校验通过，侧边栏已原地升至 v2.3.1'
      : (p >= checkClickP ? '正在下载并校验 agy-market v2.3.1 发布包…' : '点击侧边栏「检查更新」检测新版本');
    DOM.u6ReadyTag.style.opacity = doneUp ? '1' : '0';

    // Stage cursor clicks 左下「检查更新」button cleanly
    if (p < 0.42) {
      const m = easeOutCubic(clamp(p / checkClickP, 0, 1));
      const clickT = s14.start + (s15.start - s14.start) * checkClickP;
      stageCursorSpec = {
        visible: true,
        x: bezier2(380, 260, 146, m),
        y: bezier2(640, 560, 514, m),
        clickDt: t - clickT,
      };
    }

    // Right terminal spotlight typing npx --yes github:azwosile/agy-market
    const spotIn = smoothstep(0.10, 0.24, p) * (1 - smoothstep(0.92, 1.0, p));
    DOM.termSpot.style.opacity = String(spotIn.toFixed(3));
    DOM.termSpot.style.transform = `translate3d(${lerp(28, 0, easeOutCubic(clamp((p - 0.10) / 0.20, 0, 1))).toFixed(1)}px, 0, 0)`;

    const typedLen = Math.round(clamp((p - 0.24) / 0.32, 0, 1) * INSTALL_CMD.length);
    DOM.termTypedCmd.textContent = INSTALL_CMD.slice(0, typedLen);
    DOM.termCursor.style.opacity = (typedLen < INSTALL_CMD.length || Math.floor(t * 4) % 2 === 0) ? '1' : '0.25';
    DOM.termOut1.style.opacity = String(smoothstep(0.58, 0.66, p).toFixed(3));
    DOM.termOut2.style.opacity = String(smoothstep(0.68, 0.76, p).toFixed(3));
    DOM.termOut3.style.opacity = String(smoothstep(0.78, 0.86, p).toFixed(3));

    setTelemetry(
      { opacity: spotIn, val: 'v2.3.1', title: '原地更新 · 一行安装', sub: 'SHA-256 VERIFIED · NODE ≥ 22' },
      null,
    );
  } else {
    // 15_opensource_cta: Left 3D Hub + Right Open-Source Hero Card + Restrained Bilibili CTA + 2.4s Smooth Fade-Out
    const dtAct6 = t - s15.start;
    ambientOpacity = 0.40;
    accent = [0.388, 0.400, 0.945];
    DOM.hubTitleText.textContent = 'Antigravity v2.43.1 · AGY Market v2.3.1';
    DOM.hubBadgeText.textContent = 'AGY Market v2.3.1 · Open Source MIT';

    if (dtAct6 < 0.70) {
      burst = Math.exp(-dtAct6 * 3.5);
      sweep = dtAct6 / 0.70;
      DOM.chromaticWipe.style.opacity = String((Math.sin(sweep * Math.PI) * 0.72).toFixed(3));
      DOM.chromaticWipe.style.transform = `translate3d(${lerp(-1450, 1450, sweep).toFixed(1)}px, 0, 0)`;
    }

    hubGeom = { left: 48, top: 118, width: 928, height: 744, opacity: 1, rx: 4.8, ry: 12.5, scale: 0.96 };
    marketGeom = { left: 1980, top: 66, width: 1140, height: 876, logicalW: 1140, logicalH: 840, opacity: 0, tx: 240, rx: 0, ry: 0, scale: 1 };

    cam = {
      x: 0,
      y: Math.sin(dtAct6 * 1.1) * 3.0,
      scale: 1.0,
      rx: 0.8,
      ry: Math.sin(dtAct6 * 0.55) * 1.2,
      rz: 0,
    };

    const cardIn = smoothstep(0.04, 0.46, dtAct6);
    DOM.outroPanel.style.opacity = String(cardIn.toFixed(3));
    DOM.outroPanel.style.transform = `translate3d(${lerp(42, 0, easeOutCubic(cardIn)).toFixed(1)}px, 0, 0)`;

    const ctaIn = smoothstep(0.28, 0.68, dtAct6);
    DOM.tripleCtaDock.style.opacity = String(ctaIn.toFixed(3));
    DOM.tripleCtaDock.style.transform = `translate3d(0, ${lerp(28, 0, easeOutBack(ctaIn)).toFixed(1)}px, 0)`;

    DOM.ctaLike.classList.toggle('is-lit-like', dtAct6 >= 0.90);
    DOM.ctaCoin.classList.toggle('is-lit-coin', dtAct6 >= 1.35);
    DOM.ctaFav.classList.toggle('is-lit-fav', dtAct6 >= 1.80);
    DOM.ctaStar.classList.toggle('is-lit-star', dtAct6 >= 2.25);

    if (dtAct6 > 0.55 && dtAct6 < 3.40) {
      const cp = clamp((dtAct6 - 0.55) / 1.95, 0, 1);
      const cx = lerp(1126, 1748, easeInOutCubic(cp));
      let clickDt = -1;
      if (dtAct6 >= 2.25) clickDt = dtAct6 - 2.25;
      else if (dtAct6 >= 1.80) clickDt = dtAct6 - 1.80;
      else if (dtAct6 >= 1.35) clickDt = dtAct6 - 1.35;
      else if (dtAct6 >= 0.90) clickDt = dtAct6 - 0.90;
      stageCursorSpec = { visible: true, x: cx, y: 716, clickDt };
    }
  }

  // Apply window geometries & iframe logical dimensions BEFORE reconcileMarketUI so @container layout matches!
  DOM.hubWindow.style.left = `${hubGeom.left.toFixed(1)}px`;
  DOM.hubWindow.style.top = `${hubGeom.top.toFixed(1)}px`;
  DOM.hubWindow.style.width = `${hubGeom.width.toFixed(1)}px`;
  DOM.hubWindow.style.height = `${hubGeom.height.toFixed(1)}px`;
  DOM.hubWindow.style.opacity = String(hubGeom.opacity.toFixed(3));
  setTransform(DOM.hubWindow, 0, 0, hubGeom.scale, hubGeom.rx, hubGeom.ry, 0);

  const hubVpW = Math.max(400, hubGeom.width);
  const hubVpH = Math.max(300, hubGeom.height - 36);
  const hubScale = Math.min(hubVpW / 1460, hubVpH / 840);
  DOM.hubFrame.style.width = `${Math.round(hubVpW / hubScale)}px`;
  DOM.hubFrame.style.height = `${Math.round(hubVpH / hubScale)}px`;
  DOM.hubFrame.style.transform = `scale(${hubScale.toFixed(4)})`;

  // Hide #market-win-badge when camera is zoomed/tight so top-right telemetry dock NEVER overlaps titlebar text
  if (DOM.marketWinBadge) {
    DOM.marketWinBadge.style.opacity = (cam.scale > 1.08 || (marketGeom.left + marketGeom.width > 1520 && marketGeom.top < 110)) ? '0' : '1';
  }

  // Apply standalone Market window geometry BEFORE reconcileMarketUI so @container queries compute live widths!
  DOM.marketWindow.style.left = `${marketGeom.left.toFixed(1)}px`;
  DOM.marketWindow.style.top = `${marketGeom.top.toFixed(1)}px`;
  DOM.marketWindow.style.width = `${marketGeom.width.toFixed(1)}px`;
  DOM.marketWindow.style.height = `${marketGeom.height.toFixed(1)}px`;
  DOM.marketWindow.style.opacity = String(marketGeom.opacity.toFixed(3));
  setTransform(DOM.marketWindow, marketGeom.tx || 0, 0, marketGeom.scale, marketGeom.rx, marketGeom.ry, 0);

  const mkVpW = Math.max(400, marketGeom.width);
  const mkVpH = Math.max(300, marketGeom.height - 36);
  const mkLogicalW = Math.max(560, marketGeom.logicalW || Math.round(mkVpW));
  const mkLogicalH = Math.max(600, marketGeom.logicalH || Math.round(mkVpH));
  const mkScale = Math.min(mkVpW / mkLogicalW, mkVpH / mkLogicalH);
  DOM.marketFrame.setAttribute('width', String(mkLogicalW));
  DOM.marketFrame.setAttribute('height', String(mkLogicalH));
  DOM.marketFrame.style.width = `${mkLogicalW}px`;
  DOM.marketFrame.style.height = `${mkLogicalH}px`;
  DOM.marketFrame.style.transform = `scale(${mkScale.toFixed(4)})`;

  // Flush 1 frame if iframe width changed so @container market (min-width: 1020px) updates scrollHeight before scrollBottomFraction!
  if (marketGeom.opacity > 0.01) {
    await waitFrames(1);
    await reconcileMarketUI(desiredMarket);
  }

  // Sync exact 60fps Honkai3 frame into #honkai-ambient AND /hub wallpaper layer
  const honkaiImg = await STATE.honkai.getFrameForTime(t);
  syncHonkaiStage(honkaiImg, ambientOpacity, cam, deepFocusScrim);

  // Master 3D camera transform (smooth & continuous, zero beat scale jitter!)
  setTransform(DOM.cameraRig, cam.x, cam.y, cam.scale, cam.rx, cam.ry, cam.rz);

  // Top-left Step Pill
  if (currentSlot) {
    DOM.stepPill.style.opacity = String(smoothstep(0.15, 0.55, t).toFixed(3));
    const tag = currentSlot.stepTag || 'AGY MARKET';
    const rawCallout = currentSlot.callout || '';
    const escTag = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cleanCallout = rawCallout.replace(new RegExp(`^${escTag}\\s*[·•:\\-]\\s*`, 'i'), '');
    DOM.stepBadgeTag.textContent = tag;
    DOM.stepText.textContent = cleanCallout || rawCallout;
  }

  // Resolve viewport-local zero-drift cursor AFTER reconcileMarketUI!
  if (marketCursorSpec && marketGeom.opacity > 0.1) {
    const pt = resolveMarketLocalPoint(
      marketCursorSpec.cacheKey,
      marketCursorSpec.selectors,
      marketCursorSpec.fallbackX,
      marketCursorSpec.fallbackY,
      mkScale,
    );
    const m = clamp(marketCursorSpec.moveP ?? 1, 0, 1);
    renderCursorLayer(DOM.marketCursor, DOM.marketRipples, {
      visible: true,
      x: bezier2(marketCursorSpec.startX, marketCursorSpec.ctrlX, pt.x, m),
      y: bezier2(marketCursorSpec.startY, marketCursorSpec.ctrlY, pt.y, m),
      clickDt: marketCursorSpec.clickDt,
    });
  } else {
    renderCursorLayer(DOM.marketCursor, DOM.marketRipples, { visible: false });
  }

  // Stage-level cursor (HUD / CTA clicks only)
  renderCursorLayer(DOM.stageCursor, DOM.stageRipples, stageCursorSpec || { visible: false });

  // Layer 5: Bilibili Bottom-Safe Kinetic Subtitles
  if (activeLine && activeLine.subtitle) {
    const fadeIn = smoothstep(activeLine.startSec - 0.08, activeLine.startSec + 0.14, t);
    const fadeOut = 1 - smoothstep(activeLine.endSec + 0.02, activeLine.endSec + 0.24, t);
    const op = fadeIn * fadeOut;
    DOM.subtitleBox.style.opacity = String(op.toFixed(3));
    DOM.subtitleBox.style.transform = `translate3d(0, ${lerp(12, 0, fadeIn).toFixed(1)}px, 0)`;

    const sub = activeLine.subtitle;
    DOM.subtitleText.textContent = sub;
    const len = sub.length;
    DOM.subtitleText.style.fontSize = len > 44 ? '24px' : (len > 36 ? '26px' : '29px');

    const prog = clamp((t - activeLine.startSec) / activeLine.durationSec, 0, 1);
    DOM.subtitleProgress.style.width = `${(prog * 100).toFixed(2)}%`;

    const bars = DOM.subtitleEq.children;
    for (let i = 0; i < bars.length; i++) {
      const wave = 0.35 + 0.65 * Math.abs(Math.sin(t * (9.5 + i * 2.7) + i * 1.3));
      bars[i].style.height = `${Math.round(5 + wave * (10 + en.rms * 14))}px`;
    }
  } else {
    DOM.subtitleBox.style.opacity = '0';
  }

  // Audio-reactive bottom horizon spectrum
  DOM.bottomSpectrum.style.opacity = String((0.34 + en.rms * 0.54 + en.beat * 0.24).toFixed(3));
  DOM.bottomSpectrum.style.transform = `scaleX(${(0.56 + en.rms * 0.44 + en.beat * 0.12).toFixed(3)})`;

  // Final 2.4s smooth obsidian fade-out synced with BGM outro fade
  const fadeStart = STATE.totalDurationSec - 2.4;
  const fadeOp = smoothstep(fadeStart, STATE.totalDurationSec - 0.06, t);
  DOM.outroFade.style.opacity = String(fadeOp.toFixed(4));

  // Hardware WebGL2 Nord Ice × Obsidian Aurora Backdrop (audio energy drives glow/caustics/bokeh only!)
  STATE.webgl.render({
    time: t,
    rms: en.rms,
    bass: en.bass,
    treble: en.treble,
    beat: en.beat,
    burst,
    sweep,
    accent,
    camX: cam.x / 960,
    camY: -cam.y / 540,
    zoom: cam.scale,
    mood,
  });

  await waitFrames(1);
}

async function fetchJsonSafe(url) {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

async function waitForIframes(timeoutMs = 12000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const hWin = getHubWin();
    const hDoc = getHubDoc();
    const mDoc = getMarketDoc();
    const hubReady = Boolean(hWin?.__agyPrism || hDoc?.getElementById('agy-prism-stage'));
    const marketReady = Boolean(mDoc?.querySelector('.app-header') && mDoc.querySelector('.plugin-card'));
    if (hubReady && marketReady) return { hubReady, marketReady };
    await new Promise((r) => setTimeout(r, 80));
  }
  return {
    hubReady: Boolean(getHubWin()?.__agyPrism || getHubDoc()?.getElementById('agy-prism-stage')),
    marketReady: Boolean(getMarketDoc()?.querySelector('.app-header')),
  };
}

async function bootScene() {
  buildShatterShards();
  STATE.webgl = new MarketPrismWebGL(DOM.webglCanvas);
  STATE.ambientCtx = DOM.ambientCanvas.getContext('2d');

  const [tlJson, scriptJson, energyJson, honkaiMeta] = await Promise.all([
    fetchJsonSafe('/audio/timeline.json'),
    fetchJsonSafe('/docs/narration-script.json'),
    fetchJsonSafe('/audio/bgm-energy.json'),
    fetchJsonSafe('/media/honkai3-frames/manifest.json').then((m) => m || fetchJsonSafe('/media/honkai3-meta.json')),
  ]);

  const bootCfg = window.__BOOT_CONFIG || {};
  const norm = normalizeTimeline(tlJson, scriptJson);
  STATE.timeline = tlJson;
  STATE.energy = energyJson;
  STATE.shots = norm.shots;
  STATE.totalDurationSec = Math.max(norm.totalDurationSec, Number(bootCfg.totalDurationSec || 0));
  STATE.bpm = norm.bpm;
  STATE.shotById = new Map(norm.shots.map((s) => [s.id, s]));

  // Expose exact 15 dynamically computed visual stills for --preview-stills QA
  window.__sceneStills = computeSceneStills(STATE.shots, STATE.totalDurationSec);

  STATE.honkai = new HonkaiFramePlayer({
    baseUrl: bootCfg.honkaiFramesUrl || honkaiMeta?.urlPrefix || '/media/honkai3-frames',
    startIndex: Number(honkaiMeta?.startIndex ?? bootCfg.honkaiStartIndex ?? 0),
    totalFrames: Number(bootCfg.honkaiFrameCount || honkaiMeta?.frameCount || honkaiMeta?.totalFrames || 721),
    fps: Number(bootCfg.honkaiFps || honkaiMeta?.fps || 60),
    fallbackPoster: '/media/honkai3-poster.png',
  });

  const iframeStatus = await waitForIframes();
  STATE.hubReady = iframeStatus.hubReady;
  STATE.marketReady = iframeStatus.marketReady;

  await STATE.honkai.ensurePoster();
  STATE.ready = true;
  await renderFrameAt(0);

  return {
    ready: true,
    webglMode: STATE.webgl.mode,
    webglRenderer: STATE.webgl.renderer,
    totalDurationSec: STATE.totalDurationSec,
    bpm: STATE.bpm,
    shotCount: STATE.shots.length,
    stillsCount: window.__sceneStills.length,
    honkaiFrameCount: STATE.honkai.totalFrames,
    iframeStatus,
  };
}

window.__setTime = renderFrameAt;
window.__bootPromise = bootScene();
window.__getSceneInfo = () => ({
  ready: STATE.ready,
  webglMode: STATE.webgl?.mode,
  webglRenderer: STATE.webgl?.renderer,
  totalDurationSec: STATE.totalDurationSec,
  bpm: STATE.bpm,
  shotCount: STATE.shots.length,
  stillsCount: window.__sceneStills?.length || 0,
  hubReady: STATE.hubReady,
  marketReady: STATE.marketReady,
});
