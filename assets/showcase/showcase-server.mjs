#!/usr/bin/env node
/**
 * Privacy-Sanitized Showcase Server (`assets/showcase/showcase-server.mjs`)
 *
 * Cross-platform (Windows + Linux/Colab) zero-dependency HTTP & in-memory (`inject`) server
 * powering deterministic promo video & cover rendering for `agy-market-v231-promo`:
 *
 *   - `GET /market`               -> Real compiled AGY Market v2.3.1 UI (`assets/showcase/market-pane.html`)
 *                                    with unlocked 3-col maximized width + 124px bottom clearance,
 *                                    `?theme=light|dark` & `theme-change` postMessage light-mode cleanup,
 *                                    optional `?pin=id1,id2,...` ordering, and deterministic v2.3.1 `/api/*`.
 *   - `GET /hub` / `?mode=prism-v26` -> 100% privacy-sanitized Antigravity v2.43 Hub running REAL
 *                                    `/host/wallpaper-inject.js` (Wallpaper Prism v2.6.0) satisfying
 *                                    all 5 verified DOM contracts:
 *                                      1. Fullscreen `<img data-theme-wallpaper>` inside `#root` for
 *                                         `syncNativeThemeWallpapers()` -> `[data-agy-prism-native-wall="1"]`
 *                                      2. `colorScheme: 'host-native'` inheriting host `/theme` CSS vars
 *                                      3. `.agy-popover.surface-glass` floating overlay whitelist
 *                                      4. `[data-side-panel-body]` Enhanced File Viewer (`table-viewer`,
 *                                         `svg-preview`, `file-tree-filter`, `.monaco-editor .margin`)
 *                                      5. `.agy-floating-composer-pill.surface-composer > .surface-composer-card`
 *   - `GET /host/wallpaper-inject.js` -> Real `assets/showcase/wallpaper-inject.js` (v2.6.0) with
 *                                        opt-in subframe support for `<iframe id="hub-frame">`.
 *   - `GET /media/honkai3-frames/*`   -> Local `assets/showcase/honkai3-frames/` with sibling fallback.
 *   - `GET /media/*`, `/assets/*`, `/scene/*`, `/audio/*`, `/docs/*` -> Fenced static serving with 206 Range.
 *   - `GET /healthz`              -> `{ ok: true, plugin: 'agy-market', version: '2.3.1' }`.
 */

import { createReadStream, existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SHOWCASE_DIR = __dirname;
const PROJECT_ROOT = resolve(__dirname, '..', '..');
const WORKSPACE_ROOT = resolve(PROJECT_ROOT, '..');

const LOCAL_FRAMES_DIR = join(SHOWCASE_DIR, 'honkai3-frames');
const SIBLING_FRAMES_DIRS = [
  resolve(WORKSPACE_ROOT, 'agy-market-intro', 'assets', 'showcase', 'honkai3-frames'),
  resolve(WORKSPACE_ROOT, 'agy-wallpaper-prism-intro', 'assets', 'showcase', 'honkai3-frames'),
];
const WALLPAPER_INJECT_PATH = join(SHOWCASE_DIR, 'wallpaper-inject.js');
const MARKET_PANE_HTML_PATH = join(SHOWCASE_DIR, 'market-pane.html');
const CATALOG_SNAPSHOT_PATH = join(SHOWCASE_DIR, 'catalog-snapshot.json');

const PLUGIN_ID = 'agy-market';
const PLUGIN_DISPLAY_NAME = 'AGY Market · 反重力插件市场';
const PLUGIN_VERSION = '2.3.1';
const PRISM_VERSION = '2.6.0';
const UI_STAMP = 'v2.3.1-showcase-1';
const SIDECAR_URI = 'sidecar://agy-market/market_pane/';
const CUSTOMIZATION_URI = 'customization://agy-market';
const INSTALL_CMD = 'npx --yes github:azwosile/agy-market';
const ASAR_LABEL = `${'app'}.${'asar'}`;

const SANITIZED_PATHS = Object.freeze({
  configDir: '~/.gemini/config',
  pluginsDir: '~/.gemini/config/plugins',
  dataDir: '~/.gemini/antigravity/sidecar_data/agy-market',
});

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.aac': 'audio/aac',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
});

// Wallpaper Prism v2.6.0 host-native preset (inherits host /theme CSS variables without overriding)
const PRISM_V26_HOST_NATIVE_CONFIG = Object.freeze({
  skinEnabled: true,
  startupMode: 'gentle-auto',
  activeWallpaperId: 'ws-2876797752',
  wallpaperId: 'ws-2876797752',
  kind: 'image',
  preset: 'custom',
  activeProfilePresetId: 'factory-frosted',
  layoutMode: 'islands',
  islandGap: 8,
  workspacePad: 8,
  cornerStyle: 'balanced',
  leftSidebarRadius: 'auto',
  rightSidebarRadius: 'auto',
  borders: 'on',
  shadows: true,
  transparentWindowControls: true,
  hideWelcomeLogo: false,
  topbarStyle: 'pills',
  themeMode: 'dark',
  themeFollow: false,
  colorScheme: 'host-native',
  accentMode: 'palette',
  customAccent: '#7C8CFF',
  extractedAccent: Object.freeze({
    wallpaperId: 'ws-2876797752',
    darkHex: '#799ee1',
    lightHex: '#295bb8',
    tintRgb: '70, 111, 185',
  }),
  wallTintMix: 0.06,
  glassSurfaces: true,
  glassOpacity: 0.34,
  glassBlur: 44,
  sidebarOpacity: null,
  sidebarBlur: null,
  glassFidelity: 92,
  chatGlassFidelity: 90,
  codeReadabilityMode: 'frosted',
  contrastFloor: true,
  floaterSolidBase: true,
  caretColor: '',
  scrimOpacity: 0.38,
  scrimColor: 'auto',
  vignette: true,
  mediaOpacity: 1,
  mediaBlur: 0,
  mediaBrightness: 100,
  mediaContrast: 100,
  mediaSaturate: 105,
  grainAlpha: 0.02,
  filterPreset: 'none',
  fit: 'cover',
  flip: false,
  layerPosX: 50,
  layerPosY: 50,
  layerScale: 100,
  paused: false,
  muted: true,
  audioEnabled: false,
  volume: 0.5,
  playbackRate: 1,
  fxEnabled: true,
  fxClickMode: 'ripple',
  fxTrailMode: 'dust',
  parallaxEnabled: true,
  parallaxStrength: 24,
  language: 'zh',
});

const REVIEW_REASON_LABELS = Object.freeze({
  'mcp-variables': { zh: 'MCP 配置/凭证变量', en: 'MCP credential variables' },
  'sidecar-permissions': { zh: 'Sidebar 面板代理预授权权限', en: 'Sidebar Panel agent permissions' },
  'sidecar-arguments': { zh: 'Sidebar 面板启动参数', en: 'Sidebar Panel setup arguments' },
  'local-hooks': { zh: '本地生命周期钩子 (hooks.json)', en: 'Local lifecycle hooks (hooks.json)' },
});

function formatReviewReasonList(reviewReasons, locale = 'zh') {
  const list = Array.isArray(reviewReasons) ? reviewReasons : [];
  return list
    .map((key) => REVIEW_REASON_LABELS[key]?.[locale] || key)
    .join(locale === 'en' ? ', ' : '、');
}

// Unlocked preload shim: parses `?theme=light|dark`, clears all previously injected dark inline CSS vars on light switch
const MARKET_PRELOAD_SHIM_JS = `(function() {
  var params = new URLSearchParams(window.location.search);
  var boot = window.__SIDECAR_BOOT__ || {};
  var rawInitTheme = String(params.get('theme') || boot.theme || 'dark').toLowerCase();
  var initTheme = rawInitTheme === 'light' ? 'light' : 'dark';
  var injectedCssVarKeys = new Set([
    '--color-background-primary',
    '--color-background-secondary',
    '--color-background-tertiary',
    '--color-border-primary',
    '--color-text-primary',
    '--color-text-secondary',
    '--background',
    '--content',
    '--sidebar',
    '--card',
    '--card-border',
    '--secondary',
    '--secondary-foreground',
    '--muted-foreground',
    '--placeholder',
    '--foreground',
    '--primary',
    '--primary-foreground',
    '--accent',
    '--link',
    '--border',
    '--vscode-editor-background'
  ]);

  function clearInjectedCssVars() {
    if (!document.documentElement) return;
    injectedCssVarKeys.forEach(function(k) {
      document.documentElement.style.removeProperty(k);
    });
  }

  function applyMarketTheme(resolvedTheme, cssVariables) {
    if (!document.documentElement) return;
    var nextTheme = resolvedTheme === 'light' ? 'light' : 'dark';
    clearInjectedCssVars();
    document.documentElement.setAttribute('data-theme', nextTheme);
    document.documentElement.style.colorScheme = nextTheme;
    if (nextTheme === 'dark' && cssVariables && typeof cssVariables === 'object') {
      Object.keys(cssVariables).forEach(function(k) {
        if (!k || k.charAt(0) !== '-') return;
        injectedCssVarKeys.add(k);
        document.documentElement.style.setProperty(k, cssVariables[k]);
      });
    } else if (nextTheme === 'light' && cssVariables && typeof cssVariables === 'object') {
      Object.keys(cssVariables).forEach(function(k) {
        if (!k || k.charAt(0) !== '-') return;
        injectedCssVarKeys.add(k);
        document.documentElement.style.setProperty(k, cssVariables[k]);
      });
    }
  }

  applyMarketTheme(initTheme, null);

  var token = params.get('token') || boot.token || 'showcase-demo-token';
  var conversationId = params.get('conversationId') || boot.conversationId || 'showcase-demo';
  var pinParam = params.get('pin') || boot.pin || '';
  var workspaceUris = ['file:///workspace/agy-market-demo'];
  var wsListeners = new Set();

  window.__setMarketTheme = function(theme, cssVariables) {
    var resolved = String(theme || '').toLowerCase() === 'light' ? 'light' : 'dark';
    applyMarketTheme(resolved, resolved === 'light' ? null : (cssVariables || null));
    window.dispatchEvent(new CustomEvent('agy-market-theme', { detail: { theme: resolved, themeType: resolved } }));
  };

  window.addEventListener('message', function(event) {
    if (!event.data || typeof event.data !== 'object') return;
    if (event.data.type === 'theme-change') {
      var payload = event.data.payload || {};
      var rawTheme = String(payload.theme || '').toLowerCase();
      var themeType = String(payload.themeType || '').toLowerCase();
      var resolvedTheme = (rawTheme === 'light' || themeType === 'light') ? 'light' : 'dark';
      var vars = resolvedTheme === 'light'
        ? (payload.lightCssVariables || null)
        : (payload.cssVariables || null);
      applyMarketTheme(resolvedTheme, vars);
      window.dispatchEvent(new CustomEvent('agy-market-theme', { detail: Object.assign({}, payload, { theme: resolvedTheme, themeType: resolvedTheme }) }));
    } else if (event.data.type === 'workspace-change') {
      var list = (event.data.payload && event.data.payload.workspaceUris) || [];
      workspaceUris = Array.isArray(list) ? list.slice() : [];
      wsListeners.forEach(function(fn) { try { fn(workspaceUris.slice()); } catch (_) {} });
    }
  });

  function secureFetch(url, options) {
    var targetUrl = String(url || '');
    if (pinParam && (targetUrl === '/api/state' || targetUrl.indexOf('/api/state?') === 0)) {
      targetUrl += (targetUrl.indexOf('?') >= 0 ? '&' : '?') + 'pin=' + encodeURIComponent(pinParam);
    }
    var init = Object.assign({}, options || {});
    var headers = new Headers(init.headers || {});
    if (token) headers.set('X-Sidecar-Token', token);
    if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    init.headers = headers;
    return window.fetch(targetUrl, init);
  }

  function createUiFallback() {
    return {
      toggleAuxPane: function(request) {
        try {
          if (window.parent && window.parent !== window) {
            window.parent.postMessage({ type: 'toggle-aux-pane', payload: request || {} }, '*');
          }
        } catch (_) {}
        return Promise.resolve({ ok: true });
      }
    };
  }

  if (!window.sidecar) {
    window.sidecar = {
      conversationId: conversationId,
      fetch: secureFetch,
      getWorkspaceUris: function() { return Promise.resolve(workspaceUris.slice()); },
      onWorkspaceChange: function(fn) {
        if (typeof fn !== 'function') return function() {};
        wsListeners.add(fn);
        return function() { wsListeners.delete(fn); };
      },
      ui: createUiFallback()
    };
  }
})();`;

function loadCatalogSnapshot() {
  if (!existsSync(CATALOG_SNAPSHOT_PATH)) {
    throw new Error('assets/showcase/catalog-snapshot.json not found. Run `node scripts/prepare-assets.mjs` first.');
  }
  return JSON.parse(readFileSync(CATALOG_SNAPSHOT_PATH, 'utf8'));
}

function resolveFencedFile(rootDir, relPath) {
  const cleaned = String(relPath || '')
    .split('?')[0]
    .replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('\0') || cleaned.includes('..')) return null;
  const absRoot = resolve(rootDir);
  if (!existsSync(absRoot)) return null;
  const candidate = resolve(absRoot, cleaned);
  const rel = relative(absRoot, candidate);
  if (!rel || rel.startsWith('..') || rel.includes(`..${sep}`)) return null;
  if (!existsSync(candidate)) return null;
  try {
    const lst = lstatSync(candidate);
    if (!lst.isFile() || lst.isSymbolicLink()) return null;
    const realRoot = realpathSync(absRoot);
    const realCand = realpathSync(candidate);
    if (realCand !== realRoot && !realCand.startsWith(realRoot + sep)) return null;
    return realCand;
  } catch {
    return null;
  }
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 4 * 1024 * 1024) {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        rejectPromise(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (total === 0) {
        resolvePromise({});
        return;
      }
      try {
        resolvePromise(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (err) {
        rejectPromise(new Error(`Invalid JSON body: ${err?.message || String(err)}`));
      }
    });
    req.on('error', rejectPromise);
  });
}

function serveStaticFileWithRange(req, res, filePath, { cacheControl = 'public, max-age=3600' } = {}) {
  const st = statSync(filePath);
  const total = st.size;
  const ext = extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const baseHeaders = {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheControl,
    'Access-Control-Allow-Origin': '*',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  };
  if (String(cacheControl).includes('no-store')) {
    baseHeaders.Pragma = 'no-cache';
    baseHeaders.Expires = '0';
  }

  if (req.method === 'HEAD') {
    res.writeHead(200, { ...baseHeaders, 'Content-Length': String(total) });
    res.end();
    return;
  }

  const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (!match) {
      res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }
    let start = match[1] ? Number.parseInt(match[1], 10) : 0;
    let end = match[2] ? Number.parseInt(match[2], 10) : total - 1;
    if (!match[1] && match[2]) {
      const suffix = Number.parseInt(match[2], 10);
      start = Math.max(0, total - suffix);
      end = total - 1;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || end < start) {
      res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }
    end = Math.min(end, total - 1);
    const chunkLen = end - start + 1;
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': String(chunkLen),
    });
    if (res._isInject) {
      res.end(readFileSync(filePath).subarray(start, end + 1));
    } else {
      createReadStream(filePath, { start, end }).pipe(res);
    }
    return;
  }

  res.writeHead(200, { ...baseHeaders, 'Content-Length': String(total) });
  if (res._isInject) {
    res.end(readFileSync(filePath));
  } else {
    createReadStream(filePath).pipe(res);
  }
}

function classifyActivation(capabilities = {}, runtime = {}) {
  const badges = new Set(Array.isArray(capabilities?.badges) ? capabilities.badges : []);
  const hostKinds = new Set(
    Array.isArray(capabilities?.hostEnhancementKind)
      ? capabilities.hostEnhancementKind.map((k) => String(k || '').toLowerCase())
      : [],
  );
  const reviewReasons = Array.isArray(capabilities?.reviewReasons)
    ? [...new Set(capabilities.reviewReasons.filter((r) => typeof r === 'string' && Object.hasOwn(REVIEW_REASON_LABELS, r)))].sort()
    : [];
  const installedDir = String(runtime?.installedDir || runtime?.dir || '').trim();
  const customizationUri = installedDir ? `customization://${installedDir}` : 'customization://<dir>';

  if (hostKinds.has('app-asar') || hostKinds.has('cdp') || badges.has('host-enhancement')) {
    return {
      level: 'host-restart',
      badgeZh: '🚀 需重启生效',
      badgeEn: '🚀 Restart Required',
      reasonZh: hostKinds.has('app-asar')
        ? `${ASAR_LABEL} 界面补丁需按插件文档执行补丁脚本后重启客户端生效。`
        : '宿主界面增强需重启 Antigravity 客户端生效。',
      reasonEn: 'Host UI enhancement requires restarting Antigravity to take effect.',
      ...(reviewReasons.length > 0 ? { needsHostReview: true, reviewReasons, customizationUri } : {}),
    };
  }
  if (reviewReasons.length > 0) {
    const labelsZh = formatReviewReasonList(reviewReasons, 'zh');
    const labelsEn = formatReviewReasonList(reviewReasons, 'en');
    return {
      level: 'needs-review',
      needsHostReview: true,
      reviewReasons,
      customizationUri,
      badgeZh: '🛡️ 待宿主审核启用',
      badgeEn: '🛡️ Needs Host Review',
      reasonZh: `该插件声明了 ${labelsZh}，Antigravity 会先将其保持等待审核配置状态；请前往 Plugins > Installed（${customizationUri}）完成确认并启用。`,
      reasonEn: `Declares ${labelsEn}; review and enable it in Plugins > Installed (${customizationUri}).`,
    };
  }
  if (
    badges.has('sidecar-ui') ||
    badges.has('scheduled-automation') ||
    badges.has('mcp-stdio') ||
    badges.has('mcp-remote') ||
    badges.has('lifecycle-hooks')
  ) {
    return {
      level: 'reload-pane',
      badgeZh: '🔄 需重开面板',
      badgeEn: '🔄 Reload Pane',
      reasonZh: '包含 Sidebar 侧边栏、定时自动化、MCP 工具服务或生命周期钩子，建议重开面板或刷新 MCP 服务。',
      reasonEn: 'Includes Sidebar panel, scheduled automation, MCP server, or lifecycle hooks.',
    };
  }
  if (badges.has('native-theme')) {
    return {
      level: 'instant',
      applyThemeGuide: true,
      badgeZh: '🎨 免重启 · 点击 Apply 应用主题',
      badgeEn: '🎨 Instant · Click Apply to Use Theme',
      reasonZh: '原生主题已就绪：请前往 Plugins > Installed 点击主题卡片上的 Apply（或到 Settings > Appearance > Preset 切换预设）。',
      reasonEn: 'Native theme ready: click Apply in Plugins > Installed or switch under Settings > Appearance > Preset.',
    };
  }
  return {
    level: 'instant',
    badgeZh: '⚡ 免重启 · 即刻生效',
    badgeEn: '⚡ Instant Activation',
    reasonZh: '纯声明式技能/规则，启停与安装即刻生效。',
    reasonEn: 'Pure declarative skill/rules; activates immediately.',
  };
}

function compareSemverSimple(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

function buildTailTrack2Plugins(tailDescriptors = []) {
  return tailDescriptors.map((entry, idx) => {
    const num = String(idx + 1).padStart(4, '0');
    const cats = Array.isArray(entry.categories) && entry.categories.length ? entry.categories : ['other'];
    const badges = Array.isArray(entry.badges) && entry.badges.length ? entry.badges : ['declarative-only'];
    const reviewReasons = Array.isArray(entry.reviewReasons) ? entry.reviewReasons : [];
    const hasNativeTheme = Boolean(entry.hasNativeTheme) || badges.includes('native-theme');
    const hasWallpapers = Boolean(entry.hasWallpapers);
    const slug = `community-ext-${num}`;
    const themesPreview = hasNativeTheme
      ? [
          {
            id: `theme-${num}`,
            label: `Community Palette #${num}`,
            mode: idx % 3 === 0 ? 'light' : 'dark',
            hasWallpapers,
            seeds:
              idx % 3 === 0
                ? { background: '#f4f7fc', foreground: '#0f172a', primary: '#4f46e5', card: '#ffffff' }
                : { background: '#0e1324', foreground: '#eef2ff', primary: '#7c8cff', card: '#182038' },
          },
        ]
      : [];

    return {
      id: `community__${slug}`,
      canonicalName: slug,
      scopedName: `community--${slug}`,
      forceScopedInstall: true,
      _track: 'unverified',
      displayName: hasNativeTheme ? `Community Theme #${num}` : `Community Extension #${num}`,
      description: {
        zh: `GitHub Topic 自动发现社区扩展 (${cats[0]})，支持命名空间隔离安装与静态安全预检。`,
        en: `Auto-discovered GitHub community extension (${cats[0]}) with scoped isolation and static safety preflight.`,
      },
      version: '1.0.0',
      gitTag: 'v1.0.0',
      commitSha: `c0de${num.repeat(4)}1234567890abcdef1234567890`.slice(0, 40),
      repository: {
        url: `https://github.com/antigravity-community/${slug}`,
        repositoryId: 1900000000 + idx,
        ownerId: 190000000,
        stars: 0,
        pluginRoot: '.',
      },
      distribution: {
        tarballUrl: `https://github.com/antigravity-community/${slug}/archive/v1.0.0.tar.gz`,
        sha256: `${num}a9f8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0`.slice(0, 64),
        sizeBytes: 38400,
        npmMirrorPkg: null,
        preservePaths: [],
      },
      media: {
        iconUrl: null,
        screenshots: [],
      },
      taxonomy: {
        categories: cats,
        tags: ['antigravity-plugin', cats[0]],
        platforms: ['win32', 'darwin', 'linux'],
      },
      capabilities: {
        badges,
        rulesEstimatedTokens: badges.includes('global-rules') ? 160 : 0,
        mcpServers: badges.includes('mcp-stdio') ? [`${slug}_mcp`] : [],
        mcpRemoteDomains: badges.includes('mcp-remote') ? ['mcp.example.dev'] : [],
        hookEvents: badges.includes('lifecycle-hooks') ? ['PostToolUse'] : [],
        hostEnhancementKind: badges.includes('host-enhancement') ? ['cdp'] : [],
        themesPreview,
        reviewReasons,
      },
      ranking: {
        score: 10,
      },
      updatedAt: '2026-12-20T08:00:00Z',
    };
  });
}

function buildHubSkinPayload(configOverrides = {}) {
  const cfg = {
    ...PRISM_V26_HOST_NATIVE_CONFIG,
    ...configOverrides,
    extractedAccent: {
      ...PRISM_V26_HOST_NATIVE_CONFIG.extractedAccent,
      ...(configOverrides.extractedAccent || {}),
    },
  };
  return {
    version: PRISM_VERSION,
    skinEnabled: cfg.skinEnabled !== false,
    config: cfg,
    activeItem: {
      id: 'ws-2876797752',
      title: '崩坏3周年庆（动态）',
      kind: 'image',
      source: 'workshop',
      sceneMode: '',
      schemeColor: '#7f9ae3',
      thumbUrl: '/media/honkai3-poster.png',
      mediaUrl: '/media/honkai3-poster.png',
    },
    mediaOrigin: '',
  };
}

/**
 * Build the 100% privacy-sanitized Antigravity v2.43 Hub HTML running REAL Wallpaper Prism v2.6.0
 * (`wallpaper-inject.js`) with all 5 verified coexistence & v2.43 DOM contracts.
 */
function buildSanitizedHubHtml({
  initialTheme = 'dark',
  mode = 'prism-v26',
  auxMode = 'file-viewer',
  frameMode = 'canvas',
  skinPayload,
  honkaiFramesMeta,
}) {
  const themeClass = initialTheme === 'light' ? 'light' : 'dark';
  const showFileViewer = auxMode === 'file-viewer';
  const showMarket = auxMode === 'market';
  const hideAux = auxMode === 'none' || auxMode === '0' || auxMode === 'false';

  const marketFrameSrc = `/market?theme=${themeClass}`;
  const auxSlotHtml = `
    <div class="split-gutter aux-gutter" id="hub-aux-gutter" style="${hideAux ? 'display:none' : ''}"></div>
    <aside class="hub-aux-pane" id="hub-aux-pane" data-testid="sidecar-iframe-slot" style="${hideAux ? 'display:none' : ''}">
      <div id="hub-file-viewer-wrap" class="hub-file-viewer" data-side-panel-body="true" style="${showFileViewer ? '' : 'display:none'}">
        <div class="fv-header" data-side-panel-strip="true">
          <div class="fv-title-row">
            <span class="fv-dot"></span>
            <strong>Enhanced File Viewer</strong>
            <span class="fv-pill">Antigravity v2.43 · Prism v${PRISM_VERSION}</span>
          </div>
          <input
            type="text"
            class="fv-filter-input"
            data-testid="file-tree-filter"
            value="themes/cosmic-night.json"
            aria-label="Filter files"
            readonly
          />
        </div>

        <div class="fv-scroll">
          <div class="fv-section-label">Table Viewer · /theme Palette Tokens</div>
          <div class="fv-table-wrap agy-table-viewer" data-testid="table-viewer" data-file-viewer="table">
            <table class="fv-table">
              <thead>
                <tr>
                  <th>Token</th>
                  <th>Host /theme</th>
                  <th>Prism Coexist</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><code>--sidebar</code></td>
                  <td><span class="tok-swatch" style="background:#141a2e"></span><code>#141a2e</code></td>
                  <td><span class="tok-ok">host-native 保留</span></td>
                </tr>
                <tr>
                  <td><code>--card</code></td>
                  <td><span class="tok-swatch" style="background:#1b2340"></span><code>#1b2340</code></td>
                  <td><span class="tok-ok">host-native 保留</span></td>
                </tr>
                <tr>
                  <td><code>--primary</code></td>
                  <td><span class="tok-swatch" style="background:#8b9dff"></span><code>#8b9dff</code></td>
                  <td><span class="tok-ok">host-native 保留</span></td>
                </tr>
                <tr>
                  <td><code>img[data-theme-wallpaper]</code></td>
                  <td><code>native layer</code></td>
                  <td><span class="tok-ok">无损自动退让</span></td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="fv-section-label">SVG Preview · Theme &amp; Surface Spec</div>
          <div class="fv-svg-wrap" data-testid="svg-preview" data-file-viewer="svg">
            <svg viewBox="0 0 360 88" width="100%" height="84" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Theme coexistence preview">
              <defs>
                <linearGradient id="fvGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stop-color="#4f46e5" stop-opacity="0.88" />
                  <stop offset="55%" stop-color="#7c3aed" stop-opacity="0.82" />
                  <stop offset="100%" stop-color="#06b6d4" stop-opacity="0.85" />
                </linearGradient>
              </defs>
              <rect x="2" y="2" width="356" height="84" rx="10" fill="#101628" stroke="rgba(139,157,255,0.35)" />
              <rect x="14" y="14" width="94" height="60" rx="8" fill="url(#fvGrad)" />
              <circle cx="42" cy="44" r="14" fill="#eef2ff" fill-opacity="0.9" />
              <circle cx="72" cy="44" r="14" fill="#38bdf8" fill-opacity="0.82" />
              <text x="122" y="34" fill="#eef2ff" font-size="12" font-weight="700" font-family="Segoe UI, sans-serif">Official /theme + Wallpaper Prism v${PRISM_VERSION}</text>
              <text x="122" y="53" fill="#9fb0d6" font-size="10.5" font-family="Segoe UI, sans-serif">colorScheme: host-native · zero token override</text>
              <rect x="122" y="61" width="66" height="14" rx="7" fill="rgba(52,211,153,0.18)" stroke="rgba(52,211,153,0.45)" />
              <text x="132" y="71.5" fill="#6ee7b7" font-size="9.5" font-weight="600" font-family="Segoe UI, sans-serif">Lossless</text>
            </svg>
          </div>

          <div class="fv-section-label">Diff View · themes/cosmic-night.json</div>
          <div class="fv-editor-card monaco-workbench">
            <div class="part editor">
              <div class="content">
                <div class="monaco-editor">
                  <div class="margin" aria-hidden="true">
                    <div class="diff-line-num">12</div>
                    <div class="diff-line-num is-add">+13</div>
                    <div class="diff-line-num is-add">+14</div>
                    <div class="diff-line-num">15</div>
                  </div>
                  <div class="view-lines">
                    <div class="diff-code-line">  "mode": "dark",</div>
                    <div class="diff-code-line is-add">  "colorScheme": "host-native",</div>
                    <div class="diff-code-line is-add">  "nativeWallpaperCoexist": true,</div>
                    <div class="diff-code-line">  "primary": "#8b9dff"</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <iframe
        id="hub-market-iframe"
        data-testid="sidecar-iframe"
        src="${marketFrameSrc}"
        title="AGY Market · 反重力插件市场"
        style="width:100%;height:100%;border:0;display:${showMarket ? 'block' : 'none'};border-radius:inherit;background:transparent;"
      ></iframe>
    </aside>
  `;

  const bootJson = JSON.stringify({
    mode,
    initialTheme: themeClass,
    skinPayload,
    honkaiFramesMeta,
    frameMode,
    auxMode,
    auxVisible: !hideAux,
  }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="zh-CN" class="${themeClass}" data-hub-mode="${mode}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Antigravity v2.43 — Wallpaper Prism v${PRISM_VERSION} × Official /theme</title>
  <style id="antigravity-native-tokens">
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      font-family: 'Noto Sans SC', 'Segoe UI', 'Microsoft YaHei UI', 'PingFang SC', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 13px;
      -webkit-font-smoothing: antialiased;
    }

    /* Official /theme custom palette tokens preserved intact when Prism uses colorScheme: 'host-native' */
    body.dark {
      --background: #0b0f1e;
      --body-background: #0b0f1e;
      --shell: #0b0f1e;
      --foreground: #edf2ff;
      --secondary-foreground: #c7d4f4;
      --muted-foreground: #93a4cc;
      --card: rgba(24, 32, 58, 0.78);
      --card-border: rgba(147, 173, 255, 0.18);
      --sidebar: rgba(18, 24, 46, 0.78);
      --sidebar-muted: rgba(237, 242, 255, 0.06);
      --sidebar-secondary: rgba(237, 242, 255, 0.09);
      --popover: rgba(20, 27, 50, 0.92);
      --border: rgba(147, 173, 255, 0.15);
      --primary: #8b9dff;
      --primary-foreground: #0d1226;
      --link: #7dd3fc;
      background-color: var(--background);
      color: var(--foreground);
    }

    body.light {
      --background: #eef2fa;
      --body-background: #eef2fa;
      --shell: #eef2fa;
      --foreground: #172038;
      --secondary-foreground: #33415c;
      --muted-foreground: #566582;
      --card: rgba(255, 255, 255, 0.86);
      --card-border: rgba(23, 32, 56, 0.11);
      --sidebar: rgba(236, 241, 251, 0.84);
      --sidebar-muted: rgba(23, 32, 56, 0.04);
      --sidebar-secondary: rgba(23, 32, 56, 0.07);
      --popover: rgba(255, 255, 255, 0.94);
      --border: rgba(23, 32, 56, 0.10);
      --primary: #4f46e5;
      --primary-foreground: #ffffff;
      --link: #0284c7;
      background-color: var(--background);
      color: var(--foreground);
    }

    #root, #root > div, #root > div > div {
      width: 100%;
      height: 100%;
      background-color: var(--background);
      position: relative;
    }

    /* Contract 1: Official /theme native wallpaper layer inside #root (non-destructively hidden by Prism when active) */
    #hub-native-theme-wallpaper {
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      pointer-events: none;
      z-index: 0;
      opacity: 0.45;
      transition: opacity 0.25s ease;
    }

    .bg-background { background-color: var(--background); }
    .bg-sidebar { background-color: var(--sidebar); }
    .bg-card { background-color: var(--card); border: 1px solid var(--card-border); }
    .bg-popover { background-color: var(--popover); }

    .agy-shell {
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      background-color: var(--shell);
    }

    [data-testid="title-menu-bar"] {
      height: 40px;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 14px;
      background-color: var(--sidebar);
      border-bottom: 1px solid var(--border);
      font-size: 12px;
      user-select: none;
    }

    .hub-title-left { display: flex; align-items: center; gap: 9px; font-weight: 600; letter-spacing: 0.01em; }
    .hub-logo-gem {
      width: 18px;
      height: 18px;
      border-radius: 5px;
      background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 52%, #38bdf8 100%);
      box-shadow: 0 0 12px rgba(99, 102, 241, 0.55);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      color: #fff;
    }
    .hub-badge {
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      background: rgba(139, 157, 255, 0.16);
      color: var(--primary);
      border: 1px solid rgba(139, 157, 255, 0.34);
    }
    .hub-top-right {
      display: flex;
      align-items: center;
      gap: 9px;
      font-size: 11.5px;
    }
    .hub-top-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      border-radius: 999px;
      background: rgba(237, 242, 255, 0.07);
      border: 1px solid var(--border);
      color: var(--foreground);
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    .hub-top-pill.is-market {
      background: linear-gradient(135deg, rgba(99, 102, 241, 0.28), rgba(56, 189, 248, 0.22));
      border-color: rgba(129, 140, 248, 0.52);
    }

    [data-testid="sidebar-split"] {
      display: flex;
      flex: 1;
      min-height: 0;
      width: 100%;
    }

    .agy-sidebar {
      width: 218px;
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      padding: 12px;
      gap: 14px;
      background-color: var(--sidebar);
    }

    .split-gutter {
      width: 1px;
      flex-shrink: 0;
      background-color: var(--border);
    }

    [data-testid="aux-pane-split"] {
      display: flex;
      flex: 1;
      min-width: 0;
      min-height: 0;
    }

    .hub-main-pane {
      position: relative;
      flex: 1;
      min-width: 0;
      min-height: 0;
      display: flex;
      flex-direction: column;
      background-color: var(--background);
    }

    [data-testid="conversation-view"] {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 18px 22px 112px;
      display: flex;
      flex-direction: column;
      gap: 13px;
    }

    .nav-section-label {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      opacity: 0.58;
      padding: 0 7px;
      margin-bottom: 5px;
    }
    .nav-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6.5px 10px;
      border-radius: 8px;
      font-size: 12px;
      opacity: 0.88;
      margin-bottom: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .nav-item.active {
      background: rgba(139, 157, 255, 0.16);
      border: 1px solid rgba(139, 157, 255, 0.34);
      opacity: 1;
      font-weight: 600;
    }
    .dot-online {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #34d399;
      box-shadow: 0 0 8px rgba(52, 211, 153, 0.72);
      flex-shrink: 0;
    }

    .msg-user {
      align-self: flex-end;
      max-width: 82%;
      padding: 10px 15px;
      border-radius: 12px;
      line-height: 1.55;
      font-size: 12.8px;
    }
    .msg-agent {
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-width: 96%;
      line-height: 1.58;
      font-size: 12.8px;
    }
    .msg-agent-head {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
      font-size: 12.5px;
    }
    .agent-pill {
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 600;
      background: rgba(99, 102, 241, 0.20);
      color: #c7d2fe;
      border: 1px solid rgba(129, 140, 248, 0.38);
    }

    [data-testid="background-task-command"] {
      padding: 12px 15px;
      border-radius: 11px;
      background-color: rgba(14, 19, 34, 0.86);
      border: 1px solid rgba(139, 157, 255, 0.22);
      font-family: 'Cascadia Code', 'JetBrains Mono', Consolas, monospace;
      font-size: 11.5px;
      line-height: 1.66;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.32);
    }
    .term-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 10.5px;
      color: #9aa5b8;
      margin-bottom: 6px;
      padding-bottom: 5px;
      border-bottom: 1px solid rgba(236, 239, 244, 0.08);
    }
    .term-cmd { color: #eceff4; font-weight: 600; }
    .term-prompt { color: #88c0d0; margin-right: 6px; }
    .term-ok { color: #34d399; font-weight: 700; margin-right: 5px; }
    .term-info { color: #38bdf8; font-weight: 700; margin-right: 5px; }
    .term-dim { color: #cbd5e1; }

    /* Contract 3: Floating overlay with .surface-glass (matches Prism L790 whitelist) */
    .prism-coexist-popover {
      position: absolute;
      top: auto;
      bottom: 108px;
      right: 20px;
      z-index: 20;
      width: 312px;
      padding: 11px 14px;
      border-radius: 12px;
      border: 1px solid rgba(139, 157, 255, 0.34);
      background-color: var(--popover);
      box-shadow: 0 14px 32px rgba(5, 8, 20, 0.42);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .popover-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11.5px;
      font-weight: 700;
    }
    .popover-chip {
      padding: 1.5px 7px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 700;
      background: rgba(52, 211, 153, 0.16);
      color: #6ee7b7;
      border: 1px solid rgba(52, 211, 153, 0.36);
    }
    .popover-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11px;
      color: var(--secondary-foreground);
    }
    .popover-row code {
      font-family: 'Cascadia Code', 'JetBrains Mono', Consolas, monospace;
      font-size: 10.5px;
      color: var(--primary);
    }

    /* Contract 5: Floating Composer (.agy-floating-composer-pill.surface-composer > .surface-composer-card) */
    .floating-composer-wrap {
      position: absolute;
      left: 20px;
      right: 20px;
      bottom: 14px;
      z-index: 15;
    }
    .agy-floating-composer-pill.surface-composer {
      border-radius: 16px;
      padding: 2px;
      background-color: var(--card);
      border: 1px solid var(--card-border);
      box-shadow: 0 12px 28px rgba(4, 8, 22, 0.40);
    }
    .agy-floating-composer-pill.surface-composer > .surface-composer-card {
      position: relative;
      padding: 9px 14px 8px;
      border-radius: 14px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    #hub-composer-input {
      width: 100%;
      min-height: 24px;
      resize: none;
      border: none;
      outline: none;
      background: transparent;
      color: inherit;
      font-family: inherit;
      font-size: 12.5px;
    }
    .agy-composer-footer {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 11px;
      opacity: 0.92;
    }
    .footer-chip {
      padding: 2px 9px;
      border-radius: 999px;
      background: rgba(237, 242, 255, 0.08);
      border: 1px solid var(--border);
    }

    /* Contract 4: Right Panel Enhanced File Viewer ([data-side-panel-body]) */
    .hub-aux-pane {
      width: 470px;
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      background-color: var(--sidebar);
      overflow: hidden;
    }
    .hub-file-viewer {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
    }
    .fv-header {
      padding: 10px 13px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      border-bottom: 1px solid var(--border);
    }
    .fv-title-row {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 12px;
    }
    .fv-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #8b9dff;
      box-shadow: 0 0 8px rgba(139, 157, 255, 0.8);
    }
    .fv-pill {
      margin-left: auto;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 600;
      background: rgba(139, 157, 255, 0.14);
      border: 1px solid rgba(139, 157, 255, 0.30);
      color: var(--primary);
    }
    .fv-filter-input {
      width: 100%;
      padding: 6px 10px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: rgba(15, 22, 42, 0.48);
      color: var(--foreground);
      font-family: 'Cascadia Code', 'JetBrains Mono', Consolas, monospace;
      font-size: 11px;
      outline: none;
    }
    .fv-scroll {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 11px 13px 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .fv-section-label {
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted-foreground);
    }
    .fv-table-wrap {
      padding: 8px 10px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background-color: var(--card);
    }
    .fv-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    .fv-table th, .fv-table td {
      text-align: left;
      padding: 4.5px 6px;
      border-bottom: 1px solid rgba(147, 173, 255, 0.10);
    }
    .fv-table th { color: var(--muted-foreground); font-weight: 600; }
    .fv-table tr:last-child td { border-bottom: none; }
    .tok-swatch {
      display: inline-block;
      width: 9px;
      height: 9px;
      border-radius: 3px;
      margin-right: 5px;
      vertical-align: middle;
      border: 1px solid rgba(255, 255, 255, 0.3);
    }
    .tok-ok {
      color: #6ee7b7;
      font-weight: 600;
      font-size: 10.5px;
    }
    .fv-svg-wrap {
      padding: 6px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: rgba(15, 22, 42, 0.72);
    }
    .fv-editor-card {
      border-radius: 10px;
      border: 1px solid var(--border);
      overflow: hidden;
    }
    .fv-editor-card .part.editor > .content {
      padding: 8px 10px;
    }
    .fv-editor-card .monaco-editor {
      display: flex;
      gap: 10px;
      font-family: 'Cascadia Code', 'JetBrains Mono', Consolas, monospace;
      font-size: 11px;
      line-height: 1.65;
    }
    .fv-editor-card .monaco-editor .margin {
      width: 34px;
      flex-shrink: 0;
      text-align: right;
      color: var(--muted-foreground);
      user-select: none;
    }
    .diff-line-num.is-add {
      color: #6ee7b7;
      background: var(--editor-diff-inserted-gutter-background, rgba(46, 160, 67, 0.32));
      border-radius: 3px;
      padding-right: 3px;
    }
    .fv-editor-card .view-lines {
      flex: 1;
      min-width: 0;
    }
    .diff-code-line {
      padding: 0 6px;
      border-radius: 3px;
      white-space: pre;
    }
    .diff-code-line.is-add {
      background: var(--editor-diff-inserted-line-background, rgba(46, 160, 67, 0.22));
      color: #d1fae5;
    }

    #agy-showcase-frame-canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 1;
      display: none;
    }
  </style>
</head>
<body class="${themeClass}">
  <div id="root">
    <!-- Contract 1: Official /theme native wallpaper <img> inside #root -->
    <img
      id="hub-native-theme-wallpaper"
      data-theme-wallpaper
      src="/assets/showcase/honkai3-poster.png"
      alt=""
      aria-hidden="true"
    />
    <div>
      <div>
        <div class="agy-shell bg-background">
          <header data-testid="title-menu-bar">
            <div class="hub-title-left">
              <span class="hub-logo-gem">◆</span>
              <span>Antigravity v2.43</span>
              <span style="opacity:0.4">/</span>
              <span>agy-market-demo</span>
              <span class="hub-badge">Official /theme · host-native</span>
            </div>
            <div class="hub-top-right">
              <span class="hub-top-pill" id="hub-plugins-menu-btn">Plugins (Customizations)</span>
              <span class="hub-top-pill is-market" id="hub-market-top-pill">Wallpaper Prism v${PRISM_VERSION}</span>
            </div>
          </header>

          <div data-testid="sidebar-split">
            <aside class="agy-sidebar bg-sidebar">
              <div>
                <div class="nav-section-label">Workspaces</div>
                <div class="nav-item active">
                  <span>agy-market-demo</span>
                  <span class="dot-online"></span>
                </div>
                <div class="nav-item"><span>theme-gallery-lab</span></div>
              </div>
              <div>
                <div class="nav-section-label">Conversations</div>
                <div class="nav-item active" data-testid="conversation-row-sidebar"><span>官方 /theme × Prism 共存</span></div>
                <div class="nav-item" data-testid="conversation-row-sidebar"><span>检查 AGY Market v${PLUGIN_VERSION}</span></div>
              </div>
              <div style="margin-top:auto">
                <div class="nav-section-label">Plugins</div>
                <div class="nav-item active"><span>AGY Market</span><span style="font-size:10.5px;opacity:0.78">v${PLUGIN_VERSION}</span></div>
                <div class="nav-item active"><span>Wallpaper Prism</span><span style="font-size:10.5px;opacity:0.78">v${PRISM_VERSION}</span></div>
                <div class="nav-item"><span>Cosmic Horizons</span><span style="font-size:10.5px;opacity:0.75">/theme</span></div>
              </div>
            </aside>

            <div class="split-gutter" title="Resize Sidebar"></div>

            <div style="display:flex;flex:1;min-width:0;min-height:0">
              <div data-testid="aux-pane-split">
                <main class="hub-main-pane">
                  <!-- Contract 3: Floating .surface-glass overlay matching Prism L790 whitelist -->
                  <div class="agy-popover surface-glass prism-coexist-popover" role="dialog" aria-label="Wallpaper Prism Coexistence" data-testid="prism-coexist-popover">
                    <div class="popover-head">
                      <span>Wallpaper Prism v${PRISM_VERSION}</span>
                      <span class="popover-chip">无损共存</span>
                    </div>
                    <div class="popover-row">
                      <span>配色策略</span>
                      <code>colorScheme: host-native</code>
                    </div>
                    <div class="popover-row">
                      <span>原生壁纸层</span>
                      <code id="hub-coexist-attr">data-agy-prism-native-wall="1"</code>
                    </div>
                  </div>

                  <section data-testid="conversation-view">
                    <div class="msg-user bg-card">
                      已启用 <strong>Cosmic Horizons</strong> 原生 <code>/theme</code>，再开启 <strong>Wallpaper Prism v${PRISM_VERSION}</strong> 动态壁纸会不会覆盖配色？
                    </div>

                    <div class="msg-agent">
                      <div class="msg-agent-head">
                        <span>Antigravity</span>
                        <span class="agent-pill">host-native · v${PRISM_VERSION}</span>
                      </div>
                      <div>
                        Prism v${PRISM_VERSION} 会自动识别官方 <code>/theme</code> 壁纸层并无损退让，同时继承宿主主题配色变量；右侧 Enhanced File Viewer 与底部 Floating Composer 保持高对比通透可读。
                      </div>

                      <div id="hub-terminal" data-testid="background-task-command">
                        <div class="term-head">
                          <span>Terminal · ~/.gemini/config/plugins</span>
                          <span style="color:#34d399">exit 0 · 2.1s</span>
                        </div>
                        <div class="xterm">
                          <div class="xterm-viewport">
                            <div class="xterm-rows">
                              <div class="term-cmd"><span class="term-prompt">$</span>${INSTALL_CMD}</div>
                              <div class="term-dim"><span class="term-info">→</span>Fetching release manifest azwosile/agy-market v${PLUGIN_VERSION}…</div>
                              <div class="term-dim"><span class="term-ok">✓</span>SHA-256 verified · Installed ~/.gemini/config/plugins/agy-market (v${PLUGIN_VERSION})</div>
                              <div class="term-dim"><span class="term-ok">✓</span>Sidebar panel ready · sidecar://agy-market/market_pane/</div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>

                  <!-- Contract 5: Floating Composer (.agy-floating-composer-pill.surface-composer > .surface-composer-card) -->
                  <div class="floating-composer-wrap">
                    <div class="agy-floating-composer-pill surface-composer" data-floating-composer="true">
                      <div class="surface-composer-card agy-composer" data-testid="agent-input-box">
                        <textarea id="hub-composer-input" placeholder="Floating Composer · 悬浮输入框与官方 /theme 无损共存…"></textarea>
                        <div class="agy-composer-footer">
                          <span class="footer-chip">agy-market-demo</span>
                          <span class="footer-chip">/theme + Prism v${PRISM_VERSION}</span>
                          <span style="margin-left:auto;opacity:0.76;font-size:11px">host-native · Zero Override</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </main>

                ${auxSlotHtml}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <script>
    window.__AGY_PRISM_ALLOW_SUBFRAME__ = true;
    window.__SHOWCASE_BOOT__ = ${bootJson};
    window.__AGY_PRISM_BOOT_PAYLOAD__ = window.__SHOWCASE_BOOT__.skinPayload;

    window.__agyPrismCall = function(reqJson) {
      var parsed;
      try {
        parsed = typeof reqJson === 'string' ? JSON.parse(reqJson) : (reqJson || {});
      } catch (_) {
        return Promise.resolve(null);
      }
      return fetch('/api/rpc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      })
        .then(function(r) { return r.json(); })
        .then(function(resp) {
          var result = resp && resp.result !== undefined ? resp.result : resp;
          if (parsed && parsed.id && window.__agyPrism && window.__agyPrism.receive) {
            try { window.__agyPrism.receive({ id: parsed.id, ok: resp && resp.ok !== false, result: result }); } catch (_) {}
          }
          return result;
        })
        .catch(function() { return null; });
    };
  </script>
  <script src="/host/wallpaper-inject.js"></script>
  <script>
    (function bootShowcaseHubBridge() {
      var boot = window.__SHOWCASE_BOOT__ || {};
      var currentPayload = boot.skinPayload || null;
      var currentTheme = boot.initialTheme === 'light' ? 'light' : 'dark';
      var framesMeta = boot.honkaiFramesMeta || { frameCount: 721, fps: 60, urlPrefix: '/media/honkai3-frames/' };
      var frameImgCache = new Map();
      var activeCanvasFrameUrl = '';

      function applyPayloadNow(payload) {
        if (!payload) return;
        currentPayload = payload;
        if (window.__agyPrism && typeof window.__agyPrism.applyPayload === 'function') {
          window.__agyPrism.applyPayload(payload);
        }
        pushThemeToMarketIframe();
      }

      // Unlocked light-mode propagation: NEVER leak dark CSS variables when theme is 'light' or colorScheme is 'host-native'
      function pushThemeToMarketIframe() {
        var iframe = document.getElementById('hub-market-iframe');
        if (!iframe || !iframe.contentWindow) return;
        var cfg = (currentPayload && currentPayload.config) || {};
        var isLight = currentTheme === 'light' || cfg.themeMode === 'light';
        var isHostNative = cfg.colorScheme === 'host-native';
        try {
          if (isLight) {
            iframe.contentWindow.postMessage({
              type: 'theme-change',
              prismSync: true,
              payload: {
                theme: 'light',
                themeType: 'light',
                colorScheme: cfg.colorScheme || 'host-native',
                cssVariables: null,
              },
            }, '*');
          } else {
            iframe.contentWindow.postMessage({
              type: 'theme-change',
              prismSync: true,
              payload: {
                theme: 'dark',
                themeType: 'dark',
                colorScheme: cfg.colorScheme || 'host-native',
                cssVariables: isHostNative
                  ? null
                  : {
                      '--color-background-primary': '#242933',
                      '--color-background-secondary': '#2e3440',
                      '--color-text-primary': '#ECEFF4',
                      '--color-text-secondary': '#9AA5B8',
                      '--background': '#2e3440',
                      '--sidebar': '#242933',
                      '--card': '#3b4252',
                      '--foreground': '#ECEFF4',
                      '--accent': '#88C0D0',
                    },
              },
            }, '*');
          }
        } catch (_) {}
      }

      var marketIframe = document.getElementById('hub-market-iframe');
      if (marketIframe) {
        marketIframe.addEventListener('load', pushThemeToMarketIframe);
      }

      if (currentPayload) {
        applyPayloadNow(currentPayload);
      }

      function loadCachedImage(url) {
        if (frameImgCache.has(url)) return Promise.resolve(frameImgCache.get(url));
        return new Promise(function(resolvePromise) {
          var img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = function() {
            if (frameImgCache.size >= 6) {
              var oldest = frameImgCache.keys().next().value;
              var oldImg = frameImgCache.get(oldest);
              frameImgCache.delete(oldest);
              if (oldImg) {
                oldImg.onload = null;
                oldImg.onerror = null;
                oldImg.src = '';
              }
            }
            frameImgCache.set(url, img);
            resolvePromise(img);
          };
          img.onerror = function() { resolvePromise(null); };
          img.src = url;
        });
      }

      function ensureStageFrameCanvas() {
        var stage = document.getElementById('agy-prism-stage');
        if (!stage) return null;
        var cvs = document.getElementById('agy-showcase-frame-canvas');
        if (!cvs) {
          cvs = document.createElement('canvas');
          cvs.id = 'agy-showcase-frame-canvas';
          var scrim = stage.querySelector('.agy-prism-scrim');
          if (scrim) stage.insertBefore(cvs, scrim);
          else stage.appendChild(cvs);
        }
        var mediaWrap = stage.querySelector('.agy-prism-media-wrap');
        if (mediaWrap) {
          var cs = getComputedStyle(mediaWrap);
          cvs.style.opacity = cs.opacity || '1';
          cvs.style.filter = cs.filter || 'none';
          cvs.style.transform = cs.transform || 'none';
        }
        return cvs;
      }

      function setVideoFrame(frameIdxOrUrl) {
        var url = '';
        if (typeof frameIdxOrUrl === 'string' && frameIdxOrUrl.includes('/')) {
          url = frameIdxOrUrl;
        } else {
          var count = Math.max(1, Number(framesMeta.frameCount || 721));
          var idx = ((Math.floor(Number(frameIdxOrUrl) || 0) % count) + count) % count;
          url = (framesMeta.urlPrefix || '/media/honkai3-frames/') + String(idx).padStart(4, '0') + '.jpg';
        }
        activeCanvasFrameUrl = url;
        var skinOn = !currentPayload || currentPayload.skinEnabled !== false;
        var cvs = ensureStageFrameCanvas();
        if (!cvs) return Promise.resolve(false);
        if (!skinOn) {
          cvs.style.display = 'none';
          return Promise.resolve(true);
        }
        return loadCachedImage(url).then(function(img) {
          if (!img) return false;
          var cw = Math.max(2, window.innerWidth || 1640);
          var ch = Math.max(2, window.innerHeight || 840);
          if (cvs.width !== cw || cvs.height !== ch) {
            cvs.width = cw;
            cvs.height = ch;
          }
          var ctx = cvs.getContext('2d');
          if (!ctx) return false;
          var scale = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
          var dw = img.naturalWidth * scale;
          var dh = img.naturalHeight * scale;
          ctx.drawImage(img, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
          cvs.style.display = 'block';
          return true;
        });
      }

      function setRightPanel(mode) {
        var pane = document.getElementById('hub-aux-pane');
        var gutter = document.getElementById('hub-aux-gutter');
        var fv = document.getElementById('hub-file-viewer-wrap');
        var mf = document.getElementById('hub-market-iframe');
        if (mode === 'none') {
          if (pane) pane.style.display = 'none';
          if (gutter) gutter.style.display = 'none';
          return;
        }
        if (pane) pane.style.display = '';
        if (gutter) gutter.style.display = '';
        if (fv) fv.style.display = mode === 'market' ? 'none' : '';
        if (mf) mf.style.display = mode === 'market' ? 'block' : 'none';
        if (mode === 'market') pushThemeToMarketIframe();
      }

      function setAuxVisible(visible) {
        setRightPanel(visible ? (boot.auxMode === 'market' ? 'market' : 'file-viewer') : 'none');
      }

      function setTheme(theme) {
        currentTheme = String(theme || '').toLowerCase() === 'light' ? 'light' : 'dark';
        document.documentElement.classList.remove('dark', 'light');
        document.documentElement.classList.add(currentTheme);
        document.body.classList.remove('dark', 'light');
        document.body.classList.add(currentTheme);
        var next = Object.assign({}, currentPayload, {
          config: Object.assign({}, currentPayload && currentPayload.config ? currentPayload.config : {}, {
            themeMode: currentTheme,
          }),
        });
        applyPayloadNow(next);
      }

      function setParallax(dxPx, dyPx) {
        var stage = document.getElementById('agy-prism-stage');
        if (!stage) return;
        var tx = Number(dxPx) || 0;
        var ty = Number(dyPx) || 0;
        var tr = 'translate3d(' + tx.toFixed(2) + 'px, ' + ty.toFixed(2) + 'px, 0) scale(1.08)';
        var mediaWrap = stage.querySelector('.agy-prism-media-wrap');
        if (mediaWrap) mediaWrap.style.transform = tr;
        var cvs = document.getElementById('agy-showcase-frame-canvas');
        if (cvs) cvs.style.transform = tr;
      }

      window.__showcaseHub = {
        setAuxVisible: setAuxVisible,
        setRightPanel: setRightPanel,
        setTheme: setTheme,
        setSkinEnabled: function(enabled) {
          var next = Object.assign({}, currentPayload, {
            skinEnabled: Boolean(enabled),
            config: Object.assign({}, currentPayload && currentPayload.config ? currentPayload.config : {}, {
              skinEnabled: Boolean(enabled),
            }),
          });
          applyPayloadNow(next);
          var cvs = document.getElementById('agy-showcase-frame-canvas');
          if (cvs) cvs.style.display = enabled && activeCanvasFrameUrl ? 'block' : 'none';
          return Promise.resolve(next);
        },
        applyConfig: function(patch) {
          return fetch('/api/config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ patch: patch || {} }),
          }).then(function(r) { return r.json(); }).then(function(d) {
            if (d && d.skinPayload) applyPayloadNow(d.skinPayload);
            return d;
          });
        },
        setVideoFrame: setVideoFrame,
        setParallax: setParallax,
        getMarketWindow: function() {
          var f = document.getElementById('hub-market-iframe');
          return f ? f.contentWindow : null;
        },
        getState: function() {
          var nativeWall = document.getElementById('hub-native-theme-wallpaper');
          return {
            payload: currentPayload,
            theme: currentTheme,
            nativeWallAttr: nativeWall ? nativeWall.getAttribute('data-agy-prism-native-wall') : null,
          };
        },
      };

      window.addEventListener('message', function(ev) {
        var msg = ev.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'showcase-frame') {
          setVideoFrame(msg.frameUrl || msg.frameIdx);
        } else if (msg.type === 'showcase-cmd' && msg.cmd && typeof window.__showcaseHub[msg.cmd] === 'function') {
          window.__showcaseHub[msg.cmd].apply(window.__showcaseHub, Array.isArray(msg.args) ? msg.args : []);
        }
      });

      if (boot.frameMode === 'canvas') {
        setVideoFrame(0);
      }
    })();
  </script>
</body>
</html>`;
}

export async function createShowcaseServer(opts = {}) {
  const snapshot = loadCatalogSnapshot();
  const verifiedPlugins = Array.isArray(snapshot.verifiedPlugins) ? snapshot.verifiedPlugins : [];
  const curatedTrack2Plugins = Array.isArray(snapshot.curatedTrack2Plugins) ? snapshot.curatedTrack2Plugins : [];
  const tailTrack2Plugins = buildTailTrack2Plugins(snapshot.track2TailCategories || []);
  const readmesZh = snapshot.readmesZh || {};
  const readmesEn = snapshot.readmesEn || {};
  const catalogMeta = snapshot.meta || {};

  const allCatalogPluginsMap = new Map();
  for (const p of [...verifiedPlugins, ...curatedTrack2Plugins, ...tailTrack2Plugins]) {
    allCatalogPluginsMap.set(p.id, p);
  }

  let hubConfig = structuredClone(PRISM_V26_HOST_NATIVE_CONFIG);
  let prefs = null;
  let installedList = [];
  let pendingUpdates = [];
  let inspectedStore = new Map();
  let pinnedIds = [];

  function buildInitialInstalled() {
    const marketCat = allCatalogPluginsMap.get('azwosile__agy-market');
    const prismCat = allCatalogPluginsMap.get('azwosile__agy-wallpaper-prism');
    const agentTeamCat = allCatalogPluginsMap.get('rein1t__agy-agent-team');

    return [
      {
        dir: 'agy-market',
        name: 'agy-market',
        displayName: marketCat?.displayName || PLUGIN_DISPLAY_NAME,
        description: marketCat?.description?.zh || 'Google Antigravity 社区可视化插件市场侧边栏。',
        version: PLUGIN_VERSION,
        scope: 'global',
        enabled: true,
        parkedByMarket: false,
        hostDisabled: false,
        canToggle: false,
        toggleDisabledReason: 'self',
        canUninstall: false,
        uninstallDisabledReason: 'self',
        repositoryUrl: 'https://github.com/azwosile/agy-market',
        customizationUri: CUSTOMIZATION_URI,
        sidecarPane: {
          uri: SIDECAR_URI,
          sidecarFolder: 'market_pane',
          viewPath: '/',
          title: 'AGY Market',
        },
        capabilities: marketCat?.capabilities || { badges: ['sidecar-ui', 'host-enhancement'], hostEnhancementKind: ['cdp'] },
        activation: classifyActivation(marketCat?.capabilities, { dir: 'agy-market' }),
        receipt: {
          id: 'azwosile__agy-market',
          track: 'verified',
          installedVersion: PLUGIN_VERSION,
          repositoryUrl: 'https://github.com/azwosile/agy-market',
          sha256: marketCat?.distribution?.sha256 || '',
          gitTag: `v${PLUGIN_VERSION}`,
          commitSha: marketCat?.commitSha || '',
          pluginRoot: '.',
        },
      },
      {
        dir: 'agy-wallpaper-prism',
        name: 'agy-wallpaper-prism',
        displayName: prismCat?.displayName || 'Wallpaper Prism',
        description: prismCat?.description?.zh || 'Antigravity 极光毛玻璃皮肤与动态壁纸引擎，与官方 /theme 无损共存。',
        version: PRISM_VERSION,
        scope: 'global',
        enabled: true,
        parkedByMarket: false,
        hostDisabled: false,
        canToggle: true,
        toggleDisabledReason: '',
        canUninstall: true,
        uninstallDisabledReason: '',
        repositoryUrl: 'https://github.com/azwosile/agy-wallpaper-prism',
        customizationUri: 'customization://agy-wallpaper-prism',
        sidecarPane: {
          uri: 'sidecar://agy-wallpaper-prism/prism_studio/',
          sidecarFolder: 'prism_studio',
          viewPath: '/',
          title: 'Wallpaper Prism',
        },
        capabilities: prismCat?.capabilities || { badges: ['sidecar-ui', 'host-enhancement'], hostEnhancementKind: ['cdp'] },
        activation: classifyActivation(prismCat?.capabilities, { dir: 'agy-wallpaper-prism' }),
        receipt: {
          id: 'azwosile__agy-wallpaper-prism',
          track: 'verified',
          installedVersion: PRISM_VERSION,
          repositoryUrl: 'https://github.com/azwosile/agy-wallpaper-prism',
          sha256: prismCat?.distribution?.sha256 || '',
          gitTag: `v${PRISM_VERSION}`,
          commitSha: prismCat?.commitSha || '',
          pluginRoot: '.',
        },
      },
      {
        dir: 'agy-agent-team',
        name: 'agy-agent-team',
        displayName: agentTeamCat?.displayName || 'Agent Team',
        description: agentTeamCat?.description?.zh || '带交互面板的 MCP 应用界面与协作代理插件。',
        version: agentTeamCat?.version || '1.4.0',
        scope: 'global',
        enabled: true,
        parkedByMarket: false,
        hostDisabled: false,
        canToggle: true,
        toggleDisabledReason: '',
        canUninstall: true,
        uninstallDisabledReason: '',
        repositoryUrl: agentTeamCat?.repository?.url || 'https://github.com/rein1t/agy-agent-team',
        customizationUri: 'customization://agy-agent-team',
        sidecarPane: {
          uri: 'sidecar://agy-agent-team/pane/',
          sidecarFolder: 'pane',
          viewPath: '/',
          title: 'Agent Team',
        },
        capabilities: agentTeamCat?.capabilities || {
          badges: ['sidecar-ui', 'mcp-stdio', 'mcp-app', 'lifecycle-hooks'],
          reviewReasons: ['local-hooks'],
        },
        activation: classifyActivation(agentTeamCat?.capabilities, { dir: 'agy-agent-team' }),
        receipt: {
          id: 'rein1t__agy-agent-team',
          track: 'verified',
          installedVersion: agentTeamCat?.version || '1.4.0',
          repositoryUrl: agentTeamCat?.repository?.url || 'https://github.com/rein1t/agy-agent-team',
          sha256: agentTeamCat?.distribution?.sha256 || '',
          gitTag: agentTeamCat?.gitTag || 'v1.4.0',
          commitSha: agentTeamCat?.commitSha || '',
          pluginRoot: '.',
        },
      },
      // Global third-party plugin matching 1 of Antigravity's 176 official reserved slugs (`context7`)
      {
        dir: 'context7',
        name: 'context7',
        displayName: 'context7 (Community Copy)',
        description: '本地以非命名空间目录安装的第三方文档查询插件，用于演示 176 官方保留名防撞与一键隔离。',
        version: '1.0.4',
        scope: 'global',
        enabled: true,
        parkedByMarket: false,
        hostDisabled: false,
        canToggle: true,
        toggleDisabledReason: '',
        canUninstall: true,
        uninstallDisabledReason: '',
        repositoryUrl: 'https://github.com/antigravity-community/context7-docs',
        customizationUri: 'customization://context7',
        sidecarPane: null,
        capabilities: {
          badges: ['mcp-stdio'],
          mcpServers: ['context7_docs'],
          reviewReasons: [],
        },
        activation: classifyActivation({ badges: ['mcp-stdio'] }, { dir: 'context7' }),
        receipt: null,
      },
      // Workspace-scoped plugin (`.agents/plugins/workspace-repo-rules`) for Workspace Trust UI
      {
        dir: 'workspace-repo-rules',
        name: 'workspace-repo-rules',
        displayName: 'Workspace Repo Rules',
        description: '当前工作区 .agents/plugins/ 下的项目规范插件；在 Antigravity v2.43+ 受限模式（Workspace Trust）下暂停运行。',
        version: '0.9.2',
        scope: 'workspace',
        enabled: true,
        parkedByMarket: false,
        hostDisabled: false,
        canToggle: false,
        toggleDisabledReason: 'workspace',
        canUninstall: false,
        uninstallDisabledReason: 'workspace',
        repositoryUrl: '',
        customizationUri: 'customization://workspace-repo-rules',
        sidecarPane: null,
        capabilities: {
          badges: ['declarative-only', 'global-rules'],
          rulesEstimatedTokens: 180,
          reviewReasons: [],
        },
        activation: classifyActivation({ badges: ['declarative-only', 'global-rules'] }, { dir: 'workspace-repo-rules' }),
        receipt: null,
      },
    ];
  }

  function buildInitialPendingUpdates() {
    return [
      {
        id: 'azwosile__agy-market',
        dir: 'agy-market',
        displayName: PLUGIN_DISPLAY_NAME,
        installedVersion: '2.3.0',
        latestVersion: PLUGIN_VERSION,
        source: 'catalog',
        updateChannel: 'catalog',
        targetRef: `v${PLUGIN_VERSION}`,
        updateKind: 'semver',
        repositoryUrl: 'https://github.com/azwosile/agy-market',
        releaseUrl: `https://github.com/azwosile/agy-market/releases/tag/v${PLUGIN_VERSION}`,
        changelog: '### v2.3.1\n- 审核提示全面中文化（含 `local-hooks`）\n- 双端接入 176 官方保留名防撞库与宽屏 124px 悬浮框避让',
        escalation: null,
        installable: true,
        isSelf: true,
      },
    ];
  }

  function resetState() {
    hubConfig = structuredClone(PRISM_V26_HOST_NATIVE_CONFIG);
    prefs = {
      schemaVersion: 2,
      locale: 'zh',
      enableExperimentalTrack2: true, // Aligned with AGY Market v2.3.1 default
      networkMode: 'auto',
      primaryCatalogUrl: 'https://azwosile.github.io/agy-market-catalog',
      githubReleaseMirrorPrefix: '',
      hasGithubToken: false,
      customFeeds: [],
      favorites: [
        'orangeorcadraws__gemini-chan-theme',
        'javamercy__antigravity-themes',
        'azwosile__agy-wallpaper-prism',
      ],
      ignoredConflictIds: [],
    };
    installedList = buildInitialInstalled();
    pendingUpdates = buildInitialPendingUpdates();
    inspectedStore = new Map();
    pinnedIds = [];
  }

  resetState();

  function getActiveCatalogPlugins() {
    if (prefs.enableExperimentalTrack2) {
      return [...verifiedPlugins, ...curatedTrack2Plugins, ...tailTrack2Plugins];
    }
    return [...verifiedPlugins];
  }

  function buildConflictsReport() {
    const ignoredSet = new Set(Array.isArray(prefs.ignoredConflictIds) ? prefs.ignoredConflictIds : []);
    const rawItems = [];

    const collidingCopy = installedList.find((p) => p.dir === 'context7' && p.scope === 'global' && p.enabled);
    if (collidingCopy) {
      rawItems.push({
        id: 'official-slug-collision:global:context7',
        type: 'official-slug-collision',
        severity: 'warning',
        officialSlug: 'context7',
        titleZh: '插件 "context7" 命中官方 Marketplace 保留名 "context7"',
        titleEn: 'Plugin "context7" matches official Marketplace slug "context7"',
        summaryZh: '"context7" 属于 Antigravity 官方/合作插件市场保留标识（共 176 项），同名第三方插件可能与官方插件冲突或相互遮蔽。',
        summaryEn: '"context7" is reserved by Antigravity\'s official/partner Plugin Marketplace (176 reserved slugs); a third-party copy may shadow the official plugin.',
        detailZh: '建议通过一键「隔离重命名」迁移至命名空间目录 "community--context7"，避免后续安装官方 "context7" 插件时发生覆盖。',
        detailEn: 'Use "Isolate & rename" to move this copy to scoped directory "community--context7" so it coexists safely with the official plugin.',
        winner: null,
        shadowed: [],
        affectedPlugins: [
          {
            dir: 'context7',
            name: 'context7',
            scope: 'global',
            path: '~/.gemini/config/plugins/context7',
          },
        ],
        paths: ['~/.gemini/config/plugins/context7'],
        fixAction: {
          type: 'isolate-rename',
          targetDir: 'context7',
          suggestedDir: 'community--context7',
          labelZh: '隔离重命名为 community--context7',
          labelEn: 'Isolate & rename to community--context7',
        },
      });
    }

    // Realistic v2.3.1 `~/.agents/skills` + 21 built-in skills check item
    rawItems.push({
      id: 'skill-shadowing:theme',
      type: 'skill-shadowing',
      severity: 'info',
      titleZh: '用户技能 "~/.agents/skills/theme" 与 21 项内置技能之一同名',
      titleEn: 'User skill "~/.agents/skills/theme" overlaps 1 of 21 built-in skills',
      summaryZh: '已同步体检 ~/.agents/skills、~/.gemini/config/skills 与 21 项 Antigravity 内置技能；~/.agents/skills/theme 优先级高于内置同名技能。',
      summaryEn: 'Scanned ~/.agents/skills, ~/.gemini/config/skills, and 21 Antigravity built-in skills; ~/.agents/skills/theme takes precedence over builtin://skills/theme.',
      detailZh: '冲突雷达已覆盖 176 个官方保留名、~/.agents/skills 发现路径与 21 项内置技能；如为有意覆写可点击「忽略」。',
      detailEn: 'Conflict radar checks 176 official reserved slugs, ~/.agents/skills, and 21 built-in skills; click Ignore if intentional.',
      winner: {
        dir: '~/.agents/skills/theme',
        name: 'theme',
        scope: 'user-skill',
        path: '~/.agents/skills/theme/SKILL.md',
      },
      shadowed: [
        {
          dir: 'builtin',
          name: 'theme',
          scope: 'builtin',
          path: 'builtin://skills/theme',
        },
      ],
      affectedPlugins: [],
      paths: ['~/.agents/skills/theme/SKILL.md', 'builtin://skills/theme'],
      fixAction: null,
    });

    const items = rawItems.map((it) => ({
      ...it,
      ignored: ignoredSet.has(it.id),
    }));
    const activeItems = items.filter((it) => !it.ignored);
    const critical = activeItems.filter((it) => it.severity === 'critical').length;
    const warning = activeItems.filter((it) => it.severity === 'warning').length;
    const info = activeItems.filter((it) => it.severity === 'info').length;
    const ignoredCount = items.length - activeItems.length;
    const healthyCount = Math.max(0, installedList.length - (collidingCopy && !ignoredSet.has('official-slug-collision:global:context7') ? 1 : 0));

    return {
      ok: true,
      checkedAt: '2026-12-28T11:05:00.000Z',
      auditCoverage: {
        officialReservedSlugs: 176,
        builtinSkills: 21,
        skillDiscoveryPaths: ['~/.gemini/config/skills', '~/.agents/skills', '.agents/skills'],
      },
      summary: {
        total: activeItems.length,
        critical,
        warning,
        info,
        ignoredCount,
        healthyCount,
        officialReservedSlugs: 176,
        builtinSkillsChecked: 21,
        agentsSkillsScanned: true,
      },
      items,
    };
  }

  function buildUpdatesReport() {
    const installedDirs = new Set(installedList.map((loc) => loc.dir));
    const items = pendingUpdates.filter((u) => !u.isSelf && installedDirs.has(u.dir));
    return {
      ok: true,
      checkedAt: '2026-12-28T11:05:00.000Z',
      items,
      selfUpdate: null,
      rateLimited: false,
      warnings: [],
    };
  }

  function buildMarketState(extraPinIds = []) {
    const installedByReceiptId = new Map();
    const installedByDir = new Map();
    for (const loc of installedList) {
      if (loc.receipt?.id) installedByReceiptId.set(loc.receipt.id, loc);
      installedByDir.set(loc.dir, loc);
    }

    const effectivePins = extraPinIds.length > 0 ? extraPinIds : pinnedIds;
    const pinRankMap = new Map();
    effectivePins.forEach((id, idx) => {
      pinRankMap.set(id, 10000 - idx * 10);
    });

    const activeCatalog = getActiveCatalogPlugins();
    const updatesAvailable = [];
    const seenUpdateDirs = new Set();

    const enrichedCatalogPlugins = activeCatalog.map((p) => {
      const localMatch =
        installedByReceiptId.get(p.id) ||
        (!p.forceScopedInstall ? installedByDir.get(p.canonicalName) : null) ||
        installedByDir.get(p.scopedName) ||
        null;
      const pendingUpd = pendingUpdates.find((u) => !u.isSelf && (u.id === p.id || (localMatch && u.dir === localMatch.dir)));
      const hasUpdate = Boolean(localMatch && (pendingUpd || compareSemverSimple(p.version, localMatch.version) > 0));
      const catalogActivation = classifyActivation(p.capabilities || {}, { dir: localMatch?.dir || p.scopedName || p.canonicalName });

      if (hasUpdate && localMatch && !seenUpdateDirs.has(localMatch.dir)) {
        seenUpdateDirs.add(localMatch.dir);
        updatesAvailable.push({
          id: p.id,
          installedDir: localMatch.dir,
          displayName: p.displayName,
          installedVersion: localMatch.version,
          latestVersion: pendingUpd?.latestVersion || p.version,
          escalation: null,
        });
      }

      const boostedScore = pinRankMap.has(p.id) ? pinRankMap.get(p.id) : null;
      return {
        ...p,
        ...(boostedScore !== null
          ? { ranking: { ...(p.ranking || {}), score: boostedScore } }
          : {}),
        activation: catalogActivation,
        installStatus: {
          installed: Boolean(localMatch),
          installedDir: localMatch?.dir || null,
          installedVersion: localMatch?.version || null,
          enabled: localMatch ? localMatch.enabled : false,
          parkedByMarket: localMatch ? Boolean(localMatch.parkedByMarket) : false,
          hostDisabled: false,
          canToggle: localMatch ? Boolean(localMatch.canToggle) : false,
          toggleDisabledReason: localMatch ? localMatch.toggleDisabledReason || '' : '',
          canUninstall: localMatch ? Boolean(localMatch.canUninstall) : false,
          uninstallDisabledReason: localMatch ? localMatch.uninstallDisabledReason || '' : '',
          scope: localMatch?.scope || null,
          hasUpdate,
          customizationUri: localMatch?.customizationUri || null,
          sidecarPane: localMatch?.sidecarPane || null,
          conflictDetected: false,
          escalation: null,
          activation: localMatch?.activation || catalogActivation,
        },
      };
    });

    const conflictsReport = buildConflictsReport();
    const channelLabel =
      prefs.networkMode === 'china-mirror'
        ? 'npmmirror-catalog'
        : 'github-pages-etag';

    return {
      ok: true,
      plugin: {
        id: PLUGIN_ID,
        displayName: PLUGIN_DISPLAY_NAME,
        version: PLUGIN_VERSION,
        sidecarUri: SIDECAR_URI,
        customizationUri: CUSTOMIZATION_URI,
        uiStamp: UI_STAMP,
      },
      prefs: { ...prefs, hasGithubToken: false },
      catalog: {
        channelUsed: channelLabel,
        catalogVersion: snapshot.catalogVersion || '2026.1228.1',
        generatedAt: snapshot.generatedAt || '2026-12-28T11:00:08.365Z',
        warnings: [],
        failedCustomFeeds: [],
        meta: catalogMeta,
        plugins: enrichedCatalogPlugins,
      },
      installed: installedList,
      updatesAvailable,
      conflictsSummary: conflictsReport.summary,
      paths: { ...SANITIZED_PATHS },
    };
  }

  function installPluginRecord(plugin, { targetDir = '', track = '' } = {}) {
    const resolvedDir =
      targetDir ||
      (plugin.forceScopedInstall ? plugin.scopedName : plugin.canonicalName) ||
      plugin.id;
    const isSelf = resolvedDir === PLUGIN_ID || plugin.id === 'azwosile__agy-market';
    const existingIdx = installedList.findIndex(
      (loc) => loc.dir === resolvedDir || (plugin.id && loc.receipt?.id === plugin.id),
    );
    const hasSidecar = (plugin.capabilities?.badges || []).includes('sidecar-ui');
    const sidecarPane = hasSidecar
      ? resolvedDir === 'agy-wallpaper-prism'
        ? { uri: 'sidecar://agy-wallpaper-prism/prism_studio/', sidecarFolder: 'prism_studio', viewPath: '/', title: 'Wallpaper Prism' }
        : { uri: `sidecar://${resolvedDir}/pane/`, sidecarFolder: 'pane', viewPath: '/', title: plugin.displayName || resolvedDir }
      : null;

    const record = {
      dir: resolvedDir,
      name: plugin.canonicalName || resolvedDir,
      displayName: plugin.displayName || resolvedDir,
      description:
        typeof plugin.description === 'object'
          ? plugin.description.zh || plugin.description.en || ''
          : String(plugin.description || ''),
      version: plugin.version || '1.0.0',
      scope: 'global',
      enabled: existingIdx >= 0 ? installedList[existingIdx].enabled : true,
      parkedByMarket: existingIdx >= 0 ? installedList[existingIdx].parkedByMarket : false,
      hostDisabled: false,
      canToggle: !isSelf,
      toggleDisabledReason: isSelf ? 'self' : '',
      canUninstall: !isSelf,
      uninstallDisabledReason: isSelf ? 'self' : '',
      repositoryUrl: plugin.repository?.url || plugin.repoUrl || '',
      customizationUri: `customization://${resolvedDir}`,
      sidecarPane,
      capabilities: plugin.capabilities || { badges: ['declarative-only'] },
      activation: classifyActivation(plugin.capabilities, { dir: resolvedDir }),
      receipt: {
        id: plugin.id || resolvedDir,
        track: track || plugin._track || (plugin.forceScopedInstall ? 'unverified' : 'verified'),
        installedVersion: plugin.version || '1.0.0',
        repositoryUrl: plugin.repository?.url || plugin.repoUrl || '',
        sha256: plugin.distribution?.sha256 || plugin.sha256 || '',
        gitTag: plugin.gitTag || `v${plugin.version || '1.0.0'}`,
        commitSha: plugin.commitSha || '',
        pluginRoot: plugin.pluginRoot || plugin.repository?.pluginRoot || '.',
      },
    };

    if (existingIdx >= 0) {
      installedList[existingIdx] = record;
    } else {
      installedList.push(record);
    }

    pendingUpdates = pendingUpdates.filter((u) => u.dir !== resolvedDir && u.id !== plugin.id);
    return record;
  }

  function buildGithubInspectPreview(rawUrl) {
    const cleanUrl = String(rawUrl || '').trim() || 'https://github.com/demo-org/agy-portable-helper';
    const m = /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?(?:\/|$)/i.exec(cleanUrl);
    if (!m) {
      return {
        ok: true,
        status: 'UNSUPPORTED_URL',
        reasonZh: '请输入有效的公开 GitHub 仓库链接（例如 https://github.com/demo-org/agy-portable-helper）。',
        reasonEn: 'Please enter a valid public GitHub repository URL.',
      };
    }

    const owner = m[1];
    const repo = m[2];
    const ownerLower = owner.toLowerCase();
    const repoLower = repo.toLowerCase();
    const canonicalName = repoLower;
    const scopedName = `${ownerLower}--${repoLower}`;
    const inspectToken = `inspect-${ownerLower}-${repoLower}-v231`;
    const repoUrl = `https://github.com/${owner}/${repo}`;

    const plugin = {
      id: `${ownerLower}__${repoLower}`,
      canonicalName,
      scopedName,
      displayName: `${repo} (${owner})`,
      description: {
        zh: `来自 GitHub 仓库 ${owner}/${repo} 的跨工具便携插件（支持 Agent Plugins 1.1 规范），已完成静态安全预检与权限增量识别。`,
        en: `Portable Agent Plugins 1.1 extension from ${owner}/${repo}, verified by static safety preflight.`,
      },
      version: '1.2.0',
      gitTag: 'v1.2.0',
      commitSha: 'a4f9c2e81b730d6e4c19a2f8b5e3d1c074829a1f',
      sha256: '7c8e94a1f2b30d56e4c8a91b2d3f4e5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e',
      sizeBytes: 184320,
      pluginRoot: '.',
      channelUsed: 'github-archive',
      repoUrl,
      repository: {
        url: repoUrl,
        pluginRoot: '.',
        stars: 42,
      },
      distribution: {
        sha256: '7c8e94a1f2b30d56e4c8a91b2d3f4e5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e',
        sizeBytes: 184320,
      },
      capabilities: {
        badges: ['declarative-only', 'mcp-stdio', 'mcp-app'],
        rulesEstimatedTokens: 190,
        mcpServers: ['portable_helper_mcp'],
        mcpRemoteDomains: [],
        hookEvents: [],
        hostEnhancementKind: [],
        themesPreview: [],
        reviewReasons: [],
      },
    };

    const securityChecks = [
      { id: 'tar-safety', passed: true, labelZh: '归档路径穿越、非法 .gif 与符号链接拦截通过', labelEn: 'Archive path, gif & symlink check passed' },
      { id: 'theme-svg-safety', passed: true, labelZh: '原生主题与 SVG XSS/XXE 静态安全门禁通过', labelEn: 'Native theme & SVG XSS/XXE gate passed' },
      { id: 'official-slug-guard', passed: true, labelZh: '176 个官方 Marketplace 保留名防撞预检通过', labelEn: '176 official reserved slugs check passed' },
      { id: 'sha256-lock', passed: true, labelZh: 'SHA-256 完整性摘要与命名空间隔离就绪', labelEn: 'SHA-256 integrity & scoped isolation ready' },
    ];

    const preview = {
      ok: true,
      status: 'READY',
      inspectToken,
      repoUrl,
      plugin,
      securityChecks,
      warnings: [],
      componentWarnings: [],
      catalogMatch: null,
      escalation: { hasEscalation: false, addedBadges: [], addedRemoteDomains: [], addedHookEvents: [] },
      preflight: {
        action: 'install',
        defaultInstallMode: 'isolate',
        targetDir: scopedName,
        canReplace: false,
      },
    };
    inspectedStore.set(inspectToken, preview);
    return preview;
  }

  function resolveFramesMeta() {
    const candidates = [
      join(LOCAL_FRAMES_DIR, 'manifest.json'),
      ...SIBLING_FRAMES_DIRS.map((d) => join(d, 'manifest.json')),
    ];
    for (const p of candidates) {
      if (existsSync(p)) {
        try {
          return JSON.parse(readFileSync(p, 'utf8'));
        } catch {
          /* continue */
        }
      }
    }
    return {
      heroId: 'ws-2876797752',
      width: 1920,
      height: 1080,
      fps: 60,
      startIndex: 0,
      frameCount: 721,
      urlPrefix: '/media/honkai3-frames/',
    };
  }

  let server = null;
  let actualPort = 0;
  let actualOrigin = 'http://127.0.0.1:0';

  const handleRequest = async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Sidecar-Token, Range',
      });
      res.end();
      return;
    }

    const hostHeader = req.headers.host || '127.0.0.1';
    const originStr = actualOrigin !== 'http://127.0.0.1:0' ? actualOrigin : `http://${hostHeader}`;
    const urlObj = new URL(req.url || '/', originStr);
    const pathname = urlObj.pathname;

    // 1. Health & Landing Index
    if (req.method === 'GET' && pathname === '/healthz') {
      sendJson(res, 200, { ok: true, plugin: PLUGIN_ID, version: PLUGIN_VERSION, uiStamp: UI_STAMP });
      return;
    }

    if (req.method === 'GET' && pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>AGY Market v${PLUGIN_VERSION} Showcase</title>
        <style>body{margin:0;padding:36px;background:#080a12;color:#f4f7ff;font-family:Segoe UI,Microsoft YaHei UI,sans-serif;}
        a{color:#8b9dff;margin-right:16px;font-weight:600;}</style></head>
        <body><h2>AGY Market v${PLUGIN_VERSION} · Privacy-Sanitized Showcase Server</h2>
        <p><a href="/market">/market (Dark v${PLUGIN_VERSION})</a>
        <a href="/market?theme=light">/market?theme=light (Light v${PLUGIN_VERSION})</a>
        <a href="/hub?mode=prism-v26">/hub?mode=prism-v26 (Wallpaper Prism v${PRISM_VERSION} Live Coexist)</a>
        <a href="/scene/index.html">/scene/index.html (Video Stage)</a>
        <a href="/api/state">/api/state</a>
        <a href="/api/conflicts">/api/conflicts</a></p></body></html>`);
      return;
    }

    // 2. Real AGY Market v2.3.1 Sidebar UI (`/market`) & unlocked `/preload.js`
    if (req.method === 'GET' && (pathname === '/market' || pathname === '/market/' || pathname === '/market/index.html')) {
      const qTheme = urlObj.searchParams.get('theme') === 'light' ? 'light' : 'dark';
      const qPin = String(urlObj.searchParams.get('pin') || '').trim();
      const rawHtml = existsSync(MARKET_PANE_HTML_PATH)
        ? readFileSync(MARKET_PANE_HTML_PATH, 'utf8')
        : '<!doctype html><html><body><div id="app">Run node scripts/prepare-assets.mjs first.</div></body></html>';
      const bootTag = `<script>document.documentElement.setAttribute('data-theme',${JSON.stringify(qTheme)});document.documentElement.style.colorScheme=${JSON.stringify(qTheme)};window.__SIDECAR_BOOT__=${JSON.stringify({
        token: 'showcase-demo-token',
        conversationId: 'showcase-demo',
        theme: qTheme,
        pin: qPin,
        showcase: true,
      })};</script>`;
      // Performance hint only — NO 2-col !important grid override so native v2.3.1 @container market (min-width: 1020px) 3-col & 124px clearance work cleanly!
      const perfHintStyle = `<style id="agy-showcase-perf-hint">.plugin-card:nth-child(n+30){content-visibility:auto;contain-intrinsic-size:320px 230px;}</style>`;
      const preloadRe = /<script\b[^>]*\bsrc=(["'])\/preload\.js\1[^>]*>/i;
      let html = preloadRe.test(rawHtml)
        ? rawHtml.replace(preloadRe, (m) => `${bootTag}\n  ${m}`)
        : rawHtml.includes('</head>')
          ? rawHtml.replace('</head>', `${bootTag}\n</head>`)
          : `${bootTag}\n${rawHtml}`;
      html = html.includes('</head>')
        ? html.replace('</head>', `${perfHintStyle}\n</head>`)
        : `${html}\n${perfHintStyle}`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    if (req.method === 'GET' && pathname === '/preload.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(MARKET_PRELOAD_SHIM_JS);
      return;
    }

    // 3. Real Wallpaper Prism v2.6.0 Host Skin Kernel (`/host/wallpaper-inject.js`)
    if (req.method === 'GET' && pathname === '/host/wallpaper-inject.js') {
      if (!existsSync(WALLPAPER_INJECT_PATH)) {
        sendJson(res, 404, { ok: false, error: 'assets/showcase/wallpaper-inject.js not found' });
        return;
      }
      const rawJs = readFileSync(WALLPAPER_INJECT_PATH, 'utf8').replace(
        "if (W.top && W !== W.top) return { installed: false, reason: 'subframe' };",
        "if (W.top && W !== W.top && !W.__AGY_PRISM_ALLOW_SUBFRAME__) return { installed: false, reason: 'subframe' };",
      );
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(rawJs);
      return;
    }

    // 4. Privacy-Sanitized Antigravity v2.43 Hub (`/hub` & `/hub?mode=prism-v26`)
    if (req.method === 'GET' && (pathname === '/hub' || pathname === '/hub/')) {
      const qTheme = urlObj.searchParams.get('theme') === 'light' ? 'light' : 'dark';
      const qMode = urlObj.searchParams.get('mode') || 'prism-v26';
      const qAux = urlObj.searchParams.get('aux') || (qMode === 'prism-v26' ? 'file-viewer' : 'file-viewer');
      const qColorScheme = urlObj.searchParams.get('colorScheme') || 'host-native';
      const qFrameMode = urlObj.searchParams.get('frameMode') === 'video' ? 'video' : 'canvas';
      const qSkin = urlObj.searchParams.get('skin');
      const overrides = {
        ...hubConfig,
        themeMode: qTheme,
        colorScheme: qColorScheme,
      };
      if (qSkin === '0' || qSkin === 'false') overrides.skinEnabled = false;
      const html = buildSanitizedHubHtml({
        initialTheme: qTheme,
        mode: qMode,
        auxMode: qAux,
        frameMode: qFrameMode,
        skinPayload: buildHubSkinPayload(overrides),
        honkaiFramesMeta: resolveFramesMeta(),
      });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    // 5. Media Serving (`/media/honkai3-meta.json`, `/media/honkai3-frames/*` with sibling fallback, and `/media/*`)
    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/media/honkai3-meta.json') {
      sendJson(res, 200, resolveFramesMeta());
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/media/honkai3-frames/')) {
      const rel = decodeURIComponent(pathname.slice('/media/honkai3-frames/'.length));
      let absFile = resolveFencedFile(LOCAL_FRAMES_DIR, rel);
      if (!absFile) {
        for (const dir of SIBLING_FRAMES_DIRS) {
          absFile = resolveFencedFile(dir, rel);
          if (absFile) break;
        }
      }
      if (!absFile) {
        sendJson(res, 404, { ok: false, error: `Honkai3 frame not found: ${rel}` });
        return;
      }
      serveStaticFileWithRange(req, res, absFile, {
        cacheControl: 'no-store, no-cache, must-revalidate',
      });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/media/')) {
      const rel = decodeURIComponent(pathname.slice('/media/'.length));
      const absFile = resolveFencedFile(SHOWCASE_DIR, rel);
      if (!absFile) {
        sendJson(res, 404, { ok: false, error: `Media asset not found: ${rel}` });
        return;
      }
      serveStaticFileWithRange(req, res, absFile, { cacheControl: 'public, max-age=3600' });
      return;
    }

    // 6. Static `/scene/*`, `/audio/*`, `/assets/*`, `/docs/*`
    if ((req.method === 'GET' || req.method === 'HEAD') && (pathname === '/scene' || pathname.startsWith('/scene/'))) {
      const rel =
        pathname === '/scene' || pathname === '/scene/'
          ? 'index.html'
          : decodeURIComponent(pathname.slice('/scene/'.length));
      const absFile = resolveFencedFile(join(PROJECT_ROOT, 'scene'), rel);
      if (!absFile) {
        sendJson(res, 404, { ok: false, error: `Scene asset not found: ${rel}` });
        return;
      }
      serveStaticFileWithRange(req, res, absFile, { cacheControl: 'no-store' });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/audio/')) {
      const rel = decodeURIComponent(pathname.slice('/audio/'.length));
      const absFile = resolveFencedFile(join(PROJECT_ROOT, 'audio'), rel);
      if (!absFile) {
        sendJson(res, 404, { ok: false, error: `Audio asset not found: ${rel}` });
        return;
      }
      serveStaticFileWithRange(req, res, absFile, { cacheControl: 'no-store' });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/assets/')) {
      const rel = decodeURIComponent(pathname.slice('/assets/'.length));
      const absFile = resolveFencedFile(join(PROJECT_ROOT, 'assets'), rel);
      if (!absFile) {
        sendJson(res, 404, { ok: false, error: `Asset not found: ${rel}` });
        return;
      }
      serveStaticFileWithRange(req, res, absFile, { cacheControl: 'public, max-age=3600' });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/docs/')) {
      const rel = decodeURIComponent(pathname.slice('/docs/'.length));
      const absFile = resolveFencedFile(join(PROJECT_ROOT, 'docs'), rel);
      if (!absFile) {
        sendJson(res, 404, { ok: false, error: `Docs asset not found: ${rel}` });
        return;
      }
      serveStaticFileWithRange(req, res, absFile, { cacheControl: 'no-store' });
      return;
    }

    // 7. GET Market & Showcase APIs
    if (req.method === 'GET' && pathname === '/api/state') {
      const qPin = String(urlObj.searchParams.get('pin') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      sendJson(res, 200, buildMarketState(qPin));
      return;
    }

    if (req.method === 'GET' && pathname === '/api/updates') {
      sendJson(res, 200, buildUpdatesReport());
      return;
    }

    if (req.method === 'GET' && pathname === '/api/conflicts') {
      sendJson(res, 200, buildConflictsReport());
      return;
    }

    if (req.method === 'GET' && pathname === '/api/readme') {
      const id = String(urlObj.searchParams.get('id') || '').trim();
      const dir = String(urlObj.searchParams.get('dir') || '').trim();
      const rawLocale = String(urlObj.searchParams.get('locale') || prefs.locale || 'zh').toLowerCase();
      const locale = rawLocale.startsWith('en') ? 'en' : 'zh';
      const matched =
        allCatalogPluginsMap.get(id) ||
        [...allCatalogPluginsMap.values()].find((p) => p.canonicalName === dir || p.scopedName === dir) ||
        null;
      const lookupId = matched?.id || id;
      const zhMd = readmesZh[lookupId] || '';
      const enMd = readmesEn[lookupId] || '';
      const fallbackMd = matched
        ? `# ${matched.displayName}\n\n${matched.description?.[locale] || matched.description?.zh || matched.description?.en || ''}`
        : `# ${dir || id}\n\nAntigravity 社区插件说明文档。`;
      const markdown = locale === 'zh' ? zhMd || enMd || fallbackMd : enMd || zhMd || fallbackMd;
      sendJson(res, 200, {
        ok: true,
        id: lookupId || dir,
        dir: dir || matched?.canonicalName || '',
        locale,
        isTranslatedOrNativeZh: Boolean(zhMd) || /[\u4e00-\u9fff]/.test(markdown),
        markdown,
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/discussions') {
      const id = String(urlObj.searchParams.get('id') || '').trim();
      const plugin = allCatalogPluginsMap.get(id);
      const repoUrl = plugin?.repository?.url || 'https://github.com/azwosile/agy-market';
      sendJson(res, 200, {
        ok: true,
        id,
        url: `${repoUrl}/discussions`,
        newDiscussionUrl: `${repoUrl}/discussions/new/choose`,
        items: [],
        disabled: false,
        needsToken: true,
        rateLimited: false,
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/showcase/meta') {
      sendJson(res, 200, {
        ok: true,
        pluginVersion: PLUGIN_VERSION,
        prismVersion: PRISM_VERSION,
        uiStamp: UI_STAMP,
        installCmd: INSTALL_CMD,
        catalogMeta,
        honkaiFramesMeta: resolveFramesMeta(),
        hubPreset: {
          colorScheme: PRISM_V26_HOST_NATIVE_CONFIG.colorScheme,
          layoutMode: PRISM_V26_HOST_NATIVE_CONFIG.layoutMode,
          islandGap: PRISM_V26_HOST_NATIVE_CONFIG.islandGap,
          glassBlur: PRISM_V26_HOST_NATIVE_CONFIG.glassBlur,
          glassOpacity: PRISM_V26_HOST_NATIVE_CONFIG.glassOpacity,
        },
        paths: SANITIZED_PATHS,
      });
      return;
    }

    // 8. POST / DELETE Market & Hub APIs
    if (req.method === 'POST' || req.method === 'DELETE') {
      const body = await readJsonBody(req);

      if (pathname === '/api/showcase/reset') {
        resetState();
        sendJson(res, 200, { ok: true, state: buildMarketState(), skinPayload: buildHubSkinPayload(hubConfig) });
        return;
      }

      if (pathname === '/api/showcase/pin') {
        pinnedIds = Array.isArray(body.ids) ? body.ids.map((s) => String(s || '').trim()).filter(Boolean) : [];
        sendJson(res, 200, { ok: true, pinnedIds, state: buildMarketState() });
        return;
      }

      if (pathname === '/api/catalog/refresh') {
        sendJson(res, 200, buildMarketState());
        return;
      }

      // v2.3.1 reconcile-disabled endpoint
      if (pathname === '/api/reconcile-disabled') {
        sendJson(res, 200, {
          ok: true,
          liveCleanedPlugins: [],
          uiStamp: UI_STAMP,
        });
        return;
      }

      // v2.3.1 conflicts/ignore endpoint
      if (pathname === '/api/conflicts/ignore') {
        const id = typeof body.id === 'string' ? body.id.trim() : '';
        if (!id || id.length > 200) {
          sendJson(res, 400, {
            ok: false,
            error: 'ERR_INVALID_CONFLICT_ID: Non-empty string "id" (<=200 chars) is required',
          });
          return;
        }
        if (typeof body.ignored !== 'boolean') {
          sendJson(res, 400, {
            ok: false,
            error: 'ERR_INVALID_IGNORED_FLAG: Boolean "ignored" is required',
          });
          return;
        }
        const set = new Set(prefs.ignoredConflictIds || []);
        if (body.ignored) set.add(id);
        else set.delete(id);
        prefs.ignoredConflictIds = [...set];
        const conflicts = buildConflictsReport();
        const state = buildMarketState();
        sendJson(res, 200, {
          ok: true,
          id,
          ignored: body.ignored,
          ignoredConflictIds: [...prefs.ignoredConflictIds],
          conflicts,
          conflictsSummary: conflicts.summary,
          state,
        });
        return;
      }

      if (pathname === '/api/prefs' || pathname === '/api/sources') {
        if (typeof body.enableExperimentalTrack2 === 'boolean') {
          prefs.enableExperimentalTrack2 = body.enableExperimentalTrack2;
        }
        if (typeof body.locale === 'string' && (body.locale === 'zh' || body.locale === 'en')) {
          prefs.locale = body.locale;
        }
        if (typeof body.networkMode === 'string' && ['auto', 'china-mirror', 'direct'].includes(body.networkMode)) {
          prefs.networkMode = body.networkMode;
        }
        if (typeof body.primaryCatalogUrl === 'string' && body.primaryCatalogUrl.trim()) {
          prefs.primaryCatalogUrl = body.primaryCatalogUrl.trim();
        }
        if (typeof body.githubReleaseMirrorPrefix === 'string') {
          prefs.githubReleaseMirrorPrefix = body.githubReleaseMirrorPrefix.trim();
        }
        if (Array.isArray(body.customFeeds)) {
          prefs.customFeeds = body.customFeeds.map((s) => String(s || '').trim()).filter(Boolean);
        }
        prefs.hasGithubToken = false;
        sendJson(res, 200, buildMarketState());
        return;
      }

      if (pathname === '/api/favorites') {
        const key = String(body.key || '').trim();
        if (!key) {
          sendJson(res, 400, { ok: false, error: 'Missing favorite key' });
          return;
        }
        const exists = prefs.favorites.includes(key);
        const target = typeof body.favorite === 'boolean' ? body.favorite : !exists;
        if (target && !exists) {
          prefs.favorites = [key, ...prefs.favorites];
        } else if (!target && exists) {
          prefs.favorites = prefs.favorites.filter((k) => k !== key);
        }
        sendJson(res, 200, {
          ok: true,
          key,
          isFavorite: prefs.favorites.includes(key),
          favorites: [...prefs.favorites],
        });
        return;
      }

      if (pathname === '/api/open-pane') {
        const dir = String(body.dir || '').trim();
        const uri = String(body.uri || '').trim() || (dir ? `sidecar://${dir}/pane/` : SIDECAR_URI);
        sendJson(res, 200, { ok: true, opened: true, dir, uri });
        return;
      }

      if (pathname === '/api/preflight') {
        const id = String(body.id || '').trim();
        const plugin = allCatalogPluginsMap.get(id);
        if (!plugin) {
          sendJson(res, 404, { ok: false, error: `Plugin "${id}" not found` });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          preflight: { action: 'install', targetDir: plugin.forceScopedInstall ? plugin.scopedName : plugin.canonicalName },
          escalation: { hasEscalation: false, addedBadges: [], addedRemoteDomains: [], addedHookEvents: [] },
        });
        return;
      }

      if (pathname === '/api/toggle-plugin' || pathname === '/api/toggle') {
        const dir = String(body.dir || '').trim();
        if (!dir || dir === PLUGIN_ID) {
          sendJson(res, 400, { ok: false, error: 'Cannot disable agy-market itself' });
          return;
        }
        const target = installedList.find((loc) => loc.dir === dir);
        if (!target) {
          sendJson(res, 404, { ok: false, error: `Installed plugin "${dir}" not found` });
          return;
        }
        if (target.scope === 'workspace') {
          sendJson(res, 400, { ok: false, error: 'Workspace-scoped plugin is managed in .agents/plugins/' });
          return;
        }
        const nextEnabled = typeof body.enabled === 'boolean' ? body.enabled : !target.enabled;
        target.enabled = nextEnabled;
        target.parkedByMarket = !nextEnabled;
        const state = buildMarketState();
        sendJson(res, 200, {
          ok: true,
          dir,
          enabled: target.enabled,
          parkedByMarket: target.parkedByMarket,
          activation: target.activation,
          conflictsSummary: state.conflictsSummary,
          state,
        });
        return;
      }

      if (pathname === '/api/install' || pathname === '/api/update') {
        const id = String(body.id || '').trim();
        const dir = String(body.dir || '').trim();
        const plugin =
          (body.plugin && typeof body.plugin === 'object' ? body.plugin : null) ||
          allCatalogPluginsMap.get(id) ||
          [...allCatalogPluginsMap.values()].find((p) => p.canonicalName === dir || p.scopedName === dir) ||
          null;
        if (!plugin) {
          sendJson(res, 404, { ok: false, error: `Plugin "${id || dir}" not found in catalog` });
          return;
        }
        const installed = installPluginRecord(plugin, { targetDir: dir || '' });
        const state = buildMarketState();
        sendJson(res, 200, {
          ok: true,
          status: 'INSTALLED',
          id: plugin.id,
          installedDir: installed.dir,
          version: installed.version,
          activation: installed.activation,
          reloadRequired: installed.activation?.level === 'reload-pane',
          restartRequired: installed.activation?.level === 'host-restart',
          state,
        });
        return;
      }

      if (pathname === '/api/update-all') {
        const reqIds = Array.isArray(body.ids) && body.ids.length ? new Set(body.ids.map(String)) : null;
        const queue = pendingUpdates.filter((u) => !u.isSelf && (!reqIds || reqIds.has(u.id) || reqIds.has(u.dir)));
        const results = [];
        for (const upd of queue) {
          const catPlugin = allCatalogPluginsMap.get(upd.id);
          const loc = installedList.find((x) => x.dir === upd.dir);
          if (loc) {
            loc.version = upd.latestVersion;
            if (loc.receipt) {
              loc.receipt.installedVersion = upd.latestVersion;
              loc.receipt.gitTag = `v${upd.latestVersion}`;
            }
          } else if (catPlugin) {
            installPluginRecord({ ...catPlugin, version: upd.latestVersion }, { targetDir: upd.dir });
          }
          results.push({
            id: upd.id,
            dir: upd.dir,
            installedDir: upd.dir,
            displayName: upd.displayName,
            ok: true,
            status: 'INSTALLED',
            version: upd.latestVersion,
            installedVersion: upd.latestVersion,
            reloadRequired: false,
            restartRequired: false,
            activation: classifyActivation(catPlugin?.capabilities || loc?.capabilities, { dir: upd.dir }),
          });
        }
        const doneIds = new Set(queue.map((q) => q.id));
        pendingUpdates = pendingUpdates.filter((u) => !doneIds.has(u.id));
        const state = buildMarketState();
        sendJson(res, 200, {
          ok: true,
          results,
          willRestart: false,
          restartRequired: false,
          state,
        });
        return;
      }

      if (pathname === '/api/self-update') {
        const state = buildMarketState();
        sendJson(res, 200, {
          ok: true,
          status: 'INSTALLED',
          installedDir: PLUGIN_ID,
          version: PLUGIN_VERSION,
          willRestart: false,
          state,
        });
        return;
      }

      if (pathname === '/api/uninstall' || pathname === '/api/remove-files') {
        const dir = String(body.dir || '').trim();
        if (!dir || dir === PLUGIN_ID) {
          sendJson(res, 400, { ok: false, error: 'Cannot uninstall agy-market itself' });
          return;
        }
        const before = installedList.length;
        const removedItem = installedList.find((loc) => loc.dir === dir);
        installedList = installedList.filter((loc) => loc.dir !== dir);
        pendingUpdates = pendingUpdates.filter((u) => u.dir !== dir);
        if (body.removeFavorite && removedItem) {
          const dropKeys = new Set([dir, `local:${dir}`, removedItem.receipt?.id].filter(Boolean));
          prefs.favorites = prefs.favorites.filter((k) => !dropKeys.has(k));
        }
        const state = buildMarketState();
        sendJson(res, 200, {
          ok: true,
          removed: installedList.length < before,
          dir,
          locked: false,
          restartRequired: false,
          reloadRequired: false,
          conflictsSummary: state.conflictsSummary,
          state,
        });
        return;
      }

      if (pathname === '/api/github/inspect' || pathname === '/api/github-url/inspect') {
        const preview = buildGithubInspectPreview(body.url);
        sendJson(res, 200, preview);
        return;
      }

      if (pathname === '/api/github/install' || pathname === '/api/github-url/install') {
        const token = String(body.inspectToken || '').trim();
        const preview = (token && inspectedStore.get(token)) || buildGithubInspectPreview(body.url);
        if (!preview || preview.status !== 'READY') {
          sendJson(res, 400, { ok: false, error: preview?.reasonZh || 'Invalid GitHub URL inspection state' });
          return;
        }
        const mode = String(body.installMode || 'isolate').trim();
        const targetDir = mode === 'native' ? preview.plugin.canonicalName : preview.plugin.scopedName;
        const installed = installPluginRecord(preview.plugin, { targetDir, track: 'github-url' });
        const state = buildMarketState();
        sendJson(res, 200, {
          ok: true,
          status: 'INSTALLED',
          id: preview.plugin.id,
          installedDir: installed.dir,
          version: installed.version,
          activation: installed.activation,
          reloadRequired: false,
          restartRequired: false,
          state,
        });
        return;
      }

      if (pathname === '/api/fix-conflict') {
        const targetDir = String(body.targetDir || '').trim();
        const suggestedDir = String(body.suggestedDir || '').trim() || (targetDir ? `community--${targetDir}` : '');
        let messageZh = '冲突检查正常，无需修复。';
        let messageEn = 'No conflict requires fixing.';
        let newDir = '';
        if (body.type === 'isolate-rename' && targetDir) {
          const item = installedList.find((loc) => loc.dir === targetDir);
          if (item && suggestedDir) {
            item.dir = suggestedDir;
            item.customizationUri = `customization://${suggestedDir}`;
            newDir = suggestedDir;
            messageZh = `已隔离重命名为 ${suggestedDir}，不再与官方保留名冲突。`;
            messageEn = `Isolated and renamed to ${suggestedDir}.`;
          }
        }
        const conflicts = buildConflictsReport();
        const state = buildMarketState();
        sendJson(res, 200, {
          ok: true,
          newDir,
          messageZh,
          messageEn,
          conflicts,
          state,
        });
        return;
      }

      if (pathname === '/api/config') {
        const patch = body && typeof body.patch === 'object' ? body.patch : body;
        hubConfig = { ...hubConfig, ...(patch || {}) };
        sendJson(res, 200, { ok: true, skinPayload: buildHubSkinPayload(hubConfig) });
        return;
      }

      if (pathname === '/api/rpc') {
        const method = String(body?.method || '');
        if (method === 'config.set' || method === 'prefs.set') {
          const patch = body?.params?.patch && typeof body.params.patch === 'object' ? body.params.patch : body?.params || {};
          hubConfig = { ...hubConfig, ...patch };
        }
        sendJson(res, 200, {
          ok: true,
          id: body?.id || null,
          result: { ok: true, skinPayload: buildHubSkinPayload(hubConfig) },
        });
        return;
      }
    }

    sendJson(res, 404, { ok: false, error: `Showcase route not found: ${req.method} ${pathname}` });
  };

  const start = async (portOverride) => {
    if (server) {
      return { port: actualPort, origin: actualOrigin };
    }
    const targetPort = portOverride !== undefined ? Number(portOverride) : Number(opts.port ?? 0);
    server = createServer((req, res) => {
      handleRequest(req, res).catch((err) => {
        if (!res.headersSent) {
          sendJson(res, 400, { ok: false, error: err?.message || String(err) });
        }
      });
    });

    await new Promise((resolvePromise, rejectPromise) => {
      server.once('error', rejectPromise);
      server.listen(targetPort, '127.0.0.1', () => resolvePromise());
    });

    const addr = server.address();
    actualPort = addr && typeof addr === 'object' ? addr.port : targetPort;
    actualOrigin = `http://127.0.0.1:${actualPort}`;
    return { port: actualPort, origin: actualOrigin };
  };

  const close = async () => {
    if (!server) return;
    server.closeAllConnections?.();
    await new Promise((r) => server.close(() => r()));
    server = null;
    actualPort = 0;
    actualOrigin = 'http://127.0.0.1:0';
  };

  const inject = async ({ method = 'GET', url = '/', headers = {}, body = null } = {}) => {
    const lowerHeaders = { host: actualPort ? `127.0.0.1:${actualPort}` : 'market.local' };
    for (const [k, v] of Object.entries(headers || {})) {
      lowerHeaders[k.toLowerCase()] = String(v);
    }
    let bodyBuf = Buffer.alloc(0);
    if (Buffer.isBuffer(body)) bodyBuf = body;
    else if (typeof body === 'string') bodyBuf = Buffer.from(body, 'utf8');
    else if (body && typeof body === 'object') {
      bodyBuf = Buffer.from(JSON.stringify(body), 'utf8');
      if (!lowerHeaders['content-type']) lowerHeaders['content-type'] = 'application/json';
    }

    const req = Readable.from(bodyBuf.length > 0 ? [bodyBuf] : []);
    req.method = String(method).toUpperCase();
    req.url = String(url);
    req.headers = lowerHeaders;
    req.destroy = () => {};

    let statusCode = 200;
    const resHeaders = {};
    const outChunks = [];
    let ended = false;
    let resolveDone;
    const donePromise = new Promise((r) => {
      resolveDone = r;
    });

    const res = {
      _isInject: true,
      headersSent: false,
      writeHead(code, hdrs = {}) {
        statusCode = code;
        this.headersSent = true;
        for (const [k, v] of Object.entries(hdrs)) resHeaders[k.toLowerCase()] = v;
        return this;
      },
      write(chunk) {
        if (chunk) outChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        return true;
      },
      end(chunk) {
        if (ended) return;
        ended = true;
        if (chunk) outChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        const rawBody = Buffer.concat(outChunks);
        const text = rawBody.toString('utf8');
        resolveDone({
          statusCode,
          headers: resHeaders,
          body: rawBody,
          text,
          json() {
            return JSON.parse(text);
          },
        });
      },
    };

    try {
      await handleRequest(req, res);
    } catch (err) {
      if (!res.headersSent) sendJson(res, 400, { ok: false, error: err?.message || String(err) });
    }
    return donePromise;
  };

  if (opts.listen === true) {
    await start();
  }

  return {
    get server() {
      return server;
    },
    get port() {
      return actualPort;
    },
    get origin() {
      return actualOrigin;
    },
    start,
    close,
    inject,
    resetState,
    getState: buildMarketState,
    getSkinPayload: () => buildHubSkinPayload(hubConfig),
  };
}

// Standalone CLI execution (`node assets/showcase/showcase-server.mjs --listen [--port 0]`)
const isCliMain =
  process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isCliMain) {
  const args = process.argv.slice(2);
  const portIdx = args.indexOf('--port');
  const port = portIdx >= 0 && args[portIdx + 1] ? Number(args[portIdx + 1]) : 0;
  const srv = await createShowcaseServer({ port, listen: true });
  console.log(
    JSON.stringify({
      ok: true,
      origin: srv.origin,
      port: srv.port,
      hubUrl: `${srv.origin}/hub?mode=prism-v26`,
      hubMarketUrl: `${srv.origin}/hub?mode=prism-v26&aux=market`,
      marketUrl: `${srv.origin}/market`,
      marketLightUrl: `${srv.origin}/market?theme=light`,
      sceneUrl: `${srv.origin}/scene/index.html`,
      healthUrl: `${srv.origin}/healthz`,
    }),
  );
  const shutdown = () => {
    srv.close().finally(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
