#!/usr/bin/env node
/**
 * Packs a self-contained, privacy-checked tarball (`out/colab-render-bundle.tar.gz`)
 * plus <=17 MiB split parts (`out/colab-bundle.part*`) ready to upload to Google Colab GPU VM.
 *
 * Reads `video.config.json` dynamically (`bgmPath`, `projectSlug`, etc.).
 * Strictly verifies:
 *   1. Required inputs exist (`video.config.json`, `package.json`, `scene/*`, `scripts/*`,
 *      `assets/showcase/*`, `audio/*` including configured BGM).
 *   2. `scripts/colab-render.sh` uses LF-only line endings (zero `\r` CRLF bytes).
 *   3. `node scripts/check-privacy.mjs` passes with exit code 0 BEFORE packing.
 *   4. Excludes `.git`, `.env*`, `audio/vo`, `audio/vo-audit.json`, `audio/master-mix.wav`,
 *      `assets/showcase/honkai3-frames`, `out/`, `covers/`, `node_modules/`.
 *
 * Usage:
 *   node scripts/pack-colab-bundle.mjs [--out out/colab-render-bundle.tar.gz] [--split-mb=17]
 *   node scripts/pack-colab-bundle.mjs --patch [--out out/code-patch.tar.gz]
 */

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadVideoConfig() {
  const cfgPath = path.join(ROOT_DIR, 'video.config.json');
  if (!fs.existsSync(cfgPath)) {
    throw new Error('Missing video.config.json in project root');
  }
  return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
}

const EXCLUDE_PATTERNS = [
  '.git',
  '.git/*',
  '.env',
  '.env.*',
  '*api-key*',
  '*.key',
  '__pycache__',
  '*/__pycache__',
  '*/__pycache__/*',
  '*.pyc',
  '*.pyo',
  'audio/vo',
  'audio/vo/*',
  'audio/vo-audit.json',
  'audio/vo-audit-reel.mp3',
  'audio/master-mix.wav',
  'assets/showcase/honkai3-frames',
  'assets/showcase/honkai3-frames/*',
  'out',
  'out/*',
  'covers',
  'covers/*',
  'node_modules',
  'node_modules/*',
  'tmp',
  '.tmp',
  '*.log',
];

const FORBIDDEN_ARCHIVE_RES = [
  /(^|\/)\.git(\/|$)/,
  /(^|\/)\.env(\.|$)/i,
  /(^|\/)__pycache__(\/|$)/,
  /\.pyc$/i,
  /(^|\/)audio\/vo(\/|$)/,
  /(^|\/)audio\/master-mix\.wav$/,
  /(^|\/)assets\/showcase\/honkai3-frames(\/|$)/,
  /(^|\/)out(\/|$)/,
  /(^|\/)node_modules(\/|$)/,
];

function parseArgs(argv) {
  const opts = { patch: false, out: null, splitMb: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--patch') opts.patch = true;
    else if (a === '--out' && argv[i + 1]) opts.out = path.resolve(argv[++i]);
    else if (a.startsWith('--out=')) opts.out = path.resolve(a.slice('--out='.length));
    else if (a === '--split-mb' && argv[i + 1]) opts.splitMb = Number(argv[++i]);
    else if (a.startsWith('--split-mb=')) opts.splitMb = Number(a.slice('--split-mb='.length));
  }
  if (!opts.out) {
    opts.out = path.join(ROOT_DIR, 'out', opts.patch ? 'code-patch.tar.gz' : 'colab-render-bundle.tar.gz');
  }
  if (opts.splitMb === null || Number.isNaN(opts.splitMb)) {
    opts.splitMb = opts.patch ? 0 : 17;
  }
  return opts;
}

function getRequiredFiles(cfg) {
  const bgmRel = (cfg.bgmPath || 'audio/MIMI - Mashmary (Off Vocal).mp3').replace(/\\/g, '/');
  return [
    'video.config.json',
    'package.json',
    'scene/index.html',
    'scene/styles.css',
    'scene/webgl-prism.js',
    'scene/choreography.js',
    'scripts/render-covers.mjs',
    'scripts/render-video.mjs',
    'scripts/pack-colab-bundle.mjs',
    'scripts/colab-render.sh',
    'scripts/check-privacy.mjs',
    'assets/showcase/showcase-server.mjs',
    'assets/showcase/catalog-snapshot.json',
    'assets/showcase/market-pane.html',
    'assets/showcase/wallpaper-inject.js',
    'assets/showcase/logo.svg',
    'assets/showcase/honkai3-poster.png',
    'assets/showcase/honkai3-source.mp4',
    'audio/timeline.json',
    'audio/bgm-energy.json',
    'audio/master-mix.aac',
    bgmRel,
  ];
}

function assertRequiredInputs(requiredFiles) {
  const missing = [];
  for (const rel of requiredFiles) {
    const abs = path.join(ROOT_DIR, rel);
    if (!fs.existsSync(abs)) missing.push(rel);
  }
  if (missing.length > 0) {
    throw new Error(
      `Cannot pack Colab render bundle — missing ${missing.length} required input(s):\n  - ${missing.join('\n  - ')}`,
    );
  }
}

function assertLfOnlyShellScript() {
  const shPath = path.join(ROOT_DIR, 'scripts', 'colab-render.sh');
  const raw = fs.readFileSync(shPath);
  if (raw.includes(0x0d)) {
    throw new Error('scripts/colab-render.sh contains CR (\\r / CRLF) bytes! Convert to LF-only before packing for Linux Colab.');
  }
}

function runPrivacyGate() {
  const privacyScript = path.join(ROOT_DIR, 'scripts', 'check-privacy.mjs');
  console.log('[pack-colab-bundle] Running privacy gate: node scripts/check-privacy.mjs');
  execFileSync(process.execPath, [privacyScript], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function splitArchiveIntoParts(archivePath, splitMb, expectedSha256) {
  if (!splitMb || splitMb <= 0) return [];
  const chunkBytes = Math.floor(splitMb * 1024 * 1024);
  const outDir = path.dirname(archivePath);
  const partPrefix = 'colab-bundle.part';

  for (const name of fs.readdirSync(outDir)) {
    if (name.startsWith(partPrefix)) {
      fs.rmSync(path.join(outDir, name), { force: true });
    }
  }

  const fullBuf = fs.readFileSync(archivePath);
  const parts = [];
  const reassembled = [];
  let idx = 0;
  for (let offset = 0; offset < fullBuf.length; offset += chunkBytes) {
    const slice = fullBuf.subarray(offset, Math.min(fullBuf.length, offset + chunkBytes));
    const partName = `${partPrefix}${String(idx).padStart(2, '0')}`;
    const partPath = path.join(outDir, partName);
    fs.writeFileSync(partPath, slice);
    reassembled.push(fs.readFileSync(partPath));
    parts.push({
      file: path.relative(ROOT_DIR, partPath).replace(/\\/g, '/'),
      bytes: slice.length,
      sizeMB: Number((slice.length / (1024 * 1024)).toFixed(2)),
      sha256: crypto.createHash('sha256').update(slice).digest('hex'),
    });
    idx++;
  }

  const combinedSha = crypto.createHash('sha256').update(Buffer.concat(reassembled)).digest('hex');
  if (combinedSha !== expectedSha256) {
    throw new Error(`Split part verification failed: concat sha256 ${combinedSha} !== archive sha256 ${expectedSha256}`);
  }
  return parts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const cfg = loadVideoConfig();
  const requiredFiles = getRequiredFiles(cfg);

  console.log(`[pack-colab-bundle] Verifying required inputs for ${cfg.projectSlug || 'agy-market-v231-promo'}...`);
  assertLfOnlyShellScript();
  runPrivacyGate();
  if (!opts.patch) {
    assertRequiredInputs(requiredFiles);
  }

  fs.mkdirSync(path.dirname(opts.out), { recursive: true });
  if (fs.existsSync(opts.out)) fs.rmSync(opts.out, { force: true });

  const topLevelEntries = opts.patch
    ? ['video.config.json', 'assets/showcase/showcase-server.mjs', 'scene', 'scripts']
    : ['video.config.json', 'package.json', 'scene', 'scripts', 'assets/showcase', 'audio'];
  if (!opts.patch && fs.existsSync(path.join(ROOT_DIR, 'docs', 'narration-script.json'))) {
    topLevelEntries.push('docs/narration-script.json');
  }

  const tarArgs = ['-czf', opts.out];
  for (const pat of EXCLUDE_PATTERNS) {
    tarArgs.push(`--exclude=${pat}`);
  }
  tarArgs.push('-C', ROOT_DIR, ...topLevelEntries);

  console.log(`[pack-colab-bundle] Creating ${opts.patch ? 'lightweight code patch' : 'archive'} -> ${opts.out}`);
  execFileSync('tar', tarArgs, { cwd: ROOT_DIR, stdio: 'inherit' });

  const listRaw = execFileSync('tar', ['-tzf', opts.out], {
    cwd: ROOT_DIR,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  const entries = listRaw
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\\/g, '/').replace(/^\.\//, ''))
    .filter(Boolean);

  const violations = entries.filter((e) => FORBIDDEN_ARCHIVE_RES.some((re) => re.test(e)));
  if (violations.length > 0) {
    fs.rmSync(opts.out, { force: true });
    throw new Error(`Archive verification failed — forbidden entries detected:\n  - ${violations.join('\n  - ')}`);
  }

  const entrySet = new Set(entries);
  const keyChecks = opts.patch
    ? [
        'video.config.json',
        'assets/showcase/showcase-server.mjs',
        'scene/index.html',
        'scene/styles.css',
        'scene/choreography.js',
        'scripts/render-covers.mjs',
        'scripts/render-video.mjs',
        'scripts/colab-render.sh',
      ]
    : [
        'video.config.json',
        'package.json',
        'scene/index.html',
        'scripts/render-covers.mjs',
        'scripts/render-video.mjs',
        'scripts/colab-render.sh',
        'assets/showcase/showcase-server.mjs',
        'assets/showcase/honkai3-source.mp4',
        'audio/timeline.json',
        'audio/master-mix.aac',
      ];
  const missingInTar = keyChecks.filter((k) => !entrySet.has(k));
  if (missingInTar.length > 0) {
    throw new Error(`Archive verification failed — expected entries missing from tarball:\n  - ${missingInTar.join('\n  - ')}`);
  }

  const stat = fs.statSync(opts.out);
  const digest = sha256File(opts.out);
  const parts = splitArchiveIntoParts(opts.out, opts.splitMb, digest);
  console.log(JSON.stringify({
    ok: true,
    projectSlug: cfg.projectSlug || 'agy-market-v231-promo',
    archive: opts.out,
    sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
    bytes: stat.size,
    entries: entries.length,
    sha256: digest,
    splitMb: opts.splitMb,
    parts,
    concatSha256Verified: parts.length > 0 ? digest : null,
  }, null, 2));
}

try {
  main();
} catch (err) {
  console.error('[pack-colab-bundle] FATAL:', err.message || err);
  process.exit(1);
}
