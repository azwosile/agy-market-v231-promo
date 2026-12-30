#!/usr/bin/env node
/**
 * High-DPI Bilibili Promo Cover Renderer for `agy-market-v231-promo`.
 *
 * Produces two independently art-directed covers via Headless Chrome/Chromium CDP Pipe:
 *   1. covers/cover-16x9.png (1920x1080) — Bilibili widescreen / homepage feed hero
 *   2. covers/cover-4x3.png  (1600x1200) — Mobile 240px thumbnail readable 4:3 card
 *
 * Calm, objective, concise copy. Zero hype words, zero viewer-facing internal terms,
 * install command locked to `npx --yes github:azwosile/agy-market`.
 * Built-in 5-box collision & bottom-right duration safe-zone (>=220x90px) assertions.
 *
 * Usage:
 *   node scripts/render-covers.mjs [--hero assets/showcase/honkai3-frame-b.png]
 *   node scripts/render-covers.mjs --smoke
 */

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

function loadVideoConfig() {
  const cfgPath = path.join(PROJECT_ROOT, 'video.config.json');
  if (fs.existsSync(cfgPath)) {
    try {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    } catch {}
  }
  return {};
}

const VIDEO_CFG = loadVideoConfig();
const TARGET_VERSION = VIDEO_CFG.targetVersion || 'v2.3.1';
const INSTALL_CMD = VIDEO_CFG.installCommand || 'npx --yes github:azwosile/agy-market';

const HERO_CANDIDATES = [
  'assets/showcase/honkai3-frame-b.png',
  'assets/showcase/honkai3-poster.png',
  'assets/showcase/honkai3-frame-a.png',
  'assets/showcase/honkai3-frame-c.png',
];

const LINUX_BROWSER_CANDIDATES = [
  '/usr/bin/google-chrome-stable',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
  '/snap/bin/chromium',
];

const MAC_BROWSER_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
];

function getWinBrowserCandidates() {
  const pf = process.env.PROGRAMFILES || 'C:\\Program Files';
  const pf86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
  return [
    path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ];
}

const LINUX_CJK_BOLD_CANDIDATES = [
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/opentype/noto/NotoSansCJKsc-Bold.otf',
  '/usr/share/fonts/truetype/noto/NotoSansSC-Bold.ttf',
];

const LINUX_CJK_REG_CANDIDATES = [
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
  '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc',
  '/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc',
  '/usr/share/fonts/opentype/noto/NotoSansCJKsc-Regular.otf',
  '/usr/share/fonts/truetype/noto/NotoSansSC-Regular.ttf',
];

const LINUX_MONO_CANDIDATES = [
  '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf',
  '/usr/share/fonts/truetype/ubuntu/UbuntuMono-B.ttf',
];

const COVER_TUNING = {
  bgPos16x9: '52% 20%',
  bgScale16x9: 1.02,
  bgPos4x3: '34% 20%',
  bgScale4x3: 1.03,
  bgBrightness: 0.96,
  bgContrast: 1.06,
  bgSaturate: 1.12,
};

function parseArgs(argv) {
  const opts = {
    hero: null,
    outDir: path.join(PROJECT_ROOT, 'covers'),
    smoke: false,
    allowPlaceholder: false,
    bgPos16x9: COVER_TUNING.bgPos16x9,
    bgPos4x3: COVER_TUNING.bgPos4x3,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--hero' && argv[i + 1]) opts.hero = argv[++i];
    else if (a.startsWith('--hero=')) opts.hero = a.slice('--hero='.length);
    else if (a === '--out-dir' && argv[i + 1]) opts.outDir = path.resolve(argv[++i]);
    else if (a.startsWith('--out-dir=')) opts.outDir = path.resolve(a.slice('--out-dir='.length));
    else if (a === '--bg-pos-16x9' && argv[i + 1]) opts.bgPos16x9 = argv[++i];
    else if (a === '--bg-pos-4x3' && argv[i + 1]) opts.bgPos4x3 = argv[++i];
    else if (a === '--smoke') opts.smoke = true;
    else if (a === '--allow-placeholder') opts.allowPlaceholder = true;
  }
  return opts;
}

function findBrowserExecutable() {
  const envBin = process.env.CHROME_BIN || process.env.CHROMIUM_BIN;
  if (envBin && fs.existsSync(envBin)) return envBin;

  const winCandidates = getWinBrowserCandidates();
  const candidates = process.platform === 'linux'
    ? [...LINUX_BROWSER_CANDIDATES, ...winCandidates]
    : process.platform === 'darwin'
      ? [...MAC_BROWSER_CANDIDATES, ...LINUX_BROWSER_CANDIDATES]
      : [...winCandidates, ...LINUX_BROWSER_CANDIDATES];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }

  if (process.platform !== 'win32') {
    for (const bin of ['google-chrome-stable', 'google-chrome', 'chromium-browser', 'chromium']) {
      try {
        const hit = execFileSync('which', [bin], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        if (hit && fs.existsSync(hit)) return hit;
      } catch {}
    }
  }
  throw new Error('No Chrome/Chromium/Edge executable found. Set CHROME_BIN or install google-chrome-stable / chromium.');
}

function resolveHeroPath(explicitHero) {
  if (explicitHero) {
    const abs = path.isAbsolute(explicitHero) ? explicitHero : path.resolve(PROJECT_ROOT, explicitHero);
    if (!fs.existsSync(abs)) throw new Error(`Hero image not found: ${abs}`);
    return abs;
  }
  for (const rel of HERO_CANDIDATES) {
    const abs = path.join(PROJECT_ROOT, rel);
    if (fs.existsSync(abs)) return abs;
  }
  return null;
}

function tryFcMatch(pattern) {
  if (process.platform === 'win32') return null;
  try {
    const out = execFileSync('fc-match', ['-f', '%{file}', pattern], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 4000,
    }).trim();
    if (out && fs.existsSync(out)) return out;
  } catch {}
  return null;
}

function findFirstExisting(paths) {
  for (const p of paths) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function findWindowsFont(filename) {
  const winDir = process.env.WINDIR || 'C:\\Windows';
  const candidate = path.join(winDir, 'Fonts', filename);
  return fs.existsSync(candidate) ? candidate : null;
}

function inspectFontDescriptor(fontPath) {
  if (!fontPath || !fs.existsSync(fontPath)) return null;
  const buf = fs.readFileSync(fontPath);
  const ext = path.extname(fontPath).toLowerCase();
  const magic = buf.subarray(0, 4).toString('ascii');

  let contentType = 'font/ttf';
  let cssFormat = "format('truetype')";
  if (ext === '.ttc' || magic === 'ttcf') {
    contentType = 'font/collection';
    cssFormat = '';
  } else if (ext === '.otf' || magic === 'OTTO') {
    contentType = 'font/otf';
    cssFormat = "format('opentype')";
  } else if (ext === '.woff2') {
    contentType = 'font/woff2';
    cssFormat = "format('woff2')";
  }
  return { path: fontPath, ext: ext || '.ttf', buf, contentType, cssFormat };
}

function discoverCrossPlatformFonts() {
  const winCjkBold = findFirstExisting([
    findWindowsFont('NotoSansSC-VF.ttf'),
    findWindowsFont('msyhbd.ttc'),
    findWindowsFont('msyh.ttc'),
  ]);
  const winCjkReg = findFirstExisting([
    findWindowsFont('NotoSansSC-VF.ttf'),
    findWindowsFont('msyh.ttc'),
  ]);
  const winMono = findFirstExisting([
    findWindowsFont('consolab.ttf'),
    findWindowsFont('consola.ttf'),
  ]);

  let cjkBoldPath = findFirstExisting(LINUX_CJK_BOLD_CANDIDATES)
    || tryFcMatch('Noto Sans CJK SC:style=Bold')
    || tryFcMatch('Noto Sans SC:style=Bold')
    || tryFcMatch(':lang=zh:weight=bold')
    || winCjkBold;

  let cjkRegPath = findFirstExisting(LINUX_CJK_REG_CANDIDATES)
    || tryFcMatch('Noto Sans CJK SC:style=Regular')
    || tryFcMatch('Noto Sans CJK SC')
    || tryFcMatch(':lang=zh')
    || winCjkReg
    || cjkBoldPath;

  if (!cjkBoldPath && cjkRegPath) cjkBoldPath = cjkRegPath;

  const monoPath = findFirstExisting(LINUX_MONO_CANDIDATES)
    || tryFcMatch('DejaVu Sans Mono:style=Bold')
    || tryFcMatch('monospace:style=Bold')
    || winMono;

  const isVariableCjk = Boolean(cjkBoldPath && /VF\.ttf$/i.test(cjkBoldPath));
  return {
    isVariableCjk,
    cjkBold: inspectFontDescriptor(cjkBoldPath),
    cjkRegular: cjkRegPath && cjkRegPath !== cjkBoldPath ? inspectFontDescriptor(cjkRegPath) : null,
    mono: inspectFontDescriptor(monoPath),
  };
}

function readPngDimensions(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) {
    throw new Error('Invalid PNG IHDR header');
  }
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function rectsOverlap(a, b, pad = 0) {
  if (!a || !b) return false;
  return !(
    a.right + pad <= b.left ||
    b.right + pad <= a.left ||
    a.bottom + pad <= b.top ||
    b.bottom + pad <= a.top
  );
}

// Built-in 5-box collision & Bilibili duration safe-zone (>=220x90px) assertions
function assertCoverGeometry(variant, width, height, meta) {
  const errors = [];
  const boxes = meta?.boxes || {};
  const { boxTop, boxHeadline, boxShowcase, boxSubCard, boxPills } = boxes;

  if (!boxTop || !boxHeadline || !boxShowcase || !boxSubCard || !boxPills) {
    throw new Error(`[${variant}] Missing required 5-box layout metrics: ${JSON.stringify(boxes)}`);
  }

  // Strictly protect bottom-right Bilibili duration pill zone (>= 220x90px; enforce 240x105px margin)
  const durationSafeZone = {
    left: width - 240,
    top: height - 105,
    right: width,
    bottom: height,
  };

  const namedBoxes = { boxTop, boxHeadline, boxShowcase, boxSubCard, boxPills };
  const keys = Object.keys(namedBoxes);
  for (let i = 0; i < keys.length; i++) {
    const kA = keys[i];
    const bA = namedBoxes[kA];
    if (bA.left < 0 || bA.top < 0 || bA.right > width || bA.bottom > height) {
      errors.push(`${kA} ${JSON.stringify(bA)} exceeds canvas bounds ${width}x${height}`);
    }
    if (rectsOverlap(bA, durationSafeZone, 0)) {
      errors.push(`${kA} ${JSON.stringify(bA)} enters Bilibili bottom-right duration safe zone ${JSON.stringify(durationSafeZone)}`);
    }
    for (let j = i + 1; j < keys.length; j++) {
      const kB = keys[j];
      const bB = namedBoxes[kB];
      if (rectsOverlap(bA, bB, 10)) {
        errors.push(`${kA} ${JSON.stringify(bA)} overlaps ${kB} ${JSON.stringify(bB)}`);
      }
    }
  }

  const minMainFont = variant === '16x9' ? 96 : 112;
  if (Number(meta?.mainTitleFontPx || 0) < minMainFont) {
    errors.push(`mainTitleFontPx (${meta?.mainTitleFontPx}) < required ${minMainFont}px for ${variant}`);
  }

  if (errors.length > 0) {
    throw new Error(`[${variant}] Cover 5-box layout assertion failed:\n  - ${errors.join('\n  - ')}`);
  }
}

class PipeTransport {
  constructor(writeStream, readStream) {
    this.writeStream = writeStream;
    this.readStream = readStream;
    this.seq = 0;
    this.pending = new Map();
    this.eventListeners = new Set();
    this.buffer = '';

    this.readStream.setEncoding('utf8');
    this.readStream.on('data', (chunk) => {
      this.buffer += chunk;
      let idx;
      while ((idx = this.buffer.indexOf('\0')) !== -1) {
        const raw = this.buffer.slice(0, idx);
        this.buffer = this.buffer.slice(idx + 1);
        if (!raw) continue;
        let msg;
        try { msg = JSON.parse(raw); } catch { continue; }
        if (msg.id) {
          const entry = this.pending.get(msg.id);
          if (entry) {
            this.pending.delete(msg.id);
            if (msg.error) entry.reject(new Error(`${entry.method}: ${msg.error.message || JSON.stringify(msg.error)}`));
            else entry.resolve(msg.result);
          }
        } else if (msg.method) {
          for (const fn of [...this.eventListeners]) fn(msg);
        }
      }
    });
  }

  onEvent(fn) {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }

  send(method, params = {}, sessionId = undefined, timeoutMs = 25000) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout on ${method} after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, {
        method,
        resolve: (res) => { clearTimeout(timer); resolve(res); },
        reject: (err) => { clearTimeout(timer); reject(err); },
      });
      const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
      this.writeStream.write(JSON.stringify(payload) + '\0');
    });
  }

  close() {
    for (const [, p] of this.pending) p.reject(new Error('CDP pipe closed'));
    this.pending.clear();
  }
}

class CdpPage {
  constructor(transport, sessionId, targetId) {
    this.transport = transport;
    this.sessionId = sessionId;
    this.targetId = targetId;
    this.listeners = new Map();
    this.requestHandler = null;
    this.consoleErrors = [];
    this.pageExceptions = [];

    this._off = this.transport.onEvent((msg) => {
      if (msg.sessionId !== this.sessionId) return;
      const { method, params } = msg;
      if (method === 'Runtime.consoleAPICalled' && params?.type === 'error') {
        const text = (params?.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(text);
      } else if (method === 'Runtime.exceptionThrown') {
        const d = params?.exceptionDetails;
        this.pageExceptions.push(d?.exception?.description || d?.text || 'Exception');
      } else if (method === 'Fetch.requestPaused' && this.requestHandler) {
        this._handleFetch(params).catch(() => {});
      }
      const set = this.listeners.get(method);
      if (set) for (const fn of [...set]) fn(params);
    });
  }

  async _handleFetch(params) {
    const { requestId, request } = params;
    try {
      const reply = await this.requestHandler(request.url);
      if (!reply) {
        await this.call('Fetch.failRequest', { requestId, errorReason: 'ConnectionRefused' });
        return;
      }
      const responseHeaders = Object.entries(reply.headers || {}).map(([name, value]) => ({ name, value: String(value) }));
      const bodyBuf = Buffer.isBuffer(reply.body) ? reply.body : Buffer.from(String(reply.body || ''), 'utf8');
      await this.call('Fetch.fulfillRequest', {
        requestId,
        responseCode: reply.status || 200,
        responseHeaders,
        body: bodyBuf.toString('base64'),
      });
    } catch (err) {
      try {
        await this.call('Fetch.fulfillRequest', {
          requestId,
          responseCode: 500,
          responseHeaders: [{ name: 'Content-Type', value: 'text/plain; charset=utf-8' }],
          body: Buffer.from(String(err?.message || err), 'utf8').toString('base64'),
        });
      } catch {}
    }
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
    return () => this.listeners.get(method)?.delete(fn);
  }

  call(method, params = {}, timeoutMs = 25000) {
    return this.transport.send(method, params, this.sessionId, timeoutMs);
  }

  async navigate(url) {
    const loaded = new Promise((resolve) => {
      const off = this.on('Page.loadEventFired', () => { off(); resolve(); });
      setTimeout(() => { off(); resolve(); }, 15000);
    });
    await this.call('Page.navigate', { url });
    await loaded;
  }

  async evaluate(expression) {
    const res = await this.call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval failed');
    }
    return res.result?.value;
  }

  async capturePng(outPath, expectedWidth, expectedHeight) {
    const res = await this.call('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
    const buf = Buffer.from(res.data, 'base64');
    const dims = readPngDimensions(buf);
    if (dims.width !== expectedWidth || dims.height !== expectedHeight) {
      throw new Error(`PNG IHDR mismatch for ${path.basename(outPath)}: got ${dims.width}x${dims.height}, expected ${expectedWidth}x${expectedHeight}`);
    }
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buf);
    return { path: outPath, width: dims.width, height: dims.height, bytes: buf.length };
  }

  dispose() {
    this._off?.();
    this.listeners.clear();
  }
}

async function launchBrowser({ width, height }) {
  const exe = findBrowserExecutable();
  const userDataDir = path.join(os.tmpdir(), `agy-v231-cover-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  fs.mkdirSync(userDataDir, { recursive: true });

  const linuxFlags = process.platform === 'linux'
    ? ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    : ['--no-sandbox', '--disable-dev-shm-usage'];

  const proc = spawn(
    exe,
    [
      '--headless=new',
      '--enable-webgl',
      '--use-gl=angle',
      '--use-angle=swiftshader-webgl',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      ...linuxFlags,
      '--no-first-run',
      '--no-default-browser-check',
      '--js-flags=--max-old-space-size=1024',
      '--disk-cache-size=67108864',
      '--media-cache-size=67108864',
      '--disable-extensions',
      '--force-device-scale-factor=1',
      '--hide-scrollbars',
      `--window-size=${width},${height}`,
      `--user-data-dir=${userDataDir}`,
      '--remote-debugging-pipe',
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'] },
  );

  let stderrTail = '';
  proc.stderr.on('data', (d) => { stderrTail = (stderrTail + d.toString('utf8')).slice(-2000); });
  const transport = new PipeTransport(proc.stdio[3], proc.stdio[4]);
  let version;
  try {
    version = await transport.send('Browser.getVersion');
  } catch (err) {
    try { proc.kill(); } catch {}
    throw new Error(`Failed to connect headless Chrome CDP pipe (${exe}): ${err.message}\n${stderrTail}`);
  }

  async function openPage({ width: w, height: h, requestHandler }) {
    const { targetId } = await transport.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await transport.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new CdpPage(transport, sessionId, targetId);
    await page.call('Page.enable');
    await page.call('Runtime.enable');
    await page.call('Emulation.setDeviceMetricsOverride', {
      width: w, height: h, deviceScaleFactor: 1, mobile: false, screenWidth: w, screenHeight: h,
    });
    if (requestHandler) {
      page.requestHandler = requestHandler;
      await page.call('Fetch.enable', { patterns: [{ urlPattern: 'http://cover.local/*' }] });
    }
    return page;
  }

  async function closePage(page) {
    if (!page) return;
    const tid = page.targetId;
    page.dispose();
    try { await transport.send('Target.closeTarget', { targetId: tid }); } catch {}
  }

  async function close() {
    try { await transport.send('Browser.close', {}, undefined, 1500); } catch {}
    transport.close();
    for (const s of proc.stdio || []) { try { s?.destroy?.(); } catch {} }
    try { proc.kill(); } catch {}
    await new Promise((r) => setTimeout(r, 150));
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  return { exe, version, openPage, closePage, close };
}

function buildMarketLogoSvg(size = 32, idSuffix = 'a') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="${size}" height="${size}" fill="none">
    <defs>
      <linearGradient id="agy_bg_${idSuffix}" x1="28" y1="28" x2="228" y2="228" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#4F46E5"/>
        <stop offset="55%" stop-color="#7C3AED"/>
        <stop offset="100%" stop-color="#06B6D4"/>
      </linearGradient>
      <linearGradient id="agy_gem_${idSuffix}" x1="72" y1="68" x2="188" y2="192" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FFFFFF"/>
        <stop offset="100%" stop-color="#E0E7FF"/>
      </linearGradient>
    </defs>
    <rect x="28" y="28" width="200" height="200" rx="46" fill="url(#agy_bg_${idSuffix})"/>
    <rect x="31" y="31" width="194" height="194" rx="43" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="3"/>
    <path d="M74 96L90 68H166L182 96C182 106 174 114 164 114C154 114 146 106 146 96C146 106 138 114 128 114C118 114 110 106 110 96C110 106 102 114 92 114C82 114 74 106 74 96Z" fill="url(#agy_gem_${idSuffix})"/>
    <path d="M84 126H172V178C172 186.837 164.837 194 156 194H100C91.163 194 84 186.837 84 178V126Z" fill="#FFFFFF" fill-opacity="0.16" stroke="#FFFFFF" stroke-width="7" stroke-linejoin="round"/>
    <path d="M128 136L146 158L128 180L110 158L128 136Z" fill="#38BDF8" stroke="#FFFFFF" stroke-width="5" stroke-linejoin="round"/>
  </svg>`;
}

function buildFontFaceCss(fonts) {
  const rules = [];
  if (fonts.cjkBold) {
    const fmt = fonts.cjkBold.cssFormat ? ` ${fonts.cjkBold.cssFormat}` : '';
    const weight = fonts.isVariableCjk ? '100 900' : (fonts.cjkRegular ? '700 900' : '400 900');
    rules.push(`@font-face { font-family: 'MarketSans'; src: url('/fonts/cjk-bold')${fmt}; font-weight: ${weight}; font-style: normal; font-display: block; }`);
  }
  if (fonts.cjkRegular) {
    const fmt = fonts.cjkRegular.cssFormat ? ` ${fonts.cjkRegular.cssFormat}` : '';
    rules.push(`@font-face { font-family: 'MarketSans'; src: url('/fonts/cjk-regular')${fmt}; font-weight: 400 600; font-style: normal; font-display: block; }`);
  }
  if (fonts.mono) {
    const fmt = fonts.mono.cssFormat ? ` ${fonts.mono.cssFormat}` : '';
    rules.push(`@font-face { font-family: 'MarketMono'; src: url('/fonts/mono')${fmt}; font-weight: 400 900; font-style: normal; font-display: block; }`);
  }
  return rules.join('\n');
}

function buildSwatchTileHtml({ name, mode, bg, fg, accent, card, hasWall }) {
  const isLight = mode === '浅色';
  const dotBorder = isLight ? '1px solid rgba(15, 23, 42, 0.30)' : '1px solid rgba(255, 255, 255, 0.35)';
  const tileClass = isLight ? 'sw-tile is-light-tile' : 'sw-tile';
  return `
    <div class="${tileClass}" style="background:${bg}; border-color:${accent}77;">
      <div class="sw-preview-bar" style="background:${card}; ${isLight ? 'border:1px solid rgba(15,23,42,0.10);' : ''}">
        <span class="sw-title" style="color:${fg};">${name}</span>
        <span class="sw-pill" style="background:${accent};"></span>
      </div>
      <div class="sw-meta-row">
        <div class="sw-dots">
          <i style="background:${bg}; border:${dotBorder};"></i>
          <i style="background:${card}; border:${dotBorder};"></i>
          <i style="background:${accent};"></i>
          <i style="background:${fg}; border:${dotBorder};"></i>
        </div>
        <div class="sw-tags">
          ${hasWall ? '<span class="sw-tag is-wall">壁纸</span>' : ''}
          <span class="sw-tag">${mode}</span>
        </div>
      </div>
    </div>
  `;
}

function buildCover16x9Html({ fonts, bgPos, bgScale, heroUrl }) {
  const W = 1920;
  const H = 1080;
  const fontFaceCss = buildFontFaceCss(fonts);

  const tilesHtml = [
    buildSwatchTileHtml({ name: 'Gemini · Carbon', mode: '深色', bg: '#0c111d', fg: '#f1f5f9', accent: '#6366f1', card: '#161e31', hasWall: true }),
    buildSwatchTileHtml({ name: 'Gemini · Helium', mode: '浅色', bg: '#eef4ff', fg: '#0f172a', accent: '#3b82f6', card: '#ffffff', hasWall: true }),
    buildSwatchTileHtml({ name: 'Van Gogh · Starry', mode: '深色', bg: '#0f172a', fg: '#fef3c7', accent: '#eab308', card: '#1e293b', hasWall: true }),
    buildSwatchTileHtml({ name: 'Cosmic · Horizon', mode: '深色', bg: '#130f26', fg: '#f5f3ff', accent: '#ec4899', card: '#211942', hasWall: true }),
  ].join('');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  ${fontFaceCss}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${W}px; height: ${H}px; overflow: hidden; background: #070914;
    font-family: 'MarketSans', 'Noto Sans CJK SC', 'Noto Sans SC', 'Microsoft YaHei UI', sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .canvas-root { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; background: #070914; }
  .hero-bg-wrap { position: absolute; inset: 0; z-index: 1; }
  .hero-bg-img {
    width: 100%; height: 100%; object-fit: cover; object-position: ${bgPos};
    transform: scale(${bgScale});
    filter: brightness(${COVER_TUNING.bgBrightness}) contrast(${COVER_TUNING.bgContrast}) saturate(${COVER_TUNING.bgSaturate});
  }
  .hero-bg-placeholder { width: 100%; height: 100%; background: linear-gradient(135deg, #102048 0%, #2a1d54 48%, #153458 100%); }
  .hero-scrim {
    position: absolute; inset: 0; z-index: 2;
    background:
      radial-gradient(ellipse 58% 64% at 24% 48%, rgba(6, 9, 22, 0.88) 0%, rgba(8, 12, 28, 0.58) 54%, transparent 100%),
      linear-gradient(90deg, rgba(6, 9, 22, 0.84) 0%, rgba(8, 12, 28, 0.44) 44%, rgba(8, 12, 28, 0.18) 100%),
      linear-gradient(180deg, rgba(6, 9, 22, 0.34) 0%, transparent 20%, transparent 72%, rgba(5, 8, 18, 0.80) 100%);
  }

  /* Box 1: Top bar */
  .box-top {
    position: absolute; z-index: 20; left: 64px; top: 56px;
    display: inline-flex; align-items: center; gap: 14px;
  }
  .top-pill {
    display: inline-flex; align-items: center; gap: 12px;
    padding: 11px 24px 11px 16px; border-radius: 999px;
    background: rgba(10, 14, 28, 0.88);
    border: 1.6px solid rgba(165, 180, 252, 0.64);
    box-shadow: 0 12px 30px rgba(0,0,0,0.52);
    color: #FFFFFF; font-size: 26px; font-weight: 800;
  }
  .top-ver-pill {
    padding: 11px 22px; border-radius: 999px;
    background: rgba(236, 72, 153, 0.28);
    border: 1.6px solid rgba(244, 114, 182, 0.72);
    color: #FCE7F3; font-size: 24px; font-weight: 800;
  }

  /* Box 2: Headline block (>= 96px main title) */
  .box-headline {
    position: absolute; z-index: 22; left: 64px; top: 186px; width: 856px;
  }
  .hl-main {
    position: relative; font-size: 98px; font-weight: 900; line-height: 1.06;
    letter-spacing: -0.02em; white-space: nowrap;
  }
  .hl-main .hl-back {
    position: absolute; left: 0; top: 0; color: #050816;
    -webkit-text-stroke: 10px rgba(5, 8, 22, 0.96);
    text-shadow: 0 12px 32px rgba(4, 6, 18, 0.98), 0 0 48px rgba(99, 102, 241, 0.45);
  }
  .hl-main .hl-front {
    position: relative;
    background: linear-gradient(180deg, #FFFFFF 0%, #E0F2FE 68%, #C7D2FE 100%);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
  }
  .hl-sub {
    margin-top: 22px; position: relative; font-size: 54px; font-weight: 900;
    line-height: 1.18; white-space: nowrap;
  }
  .hl-sub .hl-back {
    position: absolute; left: 0; top: 0; color: #050816;
    -webkit-text-stroke: 8px rgba(5, 8, 22, 0.96);
    text-shadow: 0 8px 24px rgba(4, 6, 18, 0.95), 0 0 38px rgba(236, 72, 153, 0.45);
  }
  .hl-sub .hl-front {
    position: relative;
    background: linear-gradient(92deg, #F9A8D4 0%, #FFFFFF 46%, #7DD3FC 100%);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
  }
  .hl-note {
    margin-top: 24px; display: inline-flex; align-items: center; gap: 12px;
    padding: 13px 22px; border-radius: 14px;
    background: rgba(10, 14, 28, 0.88);
    border: 1.4px solid rgba(136, 192, 208, 0.52);
    border-left: 5px solid #EC4899;
    color: #F1F5F9; font-size: 26px; font-weight: 800;
  }

  /* Box 3: 3 clean data pills on left */
  .box-pills {
    position: absolute; z-index: 22; left: 64px; top: 560px;
    display: flex; flex-direction: column; gap: 16px; width: 420px;
  }
  .stat-pill {
    display: inline-flex; align-items: center; gap: 14px;
    padding: 15px 24px; border-radius: 16px;
    background: rgba(10, 14, 28, 0.90);
    border: 1.5px solid rgba(165, 180, 252, 0.44);
    box-shadow: 0 12px 30px rgba(0, 0, 0, 0.54);
    color: #FFFFFF; font-size: 28px; font-weight: 800; white-space: nowrap;
  }
  .sp-dot { width: 13px; height: 13px; border-radius: 50%; flex-shrink: 0; }
  .sp-dot.c-sky { background: #38BDF8; box-shadow: 0 0 12px #38BDF8; }
  .sp-dot.c-pink { background: #F472B6; box-shadow: 0 0 12px #F472B6; }
  .sp-dot.c-emerald { background: #34D399; box-shadow: 0 0 12px #34D399; }

  /* Box 4: Right 3D Glass Card showing pink theme subfilters & 2x2 swatches */
  .box-showcase {
    position: absolute; z-index: 16; right: 58px; top: 96px; width: 890px; height: 670px;
    perspective: 1800px;
  }
  .showcase-card {
    width: 100%; height: 100%; border-radius: 26px; padding: 24px 26px;
    background: linear-gradient(155deg, rgba(14, 19, 34, 0.90) 0%, rgba(9, 13, 24, 0.94) 100%);
    backdrop-filter: blur(24px) saturate(175%);
    border: 1.8px solid rgba(244, 114, 182, 0.62);
    box-shadow: 0 36px 86px rgba(4, 7, 22, 0.80), 0 0 46px rgba(236, 72, 153, 0.24), inset 0 1.5px 0 rgba(255,255,255,0.42);
    transform: rotateY(-6.5deg) rotateX(2.4deg);
    display: flex; flex-direction: column; gap: 18px;
  }
  .sc-head {
    display: flex; align-items: center; justify-content: space-between;
    padding-bottom: 14px; border-bottom: 1px solid rgba(255,255,255,0.12);
  }
  .sc-brand { display: flex; align-items: center; gap: 12px; color: #FFFFFF; font-size: 22px; font-weight: 800; }
  .sc-count {
    padding: 6px 14px; border-radius: 999px;
    background: rgba(99, 102, 241, 0.28); border: 1px solid rgba(165, 180, 252, 0.56);
    color: #E0E7FF; font-family: 'MarketMono', monospace; font-size: 16px; font-weight: 800;
  }
  .sc-pink-bar { display: flex; align-items: center; gap: 12px; }
  .pk-chip {
    padding: 9px 18px; border-radius: 999px; font-size: 18px; font-weight: 800;
    background: rgba(255,255,255,0.06); border: 1.2px solid rgba(255,255,255,0.18); color: #CBD5E1;
  }
  .pk-chip.is-pink {
    background: rgba(236, 72, 153, 0.28); border-color: rgba(244, 114, 182, 0.82); color: #FCE7F3;
    box-shadow: 0 0 20px rgba(236, 72, 153, 0.34);
  }
  .sw-grid {
    flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 16px;
  }
  .sw-tile {
    border-radius: 16px; padding: 14px 16px; border: 1.5px solid rgba(255,255,255,0.22);
    display: flex; flex-direction: column; justify-content: space-between; gap: 14px;
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35);
  }
  .sw-preview-bar {
    padding: 14px 16px; border-radius: 12px;
    display: flex; align-items: center; justify-content: space-between;
  }
  .sw-title { font-size: 18px; font-weight: 800; }
  .sw-pill { width: 34px; height: 14px; border-radius: 999px; display: inline-block; }
  .sw-meta-row { display: flex; align-items: center; justify-content: space-between; }
  .sw-dots { display: flex; gap: 7px; }
  .sw-dots i { width: 14px; height: 14px; border-radius: 50%; display: inline-block; }
  .sw-tags { display: flex; gap: 6px; }
  .sw-tag {
    padding: 3px 9px; border-radius: 999px; font-size: 13px; font-weight: 800;
    background: rgba(148, 163, 184, 0.24); color: #E2E8F0;
  }
  .sw-tag.is-wall {
    background: rgba(236, 72, 153, 0.28); color: #FCE7F3; border: 1px solid rgba(244, 114, 182, 0.56);
  }
  .sw-tile.is-light-tile .sw-tag {
    background: rgba(15, 23, 42, 0.12); color: #0F172A; border: 1px solid rgba(15, 23, 42, 0.24);
  }
  .sw-tile.is-light-tile .sw-tag.is-wall {
    background: rgba(219, 39, 119, 0.16); color: #9D174D; border: 1px solid rgba(219, 39, 119, 0.48);
  }
  .sc-foot {
    padding: 12px 16px; border-radius: 12px;
    background: rgba(236, 72, 153, 0.14); border: 1px solid rgba(244, 114, 182, 0.44);
    color: #FCE7F3; font-size: 16px; font-weight: 700;
  }

  /* Box 5: Bottom-left CLI & safety card — strictly left of bottom-right 240x105px duration zone */
  .box-subcard {
    position: absolute; z-index: 20; left: 64px; bottom: 52px; width: 1520px;
    padding: 16px 24px; border-radius: 18px;
    background: rgba(9, 13, 24, 0.92);
    border: 1.4px solid rgba(136, 192, 208, 0.48);
    display: flex; align-items: center; justify-content: space-between; gap: 20px;
  }
  .cli-part {
    font-family: 'MarketMono', monospace; font-size: 24px; font-weight: 800; color: #E0F2FE;
  }
  .cli-part b { color: #34D399; margin-right: 10px; }
  .sub-meta {
    font-size: 21px; font-weight: 800; color: #CBD5E1; white-space: nowrap;
  }
</style>
</head>
<body>
  <div class="canvas-root">
    <div class="hero-bg-wrap">
      ${heroUrl ? `<img class="hero-bg-img" src="${heroUrl}" alt="" />` : `<div class="hero-bg-placeholder"></div>`}
    </div>
    <div class="hero-scrim"></div>

    <div class="box-top">
      <div class="top-pill">${buildMarketLogoSvg(32, 'c16')}<span>Antigravity 开源侧边栏插件市场</span></div>
      <div class="top-ver-pill">近一月新规全量适配</div>
    </div>

    <div class="box-headline">
      <div class="hl-main">
        <span class="hl-back" aria-hidden="true">AGY Market ${TARGET_VERSION}</span>
        <span class="hl-front">AGY Market ${TARGET_VERSION}</span>
      </div>
      <div class="hl-sub">
        <span class="hl-back" aria-hidden="true">补齐官方原生 /theme 社区画廊</span>
        <span class="hl-front">补齐官方原生 /theme 社区画廊</span>
      </div>
      <div class="hl-note">v2.43 原生主题 · 浅色模式 · 176 官方防撞 · 124px 宽屏避让</div>
    </div>

    <div class="box-pills">
      <div class="stat-pill"><span class="sp-dot c-sky"></span><span>1,366 款插件</span></div>
      <div class="stat-pill"><span class="sp-dot c-pink"></span><span>127 款原生主题</span></div>
      <div class="stat-pill"><span class="sp-dot c-emerald"></span><span>10 类能力徽章</span></div>
    </div>

    <div class="box-showcase">
      <div class="showcase-card">
        <div class="sc-head">
          <div class="sc-brand">${buildMarketLogoSvg(28, 'sc16')}<span>原生 /theme 社区主题画廊</span></div>
          <div class="sc-count">已收录 1,366</div>
        </div>
        <div class="sc-pink-bar">
          <span class="pk-chip">全部美化 181</span>
          <span class="pk-chip is-pink">原生主题 127</span>
          <span class="pk-chip is-pink">含壁纸 125</span>
        </div>
        <div class="sw-grid">${tilesHtml}</div>
        <div class="sc-foot">详情抽屉 2×2 迷你色卡 · Plugins &gt; Installed 一键 Apply · 零 CDP</div>
      </div>
    </div>

    <div class="box-subcard">
      <div class="cli-part"><b>$</b>${INSTALL_CMD}</div>
      <div class="sub-meta">开源 MIT · 静态安全门禁 · 独立社区项目</div>
    </div>
  </div>
</body>
</html>`;
}

function buildCover4x3Html({ fonts, bgPos, bgScale, heroUrl }) {
  const W = 1600;
  const H = 1200;
  const fontFaceCss = buildFontFaceCss(fonts);

  const barTiles = [
    buildSwatchTileHtml({ name: 'Gemini Carbon', mode: '深色', bg: '#0c111d', fg: '#f1f5f9', accent: '#6366f1', card: '#161e31', hasWall: true }),
    buildSwatchTileHtml({ name: 'Gemini Helium', mode: '浅色', bg: '#eef4ff', fg: '#0f172a', accent: '#3b82f6', card: '#ffffff', hasWall: true }),
    buildSwatchTileHtml({ name: 'Van Gogh', mode: '深色', bg: '#0f172a', fg: '#fef3c7', accent: '#eab308', card: '#1e293b', hasWall: true }),
    buildSwatchTileHtml({ name: 'Cosmic', mode: '深色', bg: '#130f26', fg: '#f5f3ff', accent: '#ec4899', card: '#211942', hasWall: true }),
  ].join('');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  ${fontFaceCss}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${W}px; height: ${H}px; overflow: hidden; background: #070914;
    font-family: 'MarketSans', 'Noto Sans CJK SC', 'Noto Sans SC', 'Microsoft YaHei UI', sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .canvas-root { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; background: #070914; }
  .hero-bg-wrap { position: absolute; inset: 0; z-index: 1; }
  .hero-bg-img {
    width: 100%; height: 100%; object-fit: cover; object-position: ${bgPos};
    transform: scale(${bgScale});
    filter: brightness(0.88) contrast(1.08) saturate(1.10);
  }
  .hero-bg-placeholder { width: 100%; height: 100%; background: linear-gradient(135deg, #102048 0%, #2a1d54 48%, #153458 100%); }
  .hero-scrim {
    position: absolute; inset: 0; z-index: 2;
    background:
      linear-gradient(180deg, rgba(6, 9, 22, 0.86) 0%, rgba(8, 12, 28, 0.62) 48%, rgba(6, 9, 22, 0.88) 100%);
  }

  /* Box 1: Clean top brand tag */
  .box-top {
    position: absolute; z-index: 20; left: 64px; top: 44px;
    display: inline-flex; align-items: center; gap: 14px;
    padding: 11px 24px 11px 16px; border-radius: 999px;
    background: rgba(10, 14, 28, 0.90);
    border: 1.6px solid rgba(165, 180, 252, 0.62);
    color: #FFFFFF; font-size: 28px; font-weight: 800;
  }

  /* Box 2: Giant mobile-readable title (>=112px) */
  .box-headline {
    position: absolute; z-index: 22; left: 64px; top: 146px; width: 1472px;
  }
  .hl-main {
    position: relative; font-size: 118px; font-weight: 900; line-height: 1.06;
    letter-spacing: -0.02em; white-space: nowrap;
  }
  .hl-main .hl-back {
    position: absolute; left: 0; top: 0; color: #050816;
    -webkit-text-stroke: 12px rgba(5, 8, 22, 0.96);
    text-shadow: 0 14px 36px rgba(4, 6, 18, 0.98), 0 0 54px rgba(99, 102, 241, 0.50);
  }
  .hl-main .hl-front {
    position: relative;
    background: linear-gradient(180deg, #FFFFFF 0%, #E0F2FE 68%, #C7D2FE 100%);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
  }

  /* Box 3: Middle bold highlight (2 big lines readable at 240px thumbnail) */
  .box-pills {
    position: absolute; z-index: 22; left: 64px; top: 320px; width: 1472px;
    display: flex; flex-direction: column; gap: 16px;
  }
  .mid-line-1 {
    position: relative; font-size: 86px; font-weight: 900; line-height: 1.10; white-space: nowrap;
  }
  .mid-line-1 .hl-back {
    position: absolute; left: 0; top: 0; color: #050816;
    -webkit-text-stroke: 10px rgba(5, 8, 22, 0.96);
    text-shadow: 0 10px 28px rgba(4, 6, 18, 0.96);
  }
  .mid-line-1 .hl-front {
    position: relative;
    background: linear-gradient(92deg, #F9A8D4 0%, #FFFFFF 52%, #7DD3FC 100%);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
  }
  .mid-line-2 {
    position: relative; font-size: 68px; font-weight: 900; line-height: 1.12; white-space: nowrap;
    color: #E0F2FE; text-shadow: 0 8px 24px rgba(4, 6, 18, 0.96);
  }

  /* Box 4: Clean swatch preview bar */
  .box-showcase {
    position: absolute; z-index: 18; left: 64px; top: 586px; width: 1472px; height: 390px;
    border-radius: 26px; padding: 24px 28px;
    background: rgba(11, 16, 30, 0.92);
    backdrop-filter: blur(22px);
    border: 1.8px solid rgba(244, 114, 182, 0.62);
    box-shadow: 0 28px 68px rgba(0, 0, 0, 0.72), 0 0 42px rgba(236, 72, 153, 0.24);
    display: flex; flex-direction: column; gap: 18px;
  }
  .bar-head {
    display: flex; align-items: center; justify-content: space-between;
  }
  .bar-title { font-size: 32px; font-weight: 900; color: #FCE7F3; }
  .bar-pill {
    padding: 8px 20px; border-radius: 999px; font-size: 24px; font-weight: 800;
    background: rgba(236, 72, 153, 0.28); border: 1.4px solid rgba(244, 114, 182, 0.80); color: #FCE7F3;
  }
  .bar-grid { flex: 1; display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
  .sw-tile {
    border-radius: 16px; padding: 14px 15px; border: 1.5px solid rgba(255,255,255,0.22);
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .sw-preview-bar {
    padding: 14px 14px; border-radius: 12px;
    display: flex; align-items: center; justify-content: space-between;
  }
  .sw-title { font-size: 20px; font-weight: 800; }
  .sw-pill { width: 28px; height: 12px; border-radius: 999px; display: inline-block; }
  .sw-meta-row { display: flex; align-items: center; justify-content: space-between; }
  .sw-dots { display: flex; gap: 6px; }
  .sw-dots i { width: 14px; height: 14px; border-radius: 50%; display: inline-block; }
  .sw-tags { display: flex; gap: 5px; }
  .sw-tag {
    padding: 3px 8px; border-radius: 999px; font-size: 14px; font-weight: 800;
    background: rgba(148, 163, 184, 0.24); color: #E2E8F0;
  }
  .sw-tag.is-wall {
    background: rgba(236, 72, 153, 0.28); color: #FCE7F3; border: 1px solid rgba(244, 114, 182, 0.56);
  }
  .sw-tile.is-light-tile .sw-tag {
    background: rgba(15, 23, 42, 0.12); color: #0F172A; border: 1px solid rgba(15, 23, 42, 0.24);
  }
  .sw-tile.is-light-tile .sw-tag.is-wall {
    background: rgba(219, 39, 119, 0.16); color: #9D174D; border: 1px solid rgba(219, 39, 119, 0.48);
  }

  /* Box 5: Bottom-left clean CLI bar — strictly clear of bottom-right 240x105px duration zone */
  .box-subcard {
    position: absolute; z-index: 20; left: 64px; bottom: 52px; width: 1240px;
    padding: 16px 26px; border-radius: 18px;
    background: rgba(9, 13, 24, 0.92);
    border: 1.5px solid rgba(136, 192, 208, 0.50);
    font-family: 'MarketMono', monospace; font-size: 28px; font-weight: 800; color: #E0F2FE;
  }
  .box-subcard b { color: #34D399; margin-right: 12px; }
</style>
</head>
<body>
  <div class="canvas-root">
    <div class="hero-bg-wrap">
      ${heroUrl ? `<img class="hero-bg-img" src="${heroUrl}" alt="" />` : `<div class="hero-bg-placeholder"></div>`}
    </div>
    <div class="hero-scrim"></div>

    <div class="box-top">${buildMarketLogoSvg(34, 'c43')}<span>Antigravity 开源侧边栏插件市场</span></div>

    <div class="box-headline">
      <div class="hl-main">
        <span class="hl-back" aria-hidden="true">AGY Market ${TARGET_VERSION}</span>
        <span class="hl-front">AGY Market ${TARGET_VERSION}</span>
      </div>
    </div>

    <div class="box-pills">
      <div class="mid-line-1">
        <span class="hl-back" aria-hidden="true">原生 /theme 主题画廊</span>
        <span class="hl-front">原生 /theme 主题画廊</span>
      </div>
      <div class="mid-line-2">1,366 款开源扩展 · 127 款原生主题</div>
    </div>

    <div class="box-showcase">
      <div class="bar-head">
        <span class="bar-title">真实社区主题色卡预览 · 零 CDP Apply</span>
        <span class="bar-pill">125 款含原生壁纸</span>
      </div>
      <div class="bar-grid">${barTiles}</div>
    </div>

    <div class="box-subcard"><b>$</b>${INSTALL_CMD}</div>
  </div>
</body>
</html>`;
}

async function renderCovers(opts) {
  const heroPath = resolveHeroPath(opts.hero);
  if (!heroPath && !opts.allowPlaceholder && !opts.smoke) {
    throw new Error(`No sanitized hero frame found in assets/showcase/ (${HERO_CANDIDATES.join(', ')}). Pass --hero <path> or run scripts/prepare-assets.mjs.`);
  }

  const fonts = discoverCrossPlatformFonts();
  const heroBuf = heroPath ? fs.readFileSync(heroPath) : null;
  const browser = await launchBrowser({ width: 1920, height: 1200 });
  const results = [];

  try {
    const jobs = [
      {
        variant: '16x9',
        width: 1920,
        height: 1080,
        html: buildCover16x9Html({ fonts, bgPos: opts.bgPos16x9, bgScale: COVER_TUNING.bgScale16x9, heroUrl: heroBuf ? '/assets/hero.png' : null }),
        outFile: path.join(opts.outDir, 'cover-16x9.png'),
      },
      {
        variant: '4x3',
        width: 1600,
        height: 1200,
        html: buildCover4x3Html({ fonts, bgPos: opts.bgPos4x3, bgScale: COVER_TUNING.bgScale4x3, heroUrl: heroBuf ? '/assets/hero.png' : null }),
        outFile: path.join(opts.outDir, 'cover-4x3.png'),
      },
    ];

    for (const job of jobs) {
      const page = await browser.openPage({
        width: job.width,
        height: job.height,
        requestHandler: async (url) => {
          const u = new URL(url);
          if (u.pathname === '/cover') return { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: job.html };
          if (u.pathname === '/assets/hero.png' && heroBuf) return { status: 200, headers: { 'Content-Type': 'image/png' }, body: heroBuf };
          if (u.pathname === '/fonts/cjk-bold' && fonts.cjkBold) return { status: 200, headers: { 'Content-Type': fonts.cjkBold.contentType }, body: fonts.cjkBold.buf };
          if (u.pathname === '/fonts/cjk-regular' && fonts.cjkRegular) return { status: 200, headers: { 'Content-Type': fonts.cjkRegular.contentType }, body: fonts.cjkRegular.buf };
          if (u.pathname === '/fonts/mono' && fonts.mono) return { status: 200, headers: { 'Content-Type': fonts.mono.contentType }, body: fonts.mono.buf };
          return { status: 404, headers: { 'Content-Type': 'text/plain' }, body: 'Not found' };
        },
      });

      await page.navigate('http://cover.local/cover');
      const meta = await page.evaluate(`(async () => {
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        const imgs = [...document.querySelectorAll('img')];
        await Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r; })));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const box = (sel) => {
          const r = document.querySelector(sel)?.getBoundingClientRect();
          return r ? { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) } : null;
        };
        const hlEl = document.querySelector('.hl-main');
        const mainTitleFontPx = hlEl ? parseFloat(getComputedStyle(hlEl).fontSize || '0') : 0;
        return {
          mainTitleFontPx,
          loadedFonts: document.fonts ? [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family) : [],
          boxes: {
            boxTop: box('.box-top'),
            boxHeadline: box('.box-headline'),
            boxShowcase: box('.box-showcase'),
            boxSubCard: box('.box-subcard'),
            boxPills: box('.box-pills'),
          },
        };
      })()`);

      assertCoverGeometry(job.variant, job.width, job.height, meta);
      const shot = await page.capturePng(job.outFile, job.width, job.height);
      results.push({
        variant: job.variant,
        ...shot,
        mainTitleFontPx: meta.mainTitleFontPx,
        loadedFonts: [...new Set(meta.loadedFonts || [])],
        boxes: meta.boxes,
        consoleErrors: page.consoleErrors,
        pageExceptions: page.pageExceptions,
      });
      await browser.closePage(page);
    }
  } finally {
    await browser.close();
  }

  return {
    platform: process.platform,
    browser: browser.version.product,
    targetVersion: TARGET_VERSION,
    installCommand: INSTALL_CMD,
    fontsDiscovered: {
      cjkBold: fonts.cjkBold?.path ? path.basename(fonts.cjkBold.path) : null,
      cjkRegular: fonts.cjkRegular?.path ? path.basename(fonts.cjkRegular.path) : null,
      mono: fonts.mono?.path ? path.basename(fonts.mono.path) : null,
    },
    heroFile: heroPath ? path.basename(heroPath) : '(placeholder)',
    results,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.smoke) {
    opts.outDir = path.join(os.tmpdir(), `agy-v231-cover-smoke-${Date.now()}`);
    opts.allowPlaceholder = true;
  }
  const summary = await renderCovers(opts);
  console.log(JSON.stringify(summary, null, 2));
  if (opts.smoke) {
    fs.rmSync(opts.outDir, { recursive: true, force: true });
  }
}
