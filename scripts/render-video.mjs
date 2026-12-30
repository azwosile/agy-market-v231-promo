#!/usr/bin/env node
/**
 * Deterministic Frame-Accurate Headless Chromium (WebGL2) + FFmpeg Video Renderer
 * for `agy-market-v231-promo`.
 *
 * Produces 1920x1080 @ 60fps H.264 High@4.2 yuv420p (bt709) + 192kbps AAC master video.
 * - Reads `video.config.json` for `outputMp4`, `stillCount`, `projectSlug`, `resolution`.
 * - No CDP dark color-scheme override so Act 4 light mode renders authentically.
 * - `127.0.0.1` loopback HTTP primary transport (automatic CDP `Fetch.enable` fallback).
 * - 8-chunk checkpointed resumable rendering + `--benchmark` probing `gl=egl` & `h264_nvenc`.
 * - `audio/timeline.json` is the SOLE duration truth (ignores raw ADTS `.aac` ffprobe drift).
 *
 * Usage:
 *   node scripts/render-video.mjs --benchmark
 *   node scripts/render-video.mjs --preview-stills=out/stills
 *   node scripts/render-video.mjs --workers=2 --fps=60 --quality=94
 *   node scripts/render-video.mjs --gl=auto|egl|hw|swift
 */

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ORIGIN = 'http://market.local';
const SCENE_ENTRY_URL = `${ORIGIN}/scene/index.html`;

function loadVideoConfig() {
  const cfgPath = path.join(ROOT_DIR, 'video.config.json');
  if (fs.existsSync(cfgPath)) {
    try {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    } catch {}
  }
  return {};
}

const VIDEO_CFG = loadVideoConfig();
const PROJECT_SLUG = VIDEO_CFG.projectSlug || 'agy-market-v231-promo';
const DEFAULT_OUTPUT_MP4 = path.resolve(ROOT_DIR, VIDEO_CFG.outputMp4 || 'out/agy-market-v231-promo.mp4');
const DEFAULT_STILL_COUNT = Number(VIDEO_CFG.stillCount || 15);
const DEFAULT_FPS = Number(VIDEO_CFG.resolution?.fps || 60);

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

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

const DEFAULT_15_SHOT_IDS = [
  '01_hook_positioning',
  '02_month_sync',
  '03_aurora_scale',
  '04_theme_gap',
  '05_theme_filter',
  '06_theme_drawer',
  '07_theme_gate',
  '08_light_badges',
  '09_mcp_apps',
  '10_url_preflight',
  '11_conflicts_review',
  '12_review_clearance',
  '13_prism_cameo',
  '14_upgrade_install',
  '15_opensource_cta',
];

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

function parseArgs(argv) {
  const cpuCount = os.cpus()?.length || 2;
  // Conservative default workers: 1 on Windows/macOS laptops to keep RAM low, 2..4 on Linux Colab VMs
  const defaultWorkers = process.platform === 'linux'
    ? (cpuCount >= 8 ? 4 : 2)
    : 1;

  const opts = {
    fps: DEFAULT_FPS,
    workers: defaultWorkers,
    gl: 'auto',
    quality: 94,
    benchmark: false,
    previewStills: null,
    out: DEFAULT_OUTPUT_MP4,
    maxFrames: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--benchmark') opts.benchmark = true;
    else if (arg === '--preview-stills' && argv[i + 1]) opts.previewStills = path.resolve(argv[++i]);
    else if (arg.startsWith('--preview-stills=')) opts.previewStills = path.resolve(arg.slice('--preview-stills='.length));
    else if (arg === '--fps' && argv[i + 1]) opts.fps = Math.max(15, Math.min(60, Number(argv[++i]) || DEFAULT_FPS));
    else if (arg.startsWith('--fps=')) opts.fps = Math.max(15, Math.min(60, Number(arg.slice('--fps='.length)) || DEFAULT_FPS));
    else if (arg === '--workers' && argv[i + 1]) opts.workers = Math.max(1, Math.min(6, Number(argv[++i]) || defaultWorkers));
    else if (arg.startsWith('--workers=')) opts.workers = Math.max(1, Math.min(6, Number(arg.slice('--workers='.length)) || defaultWorkers));
    else if (arg === '--gl' && argv[i + 1]) opts.gl = argv[++i];
    else if (arg.startsWith('--gl=')) opts.gl = arg.slice('--gl='.length);
    else if (arg === '--quality' && argv[i + 1]) opts.quality = Math.max(80, Math.min(100, Number(argv[++i]) || 94));
    else if (arg.startsWith('--quality=')) opts.quality = Math.max(80, Math.min(100, Number(arg.slice('--quality='.length)) || 94));
    else if (arg === '--out' && argv[i + 1]) opts.out = path.resolve(argv[++i]);
    else if (arg.startsWith('--out=')) opts.out = path.resolve(arg.slice('--out='.length));
    else if (arg === '--max-frames' && argv[i + 1]) opts.maxFrames = Math.max(1, Number(argv[++i]) || 1);
    else if (arg.startsWith('--max-frames=')) opts.maxFrames = Math.max(1, Number(arg.slice('--max-frames='.length)) || 1);
  }
  return opts;
}

function readPngDimensions(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) {
    throw new Error('Invalid PNG IHDR header');
  }
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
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

  send(method, params = {}, sessionId = undefined, timeoutMs = 120000) {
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

async function createIsolatedShowcase() {
  const srvPath = path.join(ROOT_DIR, 'assets', 'showcase', 'showcase-server.mjs');
  if (!fs.existsSync(srvPath)) {
    throw new Error(`Missing showcase server: ${srvPath}`);
  }
  const mod = await import(pathToFileURL(srvPath).href);
  if (typeof mod.createShowcaseServer !== 'function') {
    throw new Error('assets/showcase/showcase-server.mjs does not export createShowcaseServer');
  }
  return mod.createShowcaseServer({ port: 0 });
}

function resolveHonkaiFramesDir() {
  const localDir = path.join(ROOT_DIR, 'assets', 'showcase', 'honkai3-frames');
  if (fs.existsSync(localDir) && fs.readdirSync(localDir).some((f) => /^\d+\.jpg$/i.test(f))) {
    return localDir;
  }
  const siblingIntro = path.resolve(ROOT_DIR, '..', 'agy-market-intro', 'assets', 'showcase', 'honkai3-frames');
  if (fs.existsSync(siblingIntro) && fs.readdirSync(siblingIntro).some((f) => /^\d+\.jpg$/i.test(f))) {
    return siblingIntro;
  }
  const siblingPrism = path.resolve(ROOT_DIR, '..', 'agy-wallpaper-prism-intro', 'assets', 'showcase', 'honkai3-frames');
  if (fs.existsSync(siblingPrism) && fs.readdirSync(siblingPrism).some((f) => /^\d+\.jpg$/i.test(f))) {
    return siblingPrism;
  }
  return localDir;
}

function countHonkaiFrames(framesDir) {
  if (!framesDir || !fs.existsSync(framesDir)) return 0;
  return fs.readdirSync(framesDir).filter((f) => /^\d+\.jpg$/i.test(f)).length;
}

// CDP Fetch fallback router handling http://market.local/* purely in-memory via showcaseSrv.inject
function createRouter(showcaseSrv, honkaiFramesDir, honkaiFrameCount) {
  const safeRead = (baseDir, relPath) => {
    const abs = path.resolve(baseDir, relPath.replace(/^\/+/, ''));
    if (!abs.startsWith(path.resolve(baseDir))) return null;
    if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) return null;
    const ext = path.extname(abs).toLowerCase();
    return {
      status: 200,
      headers: {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
      body: fs.readFileSync(abs),
    };
  };

  return async ({ url, method, headers, postData }) => {
    const u = new URL(url);
    const p = decodeURIComponent(u.pathname);

    if (p === '/' || p === '/scene' || p === '/scene/') {
      return safeRead(path.join(ROOT_DIR, 'scene'), 'index.html');
    }
    if (p.startsWith('/scene/')) {
      return safeRead(path.join(ROOT_DIR, 'scene'), p.slice('/scene/'.length))
        || { status: 404, headers: { 'Content-Type': 'text/plain' }, body: Buffer.from('Not found') };
    }
    if (p.startsWith('/audio/')) {
      return safeRead(path.join(ROOT_DIR, 'audio'), p.slice('/audio/'.length))
        || { status: 404, headers: { 'Content-Type': 'text/plain' }, body: Buffer.from('Not found') };
    }
    if (p.startsWith('/docs/')) {
      return safeRead(path.join(ROOT_DIR, 'docs'), p.slice('/docs/'.length))
        || { status: 404, headers: { 'Content-Type': 'text/plain' }, body: Buffer.from('Not found') };
    }
    if (p === '/api/events') {
      return {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
        body: Buffer.from(': deterministic-render\n\n', 'utf8'),
      };
    }
    if (p === '/media/honkai3-meta.json') {
      return {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: Buffer.from(JSON.stringify({
          totalFrames: honkaiFrameCount,
          frameCount: honkaiFrameCount,
          startIndex: 0,
          fps: 60,
        })),
      };
    }
    if (p.startsWith('/media/honkai3-frames/')) {
      const hit = safeRead(honkaiFramesDir, p.slice('/media/honkai3-frames/'.length));
      if (hit) return hit;
    }

    const resp = await showcaseSrv.inject({
      method: method || 'GET',
      url: u.pathname + u.search,
      headers: { ...(headers || {}), host: 'market.local' },
      body: postData,
    });
    return {
      status: resp.statusCode || 200,
      headers: resp.headers || {},
      body: resp.body,
    };
  };
}

function buildGlFlags(resolvedGlMode) {
  if (resolvedGlMode === 'swift') {
    return [
      '--enable-webgl',
      '--use-gl=angle',
      '--use-angle=swiftshader-webgl',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ];
  }
  if (resolvedGlMode === 'egl') {
    return [
      '--enable-webgl',
      '--use-gl=angle',
      '--use-angle=gl-egl',
      '--enable-gpu-rasterization',
      '--ignore-gpu-blocklist',
    ];
  }
  return ['--enable-webgl', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'];
}

const NVIDIA_EGL_LIB = '/usr/lib64-nvidia/libEGL_nvidia.so.0';
const NVIDIA_EGL_ICD = '/usr/share/glvnd/egl_vendor.d/10_nvidia.json';
const NVIDIA_ENCODE_LIB = '/usr/lib64-nvidia/libnvidia-encode.so.1';

// 127.0.0.1 loopback HTTP primary transport; falls back cleanly to CDP Fetch.enable if bind is restricted
async function prepareShowcaseTransport(showcaseSrv, honkaiFramesDir, honkaiFrameCount) {
  if (typeof showcaseSrv.start === 'function') {
    try {
      const started = await showcaseSrv.start(0);
      const port = started?.port || showcaseSrv.port;
      if (port > 0) {
        return {
          mode: 'loopback',
          entryUrl: `http://127.0.0.1:${port}/scene/index.html`,
          router: null,
        };
      }
    } catch (err) {
      console.warn(`[render-video] Loopback bind unavailable (${err.message}); falling back to CDP Fetch.enable.`);
    }
  }
  return {
    mode: 'cdp-fetch',
    entryUrl: SCENE_ENTRY_URL,
    router: createRouter(showcaseSrv, honkaiFramesDir, honkaiFrameCount),
  };
}

function buildBrowserSpawnEnv() {
  const env = { ...process.env };
  if (process.platform === 'linux' && (fs.existsSync(NVIDIA_EGL_LIB) || fs.existsSync(NVIDIA_ENCODE_LIB))) {
    const prevLd = env.LD_LIBRARY_PATH || '';
    if (!prevLd.split(':').includes('/usr/lib64-nvidia')) {
      env.LD_LIBRARY_PATH = prevLd ? `/usr/lib64-nvidia:${prevLd}` : '/usr/lib64-nvidia';
    }
    if (fs.existsSync(NVIDIA_EGL_LIB)) {
      if (!fs.existsSync(NVIDIA_EGL_ICD)) {
        try {
          fs.mkdirSync(path.dirname(NVIDIA_EGL_ICD), { recursive: true });
          fs.writeFileSync(
            NVIDIA_EGL_ICD,
            JSON.stringify({ file_format_version: '1.0.0', ICD: { library_path: NVIDIA_EGL_LIB } }, null, 2) + '\n',
            'utf8',
          );
        } catch {}
      }
      if (fs.existsSync(NVIDIA_EGL_ICD) && !env.__EGL_VENDOR_LIBRARY_FILENAMES) {
        env.__EGL_VENDOR_LIBRARY_FILENAMES = NVIDIA_EGL_ICD;
      }
      if (!env.EGL_PLATFORM) {
        env.EGL_PLATFORM = 'surfaceless';
      }
    }
  }
  return env;
}

async function launchWorkerBrowserOnce({ resolvedGlMode, entryUrl = SCENE_ENTRY_URL, router = null, bootConfig, workerIdx = 0 }) {
  const exe = findBrowserExecutable();
  const userDataDir = path.join(
    os.tmpdir(),
    `${PROJECT_SLUG}-render-${process.pid}-${workerIdx}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  );
  fs.mkdirSync(userDataDir, { recursive: true });

  const platformFlags = process.platform === 'linux'
    ? ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    : ['--no-sandbox', '--disable-dev-shm-usage'];

  const glFlags = buildGlFlags(resolvedGlMode);
  const spawnEnv = buildBrowserSpawnEnv();

  const proc = spawn(
    exe,
    [
      '--headless=new',
      ...platformFlags,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--js-flags=--max-old-space-size=1024',
      '--disk-cache-size=67108864',
      '--media-cache-size=67108864',
      '--aggressive-cache-discard',
      '--disable-extensions',
      '--force-device-scale-factor=1',
      '--hide-scrollbars',
      '--autoplay-policy=no-user-gesture-required',
      '--window-size=1920,1080',
      `--user-data-dir=${userDataDir}`,
      '--remote-debugging-pipe',
      ...glFlags,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'], env: spawnEnv },
  );

  let stderrTail = '';
  proc.stderr.on('data', (d) => { stderrTail = (stderrTail + d.toString('utf8')).slice(-2500); });
  const tr = new PipeTransport(proc.stdio[3], proc.stdio[4]);

  async function cleanup() {
    try { await tr.send('Browser.close', {}, undefined, 2000); } catch {}
    tr.close();
    for (const s of proc.stdio || []) { try { s?.destroy?.(); } catch {} }
    try { proc.kill(); } catch {}
    await new Promise((r) => setTimeout(r, 250));
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  let sessionId;
  const errors = [];
  let off = () => {};

  try {
    await tr.send('Browser.getVersion');
    const { targetId } = await tr.send('Target.createTarget', { url: 'about:blank' });
    const attached = await tr.send('Target.attachToTarget', { targetId, flatten: true });
    sessionId = attached.sessionId;

    off = tr.onEvent((msg) => {
      if (msg.sessionId !== sessionId) return;
      if (msg.method === 'Runtime.exceptionThrown') {
        errors.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'Page exception');
      } else if (router && msg.method === 'Fetch.requestPaused') {
        const { requestId, request } = msg.params;
        const postData = request.postData ? Buffer.from(request.postData, 'utf8') : null;
        Promise.resolve(router({
          url: request.url,
          method: request.method || 'GET',
          headers: request.headers || {},
          postData,
        }))
          .then((reply) => {
            const responseHeaders = [];
            for (const [k, v] of Object.entries(reply?.headers || {})) {
              if (v === undefined || v === null) continue;
              if (Array.isArray(v)) {
                for (const item of v) responseHeaders.push({ name: k, value: String(item) });
              } else {
                responseHeaders.push({ name: k, value: String(v) });
              }
            }
            const bodyBuf = Buffer.isBuffer(reply?.body) ? reply.body : Buffer.from(String(reply?.body || ''), 'utf8');
            return tr.send('Fetch.fulfillRequest', {
              requestId,
              responseCode: reply?.status || 200,
              responseHeaders,
              body: bodyBuf.toString('base64'),
            }, sessionId);
          })
          .catch(() => {
            tr.send('Fetch.failRequest', { requestId, errorReason: 'Failed' }, sessionId).catch(() => {});
          });
      }
    });

    await tr.send('Page.enable', {}, sessionId);
    await tr.send('Runtime.enable', {}, sessionId);
    await tr.send('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
      mobile: false,
      screenWidth: 1920,
      screenHeight: 1080,
    }, sessionId);
    // Intentionally omit CDP dark media emulation so Act 4 light mode (`data-theme="light"`) renders authentically.
    if (router) {
      await tr.send('Fetch.enable', { patterns: [{ urlPattern: `${ORIGIN}/*` }] }, sessionId);
    }
    await tr.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.__BOOT_CONFIG = ${JSON.stringify(bootConfig)};`,
    }, sessionId);

    const loadDone = new Promise((resolve) => {
      const offLoad = tr.onEvent((m) => {
        if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') {
          offLoad();
          resolve();
        }
      });
      setTimeout(() => { offLoad(); resolve(); }, 20000);
    });

    await tr.send('Page.navigate', { url: entryUrl }, sessionId);
    await loadDone;

    const bootEv = await tr.send('Runtime.evaluate', {
      expression: 'window.__bootPromise',
      awaitPromise: true,
      returnByValue: true,
    }, sessionId, 120000);
    if (bootEv.exceptionDetails) {
      throw new Error(`Scene boot failed: ${bootEv.exceptionDetails.exception?.description || bootEv.exceptionDetails.text}`);
    }
    const bootInfo = bootEv.result?.value || {};

    async function evaluate(expression, timeoutMs = 120000) {
      const ev = await tr.send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      }, sessionId, timeoutMs);
      if (ev.exceptionDetails) {
        throw new Error(`Eval error: ${ev.exceptionDetails.exception?.description || ev.exceptionDetails.text}`);
      }
      return ev.result?.value;
    }

    async function setTime(tSec) {
      const ev = await tr.send('Runtime.evaluate', {
        expression: `window.__setTime(${tSec.toFixed(6)})`,
        awaitPromise: true,
        returnByValue: true,
      }, sessionId, 120000);
      if (ev.exceptionDetails) {
        throw new Error(`__setTime(${tSec}) error: ${ev.exceptionDetails.exception?.description || ev.exceptionDetails.text}`);
      }
    }

    async function captureJpeg(quality = 94) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await tr.send('Page.captureScreenshot', {
            format: 'jpeg',
            quality,
            fromSurface: true,
            captureBeyondViewport: false,
          }, sessionId, 120000);
          return Buffer.from(res.data, 'base64');
        } catch (err) {
          if (attempt === 1) throw err;
          await new Promise((r) => setTimeout(r, 250));
        }
      }
    }

    async function capturePng() {
      const res = await tr.send('Page.captureScreenshot', {
        format: 'png',
        fromSurface: true,
        captureBeyondViewport: false,
      }, sessionId, 120000);
      return Buffer.from(res.data, 'base64');
    }

    async function close() {
      off();
      await cleanup();
    }

    return { resolvedGlMode, bootInfo, evaluate, setTime, captureJpeg, capturePng, close, errors };
  } catch (err) {
    off();
    await cleanup();
    const detail = stderrTail ? `\n[chrome stderr tail] ${stderrTail.slice(-600)}` : '';
    throw new Error(`Chromium launch (${resolvedGlMode}) failed: ${err.message}${detail}`);
  }
}

async function launchWorkerBrowser({ glMode = 'auto', entryUrl = SCENE_ENTRY_URL, router = null, bootConfig, workerIdx = 0 }) {
  const wantSwift = glMode === 'swift';
  const primaryMode = wantSwift
    ? 'swift'
    : (process.platform === 'linux' ? 'egl' : (glMode === 'egl' ? 'egl' : 'hw'));

  if (primaryMode === 'swift') {
    return launchWorkerBrowserOnce({ resolvedGlMode: 'swift', entryUrl, router, bootConfig, workerIdx });
  }

  try {
    const worker = await launchWorkerBrowserOnce({ resolvedGlMode: primaryMode, entryUrl, router, bootConfig, workerIdx });
    const webglMode = String(worker.bootInfo?.webglMode || '');
    const needsFallback = webglMode && webglMode !== 'webgl2';
    if (needsFallback && (glMode === 'auto' || glMode === 'egl')) {
      console.warn(
        `[render-video] Worker ${workerIdx}: ${primaryMode} did not initialize WebGL2 (got "${webglMode}"), falling back cleanly to swiftshader-webgl.`,
      );
      await worker.close();
      return launchWorkerBrowserOnce({ resolvedGlMode: 'swift', entryUrl, router, bootConfig, workerIdx });
    }
    return worker;
  } catch (err) {
    if (glMode === 'auto' || glMode === 'egl') {
      console.warn(
        `[render-video] Worker ${workerIdx}: ${primaryMode} failed (${err.message.split('\n')[0]}), falling back cleanly to swiftshader-webgl.`,
      );
      return launchWorkerBrowserOnce({ resolvedGlMode: 'swift', entryUrl, router, bootConfig, workerIdx });
    }
    throw err;
  }
}

function runFfmpeg(args, env = undefined) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'], ...(env ? { env } : {}) });
    let err = '';
    p.stderr.on('data', (d) => { err += d.toString('utf8'); });
    p.on('close', (code) => {
      if (code === 0) resolve(err);
      else reject(new Error(`ffmpeg exited ${code}: ${err.slice(-1400)}`));
    });
  });
}

async function probeVideoEncoder(fps) {
  const env = buildBrowserSpawnEnv();
  // Probe h264_nvenc on BOTH Windows (local NVIDIA GPU, e.g. RTX 5070) AND Linux (Colab NVIDIA GPU)
  const canTryNvenc = process.platform === 'win32'
    || (process.platform === 'linux' && fs.existsSync(NVIDIA_ENCODE_LIB));

  if (canTryNvenc) {
    const nvencEncodeArgs = [
      '-c:v', 'h264_nvenc',
      '-preset', 'p5',
      '-tune', 'hq',
      '-rc', 'vbr',
      '-cq', '18',
      '-b:v', '0',
      '-profile:v', 'high',
      '-pix_fmt', 'yuv420p',
      '-color_range', 'tv',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-g', String(fps),
      '-r', String(fps),
    ];
    try {
      await runFfmpeg([
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', 'color=black:s=256x256:d=0.05:r=60',
        '-frames:v', '1',
        '-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq',
        '-rc', 'vbr', '-cq', '18', '-b:v', '0',
        '-profile:v', 'high', '-pix_fmt', 'yuv420p',
        '-f', 'null', '-',
      ], env);
      console.log('[render-video] Video encoder probe: h264_nvenc hardware encoding ENABLED (p5/hq/cq=18)');
      return { name: 'h264_nvenc', args: nvencEncodeArgs, env };
    } catch (err) {
      console.warn(`[render-video] h264_nvenc probe failed (${err.message.split('\n')[0]}); falling back to libx264.`);
    }
  }
  console.log('[render-video] Video encoder probe: libx264 (crf=17, preset=fast)');
  return {
    name: 'libx264',
    args: [
      '-c:v', 'libx264',
      '-profile:v', 'high',
      '-level', '4.2',
      '-pix_fmt', 'yuv420p',
      '-color_range', 'tv',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-crf', '17',
      '-preset', 'fast',
      '-g', String(fps),
      '-r', String(fps),
    ],
    env,
  };
}

function runFfprobe(filePath) {
  return new Promise((resolve, reject) => {
    const p = spawn(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => { out += d.toString('utf8'); });
    p.stderr.on('data', (d) => { err += d.toString('utf8'); });
    p.on('close', (code) => {
      if (code === 0) {
        try { resolve(JSON.parse(out)); }
        catch (parseErr) { reject(new Error(`ffprobe JSON parse error: ${parseErr.message}`)); }
      } else {
        reject(new Error(`ffprobe exited ${code}: ${err}`));
      }
    });
  });
}

async function isValidShardCheckpoint(segPath, expectedFrames) {
  if (!fs.existsSync(segPath)) return false;
  try {
    const probe = await runFfprobe(segPath);
    const v = probe.streams?.find((s) => s.codec_type === 'video');
    if (!v) return false;
    return (
      v.codec_name === 'h264' &&
      v.width === 1920 &&
      v.height === 1080 &&
      v.pix_fmt === 'yuv420p' &&
      Number(v.nb_frames) === expectedFrames
    );
  } catch {
    return false;
  }
}

function buildFallbackSceneStills(timeline) {
  const lines = Array.isArray(timeline?.lines) ? timeline.lines : [];
  if (lines.length >= DEFAULT_STILL_COUNT) {
    return lines.map((line, idx) => {
      const id = line.id || DEFAULT_15_SHOT_IDS[idx] || `shot_${String(idx + 1).padStart(2, '0')}`;
      const start = Number(line.startSec ?? line.targetStartSec ?? idx * 6.4);
      const end = Number(line.endSec ?? (start + 4.5));
      return { id, tSec: start + (end - start) * 0.55, label: line.scene || line.action || id };
    });
  }
  return DEFAULT_15_SHOT_IDS.map((id, idx) => ({ id, tSec: idx * 6.4 + 2.0, label: id }));
}

async function bootShardWorker({
  workerIdx,
  startFrame,
  fps,
  glMode,
  resolvedGlMode,
  honkaiFramesDir,
  honkaiFrameCount,
  bootConfig,
}) {
  const showcaseSrv = await createIsolatedShowcase();
  const transport = await prepareShowcaseTransport(showcaseSrv, honkaiFramesDir, honkaiFrameCount);
  let worker = null;
  try {
    worker = resolvedGlMode
      ? await launchWorkerBrowserOnce({
          resolvedGlMode,
          entryUrl: transport.entryUrl,
          router: transport.router,
          bootConfig,
          workerIdx,
        })
      : await launchWorkerBrowser({
          glMode,
          entryUrl: transport.entryUrl,
          router: transport.router,
          bootConfig,
          workerIdx,
        });
    await worker.setTime(startFrame / fps);
    await new Promise((r) => setTimeout(r, 120));
    console.log(
      `[shard ${workerIdx}] Booted & primed @ frame ${startFrame}: transport=${transport.mode}, gl=${worker.resolvedGlMode}, ` +
      `webgl=${worker.bootInfo?.webglMode || 'unknown'}, renderer=${worker.bootInfo?.webglRenderer || 'unknown'}`,
    );
    return { showcaseSrv, worker, transportMode: transport.mode };
  } catch (err) {
    if (worker) await worker.close().catch(() => {});
    await showcaseSrv.close().catch(() => {});
    throw err;
  }
}

async function runBootedShard({
  workerIdx,
  startFrame,
  endFrame,
  fps,
  quality,
  segPath,
  encoder,
  showcaseSrv,
  worker,
  transportMode,
}) {
  const tmpSegPath = `${segPath}.tmp.mp4`;
  if (fs.existsSync(tmpSegPath)) fs.rmSync(tmpSegPath, { force: true });

  const ff = spawn(
    'ffmpeg',
    [
      '-y',
      '-loglevel', 'error',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-framerate', String(fps),
      '-i', '-',
      '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
      ...encoder.args,
      '-an',
      tmpSegPath,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'], env: encoder.env },
  );

  let ffErr = '';
  ff.stderr.on('data', (d) => { ffErr += d.toString('utf8'); });
  const ffExit = new Promise((resolve, reject) => {
    ff.on('close', (code) => (
      code === 0 ? resolve() : reject(new Error(`Shard ${workerIdx} ffmpeg exited ${code}: ${ffErr}`))
    ));
  });

  const t0 = Date.now();
  const count = endFrame - startFrame;
  try {
    for (let f = startFrame; f < endFrame; f++) {
      await worker.setTime(f / fps);
      const buf = await worker.captureJpeg(quality);
      if (!ff.stdin.write(buf)) {
        await new Promise((r) => ff.stdin.once('drain', r));
      }
      const done = f - startFrame + 1;
      if (done % 180 === 0 || done === count) {
        const elapsed = (Date.now() - t0) / 1000;
        const msPerFrame = (elapsed * 1000) / done;
        console.log(`[shard ${workerIdx}] ${done}/${count} frames (${msPerFrame.toFixed(1)} ms/frame)`);
      }
    }
    ff.stdin.end();
    await ffExit;

    const ok = await isValidShardCheckpoint(tmpSegPath, count);
    if (!ok) {
      throw new Error(`Shard ${workerIdx} checkpoint ffprobe verification failed (expected ${count} frames)`);
    }
    fs.renameSync(tmpSegPath, segPath);
  } finally {
    if (fs.existsSync(tmpSegPath)) {
      try { fs.rmSync(tmpSegPath, { force: true }); } catch {}
    }
    await worker.close();
    await showcaseSrv.close();
  }

  return {
    workerIdx,
    frames: count,
    elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(2)),
    transport: transportMode,
    encoder: encoder.name,
    glMode: worker.resolvedGlMode,
    webglMode: worker.bootInfo?.webglMode,
    webglRenderer: worker.bootInfo?.webglRenderer,
    errors: worker.errors,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const timelinePath = path.join(ROOT_DIR, 'audio', 'timeline.json');
  const timeline = fs.existsSync(timelinePath)
    ? JSON.parse(fs.readFileSync(timelinePath, 'utf8'))
    : { totalDurationSec: 100.0, fps: DEFAULT_FPS, lines: [] };

  const audioPath = path.join(ROOT_DIR, 'audio', 'master-mix.aac');
  const hasAudio = fs.existsSync(audioPath);
  let audioProbeSec = 0;
  if (hasAudio) {
    try {
      const aProbe = await runFfprobe(audioPath);
      // Diagnostic only: timeline.json is the sole authoritative duration source.
      audioProbeSec = Number(aProbe.format?.duration || aProbe.streams?.[0]?.duration || 0);
    } catch (err) {
      console.warn(`[render-video] Warning: ffprobe on master-mix.aac failed (${err.message}); continuing with timeline.json duration.`);
    }
  }

  const timelineDurationSec = Number(timeline.totalDurationSec || 100.0);
  const timelineFps = Number(timeline.fps || DEFAULT_FPS);
  const timelineFrames = Number(timeline.totalFrames || Math.ceil(timelineDurationSec * timelineFps));
  const targetDurationSec = timelineDurationSec;
  const computedFrames = opts.fps === timelineFps
    ? timelineFrames
    : Math.ceil(targetDurationSec * opts.fps);
  const totalFrames = opts.maxFrames || computedFrames;

  const honkaiFramesDir = resolveHonkaiFramesDir();
  const honkaiFrameCount = countHonkaiFrames(honkaiFramesDir);

  console.log(
    `[render-video] Config (${PROJECT_SLUG}): platform=${process.platform}, honkaiFrames=${honkaiFrameCount}, ` +
    `timelineSec=${timelineDurationSec.toFixed(3)}s, adtsProbeSec=${audioProbeSec.toFixed(3)}s, ` +
    `targetSec=${targetDurationSec.toFixed(3)}s, fps=${opts.fps}, totalFrames=${totalFrames}, workers=${opts.workers}, gl=${opts.gl}`,
  );

  const bootConfig = {
    honkaiFramesUrl: '/media/honkai3-frames',
    honkaiStartIndex: 0,
    honkaiFrameCount: honkaiFrameCount || 721,
    honkaiFps: 60,
    totalDurationSec: targetDurationSec,
  };

  // 1. Preview stills mode (captures 15 lossless 1920x1080 PNGs from window.__sceneStills)
  if (opts.previewStills) {
    fs.mkdirSync(opts.previewStills, { recursive: true });
    const showcaseSrv = await createIsolatedShowcase();
    let worker = null;
    try {
      const transport = await prepareShowcaseTransport(showcaseSrv, honkaiFramesDir, honkaiFrameCount);
      worker = await launchWorkerBrowser({
        glMode: opts.gl,
        entryUrl: transport.entryUrl,
        router: transport.router,
        bootConfig,
        workerIdx: 0,
      });
      console.log('[preview-stills] Boot info:', JSON.stringify({
        transport: transport.mode,
        glMode: worker.resolvedGlMode,
        ...worker.bootInfo,
      }));
      const sceneStills = await worker.evaluate('Array.isArray(window.__sceneStills) ? window.__sceneStills : null');
      const stills = (Array.isArray(sceneStills) && sceneStills.length > 0)
        ? sceneStills
        : buildFallbackSceneStills(timeline);

      const saved = [];
      for (let i = 0; i < stills.length; i++) {
        const entry = stills[i];
        const rawId = String(entry.id || DEFAULT_15_SHOT_IDS[i] || `shot_${String(i + 1).padStart(2, '0')}`);
        const safeId = rawId.replace(/[^A-Za-z0-9_-]/g, '_');
        const ts = Math.max(0, Math.min(targetDurationSec, Number(entry.tSec ?? entry.time ?? 0)));

        await worker.setTime(ts);
        await new Promise((r) => setTimeout(r, 90));
        await worker.setTime(ts);

        const png = await worker.capturePng();
        const dims = readPngDimensions(png);
        if (dims.width !== 1920 || dims.height !== 1080) {
          throw new Error(`Preview still ${safeId}.png dimension mismatch: ${dims.width}x${dims.height}, expected 1920x1080`);
        }
        const outFile = path.join(opts.previewStills, `${safeId}.png`);
        fs.writeFileSync(outFile, png);
        saved.push({ id: safeId, tSec: Number(ts.toFixed(3)), bytes: png.length });
        console.log(`[preview-stills] Saved ${safeId}.png @ t=${ts.toFixed(2)}s (${(png.length / 1024).toFixed(0)} KB)`);
      }

      console.log(`[preview-stills] Completed ${saved.length} lossless 1920x1080 PNG stills in ${opts.previewStills}`);
      if (worker.errors.length) {
        console.warn('[preview-stills] Page exceptions:', worker.errors);
      }
    } finally {
      if (worker) await worker.close();
      await showcaseSrv.close();
    }
    return;
  }

  // 2. Benchmark mode (probes BOTH gl=egl WebGL2 renderer AND h264_nvenc encoder!)
  if (opts.benchmark) {
    const encoder = await probeVideoEncoder(opts.fps);
    const showcaseSrv = await createIsolatedShowcase();
    let worker = null;
    try {
      const transport = await prepareShowcaseTransport(showcaseSrv, honkaiFramesDir, honkaiFrameCount);
      worker = await launchWorkerBrowser({
        glMode: opts.gl,
        entryUrl: transport.entryUrl,
        router: transport.router,
        bootConfig,
        workerIdx: 0,
      });
      console.log('[benchmark] Boot info:', JSON.stringify({
        transport: transport.mode,
        glMode: worker.resolvedGlMode,
        encoder: encoder.name,
        ...worker.bootInfo,
      }));
      const t0 = Date.now();
      for (let i = 0; i < 30; i++) {
        await worker.setTime(25.0 + i / opts.fps);
        await worker.captureJpeg(opts.quality);
      }
      const elapsed = Date.now() - t0;
      const avgMs = elapsed / 30;
      const est1 = (avgMs * totalFrames) / 1000;
      const estW = est1 / opts.workers;
      console.log(JSON.stringify({
        projectSlug: PROJECT_SLUG,
        platform: process.platform,
        transport: transport.mode,
        requestedGlMode: opts.gl,
        resolvedGlMode: worker.resolvedGlMode,
        webglMode: worker.bootInfo?.webglMode,
        webglRenderer: worker.bootInfo?.webglRenderer,
        videoEncoder: encoder.name,
        avgFrameMs: Number(avgMs.toFixed(1)),
        estSingleWorkerSec: Number(est1.toFixed(1)),
        estParallelSec: Number(estW.toFixed(1)),
        workers: opts.workers,
        totalFrames,
        errors: worker.errors,
      }, null, 2));
    } finally {
      if (worker) await worker.close();
      await showcaseSrv.close();
    }
    return;
  }

  // 3. Resumable 8-Chunk Checkpointed Render (recycles Chrome workers every ~750-800 frames)
  const shardsDir = path.join(ROOT_DIR, 'out', 'shards');
  fs.mkdirSync(shardsDir, { recursive: true });
  fs.mkdirSync(path.dirname(opts.out), { recursive: true });

  const encoder = await probeVideoEncoder(opts.fps);
  const encoderMarkerPath = path.join(shardsDir, 'encoder.txt');
  if (fs.existsSync(encoderMarkerPath)) {
    const prevEncoder = fs.readFileSync(encoderMarkerPath, 'utf8').trim();
    if (prevEncoder && prevEncoder !== encoder.name) {
      console.warn(`[render-video] Encoder changed (${prevEncoder} -> ${encoder.name}); clearing stale checkpoints in out/shards.`);
      for (const name of fs.readdirSync(shardsDir)) {
        fs.rmSync(path.join(shardsDir, name), { recursive: true, force: true });
      }
    }
  }
  fs.writeFileSync(encoderMarkerPath, `${encoder.name}\n`, 'utf8');

  const numChunks = Math.min(8, Math.max(1, Math.ceil(totalFrames / 60)));
  const framesPerChunk = Math.ceil(totalFrames / numChunks);
  const shardSpecs = [];
  for (let i = 0; i < numChunks; i++) {
    const startFrame = i * framesPerChunk;
    const endFrame = Math.min(totalFrames, (i + 1) * framesPerChunk);
    if (startFrame >= endFrame) break;
    shardSpecs.push({
      workerIdx: i,
      startFrame,
      endFrame,
      fps: opts.fps,
      quality: opts.quality,
      honkaiFramesDir,
      honkaiFrameCount,
      bootConfig,
      encoder,
      segPath: path.join(shardsDir, `seg-${String(i).padStart(2, '0')}.mp4`),
    });
  }

  const pendingSpecs = [];
  const shardResults = [];
  for (const spec of shardSpecs) {
    const expectedFrames = spec.endFrame - spec.startFrame;
    if (await isValidShardCheckpoint(spec.segPath, expectedFrames)) {
      console.log(`[shard ${spec.workerIdx}] Reusing verified checkpoint ${path.basename(spec.segPath)} (${expectedFrames}/${expectedFrames} frames)`);
      shardResults.push({ workerIdx: spec.workerIdx, frames: expectedFrames, cached: true, encoder: encoder.name });
    } else {
      if (fs.existsSync(spec.segPath)) {
        console.warn(`[shard ${spec.workerIdx}] Removing incomplete/corrupt checkpoint ${path.basename(spec.segPath)}`);
        fs.rmSync(spec.segPath, { force: true });
      }
      pendingSpecs.push(spec);
    }
  }

  console.log(
    `[render-video] Checkpointed render plan: ${shardSpecs.length} chunks (${pendingSpecs.length} pending, ` +
    `${shardSpecs.length - pendingSpecs.length} cached), waveWidth=${opts.workers}, encoder=${encoder.name}, ` +
    `${totalFrames} frames @ ${opts.fps}fps`,
  );

  const renderStart = Date.now();
  let resolvedGlMode = opts.gl === 'swift' ? 'swift' : null;
  const waveWidth = Math.max(1, opts.workers);

  for (let w = 0; w < pendingSpecs.length; w += waveWidth) {
    const wave = pendingSpecs.slice(w, w + waveWidth);
    const waveIdx = Math.floor(w / waveWidth) + 1;
    const totalWaves = Math.ceil(pendingSpecs.length / waveWidth);
    console.log(
      `[render-video] Wave ${waveIdx}/${totalWaves}: booting ${wave.length} worker(s) sequentially ` +
      `(chunks ${wave.map((s) => s.workerIdx).join(', ')})...`,
    );

    const bootedWave = [];
    try {
      for (const spec of wave) {
        const booted = await bootShardWorker({
          ...spec,
          glMode: opts.gl,
          resolvedGlMode,
        });
        if (!resolvedGlMode) {
          resolvedGlMode = booted.worker.resolvedGlMode;
        }
        bootedWave.push({ ...spec, ...booted });
      }
    } catch (err) {
      for (const b of bootedWave) {
        await b.worker.close().catch(() => {});
        await b.showcaseSrv.close().catch(() => {});
      }
      throw err;
    }

    const waveResults = await Promise.all(bootedWave.map((b) => runBootedShard(b)));
    shardResults.push(...waveResults);
    // Brief GC/OS memory release window between chunks so peak RSS stays tightly bounded
    await new Promise((r) => setTimeout(r, 400));
  }

  const renderElapsed = (Date.now() - renderStart) / 1000;
  shardResults.sort((a, b) => a.workerIdx - b.workerIdx);
  console.log(`[render-video] All ${shardSpecs.length} chunks complete in ${renderElapsed.toFixed(1)}s:`, JSON.stringify(shardResults));

  const concatTxt = path.join(shardsDir, 'concat.txt');
  fs.writeFileSync(
    concatTxt,
    shardSpecs.map((s) => `file '${s.segPath.replace(/\\/g, '/')}'`).join('\n') + '\n',
    'utf8',
  );

  console.log(`[render-video] Concatenating & muxing final MP4 -> ${opts.out}...`);
  const muxArgs = ['-y', '-f', 'concat', '-safe', '0', '-i', concatTxt];
  if (hasAudio) {
    muxArgs.push('-i', audioPath, '-map', '0:v:0', '-map', '1:a:0');
  }
  muxArgs.push('-c:v', 'copy');
  if (hasAudio) {
    muxArgs.push('-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-shortest');
  }
  muxArgs.push('-movflags', '+faststart', opts.out);

  await runFfmpeg(muxArgs, encoder.env);

  const probe = await runFfprobe(opts.out);
  const vStream = probe.streams?.find((s) => s.codec_type === 'video');
  const aStream = probe.streams?.find((s) => s.codec_type === 'audio');
  if (!vStream || vStream.width !== 1920 || vStream.height !== 1080) {
    throw new Error(`Final MP4 verification failed (preserving out/shards for resume): ${JSON.stringify(vStream)}`);
  }
  fs.rmSync(shardsDir, { recursive: true, force: true });
  const sizeMB = (fs.statSync(opts.out).size / (1024 * 1024)).toFixed(2);
  console.log('[render-video] Master MP4 verified:', JSON.stringify({
    path: opts.out,
    sizeMB: Number(sizeMB),
    durationSec: Number(probe.format?.duration || 0),
    video: vStream ? `${vStream.width}x${vStream.height} ${vStream.codec_name} ${vStream.pix_fmt} ${vStream.r_frame_rate}` : null,
    audio: aStream ? `${aStream.codec_name} ${aStream.sample_rate}Hz ${aStream.channels}ch ${Math.round(Number(aStream.bit_rate || 0) / 1000)}kbps` : null,
    totalRenderSec: Number(renderElapsed.toFixed(1)),
  }, null, 2));
}

main().catch((err) => {
  console.error('[render-video] FATAL:', err);
  process.exit(1);
});
