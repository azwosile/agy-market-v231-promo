#!/usr/bin/env node
/**
 * export-srt.mjs
 *
 * Exports UTF-8 Bilibili CC subtitle file (`out/agy-market-v231-promo.srt`,
 * path read from `video.config.json`) directly from `audio/timeline.json`
 * using clean `subtitle` text and exact `startSec` / `endSec` timestamps.
 *
 * Usage:
 *   node scripts/export-srt.mjs [--out out/agy-market-v231-promo.srt]
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const CONFIG_PATH = join(PROJECT_ROOT, 'video.config.json');
const TIMELINE_PATH = join(PROJECT_ROOT, 'audio', 'timeline.json');

function loadVideoConfig() {
  if (!existsSync(CONFIG_PATH)) return {};
  try {
    return JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  } catch {
    return {};
  }
}

function parseArgs(argv) {
  const opts = { outRel: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out' && argv[i + 1]) {
      opts.outRel = argv[++i];
    } else if (argv[i].startsWith('--out=')) {
      opts.outRel = argv[i].slice('--out='.length);
    }
  }
  return opts;
}

function formatSrtTimestamp(msTotal) {
  const clamped = Math.max(0, Math.round(msTotal));
  const ms = clamped % 1000;
  const totalSec = Math.floor(clamped / 1000);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  return (
    String(hh).padStart(2, '0') +
    ':' +
    String(mm).padStart(2, '0') +
    ':' +
    String(ss).padStart(2, '0') +
    ',' +
    String(ms).padStart(3, '0')
  );
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const cfg = loadVideoConfig();
  const outRel = (opts.outRel || cfg.outputSrt || 'out/agy-market-v231-promo.srt').replace(/\\/g, '/');
  const outAbs = resolve(PROJECT_ROOT, outRel);

  if (!existsSync(TIMELINE_PATH)) {
    throw new Error('Missing audio/timeline.json. Run scripts/generate-tts.mjs first.');
  }

  const timeline = JSON.parse(readFileSync(TIMELINE_PATH, 'utf8'));
  const lines = Array.isArray(timeline.lines) ? timeline.lines : [];
  if (lines.length === 0) {
    throw new Error('audio/timeline.json contains no narration lines.');
  }

  const blocks = [];
  let prevEndMs = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const rawStartMs = Number.isFinite(Number(line.startMs))
      ? Math.round(Number(line.startMs))
      : Math.round(Number(line.startSec || 0) * 1000);
    const rawEndMs = Number.isFinite(Number(line.endMs))
      ? Math.round(Number(line.endMs))
      : Math.round(Number(line.endSec || 0) * 1000);

    const startMs = Math.max(prevEndMs, rawStartMs);
    const endMs = Math.max(startMs + 250, rawEndMs);
    prevEndMs = endMs;

    const text = String(line.subtitle || line.text || '').trim();
    if (!text) {
      throw new Error(`Empty subtitle text for line ${line.id || i + 1}`);
    }

    blocks.push(`${i + 1}\n${formatSrtTimestamp(startMs)} --> ${formatSrtTimestamp(endMs)}\n${text}`);
  }

  const content = blocks.join('\n\n') + '\n';
  mkdirSync(dirname(outAbs), { recursive: true });
  writeFileSync(outAbs, content, 'utf8');

  console.log(
    `[export-srt] Wrote ${outRel} (${blocks.length} cues, UTF-8, ${Buffer.byteLength(content, 'utf8')} bytes, lastEnd=${formatSrtTimestamp(prevEndMs)}).`,
  );
}

try {
  main();
} catch (err) {
  console.error('[export-srt] ERROR:', err.message);
  process.exit(1);
}
