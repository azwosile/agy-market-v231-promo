#!/usr/bin/env node
/**
 * generate-tts.mjs
 *
 * Synthesizes every narration line in `docs/narration-script.json` into
 * `audio/vo/<id>.mp3` via Fish Audio `POST /v1/tts` using HTTP header
 * `model: s3-pro-free` (never in JSON body), verified `reference_id`, and
 * defaults read from `video.config.json`.
 *
 * If `s3-pro-free` fails with a 4xx model/tier/quota error (excluding 401 auth),
 * honestly falls back once to `s3-pro` or `s2.1-pro-free` and records the ACTUAL
 * model used in `audio/timeline.json` (`meta.ttsModel`).
 *
 * Trims leading/trailing dead silence, levels each clip to -16 LUFS (48kHz mono 192k),
 * verifies every clip via ffprobe/ffmpeg, and writes exact timestamps to `audio/timeline.json`.
 *
 * SECURITY: Reads `process.env.FISH_API_KEY` from memory only. Never hardcode, echo, or log keys.
 *
 * Usage:
 *   node scripts/generate-tts.mjs [--only id1,id2] [--force] [--speed 1.06] [--model s3-pro-free]
 *   node scripts/generate-tts.mjs --finalize [--retrim]
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const CONFIG_PATH = join(PROJECT_ROOT, 'video.config.json');
const SCRIPT_PATH = join(PROJECT_ROOT, 'docs', 'narration-script.json');
const VO_DIR = join(PROJECT_ROOT, 'audio', 'vo');
const TIMELINE_PATH = join(PROJECT_ROOT, 'audio', 'timeline.json');

function loadJsonSafe(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

const VIDEO_CFG = loadJsonSafe(CONFIG_PATH) || {};
const TTS_ENDPOINT = VIDEO_CFG.tts?.endpoint || 'https://api.fish.audio/v1/tts';
const DEFAULT_TTS_MODEL = VIDEO_CFG.tts?.model || 's3-pro-free';
const DEFAULT_REFERENCE_ID = VIDEO_CFG.tts?.referenceId || '0f08cacd3e354471a4b94dd00b4cc4a3';
const DEFAULT_SPEED = Number(VIDEO_CFG.tts?.defaultSpeed ?? 1.06);
const DEFAULT_OUTRO_PAD_SEC = Number(VIDEO_CFG.outroPadSec ?? 2.4);
const DEFAULT_OUTRO_FADE_SEC = Number(VIDEO_CFG.outroFadeSec ?? 2.5);
const VIDEO_FPS = Number(VIDEO_CFG.resolution?.fps ?? 60);
const FALLBACK_MODELS = ['s3-pro', 's2.1-pro-free'];

function parseArgs(argv) {
  const opts = {
    fetchOnly: false,
    finalizeOnly: false,
    force: false,
    retrim: false,
    skipTrim: false,
    only: null,
    referenceId: process.env.FISH_REFERENCE_ID || DEFAULT_REFERENCE_ID,
    model: process.env.FISH_TTS_MODEL || DEFAULT_TTS_MODEL,
    explicitModel: Boolean(process.env.FISH_TTS_MODEL),
    speed: DEFAULT_SPEED,
    explicitSpeed: false,
    atempo: 1.0,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--fetch-only') opts.fetchOnly = true;
    else if (a === '--finalize') opts.finalizeOnly = true;
    else if (a === '--force') opts.force = true;
    else if (a === '--retrim') opts.retrim = true;
    else if (a === '--skip-trim') opts.skipTrim = true;
    else if (a === '--only' && argv[i + 1]) {
      opts.only = new Set(
        argv[++i]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      );
    } else if (a === '--reference-id' && argv[i + 1]) {
      opts.referenceId = argv[++i];
    } else if (a === '--model' && argv[i + 1]) {
      opts.model = argv[++i];
      opts.explicitModel = true;
    } else if (a === '--speed' && argv[i + 1]) {
      opts.speed = Number(argv[++i]);
      opts.explicitSpeed = true;
    } else if (a === '--atempo' && argv[i + 1]) {
      opts.atempo = Number(argv[++i]);
    }
  }
  return opts;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function ffprobeJson(filePath) {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
    { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
  );
  return JSON.parse(out);
}

function detectVolume(filePath) {
  const res = spawnSync('ffmpeg', ['-v', 'info', '-i', filePath, '-af', 'volumedetect', '-f', 'null', '-'], {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  const stderr = res.stderr || '';
  const meanMatch = stderr.match(/mean_volume:\s*([-\d.]+)\s*dB/);
  const maxMatch = stderr.match(/max_volume:\s*([-\d.]+)\s*dB/);
  return {
    meanVolumeDb: meanMatch ? Number(meanMatch[1]) : null,
    maxVolumeDb: maxMatch ? Number(maxMatch[1]) : null,
  };
}

function isModelTierQuotaError(status, errText) {
  if (status === 401) return false;
  if ([400, 402, 403, 404, 422].includes(status)) return true;
  if (status === 429 && /quota|tier|credit|balance|free|limit|model/i.test(errText)) return true;
  return false;
}

async function synthesizeOnce(apiKey, { text, referenceId, model, speed }) {
  // CRITICAL: `model` MUST be passed in HTTP Header ONLY, NEVER inside the JSON body!
  // Free-tier Fish Audio models (`*-free`) reject custom `prosody.speed`; omit `prosody` for them.
  const isFreeModel = /-free$/i.test(model);
  const payload = {
    text,
    reference_id: referenceId,
    format: 'mp3',
    mp3_bitrate: 192,
    normalize: true,
  };
  if (!isFreeModel && Number.isFinite(speed) && Math.abs(speed - 1.0) > 1e-3) {
    payload.prosody = {
      speed,
      volume: 0,
    };
  }

  let lastErr = null;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(TTS_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          model,
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const cleanBody = errText.replace(/\s+/g, ' ').slice(0, 260);
        // If a non-suffixed model also rejects prosody.speed, retry once without prosody
        if (res.status === 400 && payload.prosody && /prosody/i.test(cleanBody)) {
          console.warn(`  [info] Model ${model} rejected prosody.speed; retrying at native speed (1.0)...`);
          delete payload.prosody;
          continue;
        }
        const err = new Error(`Fish Audio HTTP ${res.status} (model=${model}): ${cleanBody}`);
        err.httpStatus = res.status;
        err.responseBody = cleanBody;
        if ((res.status === 429 || res.status >= 500) && attempt < 4) {
          const waitMs = 1200 * Math.pow(2, attempt - 1);
          console.warn(`  [retry ${attempt}/3] ${err.message} — waiting ${waitMs}ms...`);
          await sleep(waitMs);
          continue;
        }
        throw err;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 1024) {
        throw new Error(`Received suspiciously small audio payload (${buf.length} bytes)`);
      }
      return buf;
    } catch (err) {
      lastErr = err;
      if (err.httpStatus && err.httpStatus >= 400 && err.httpStatus < 500 && err.httpStatus !== 429) {
        throw err;
      }
      if (attempt < 4) {
        const waitMs = 1200 * Math.pow(2, attempt - 1);
        console.warn(`  [retry ${attempt}/3] ${err.message} — waiting ${waitMs}ms...`);
        await sleep(waitMs);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function fetchAllLines(script, opts, existingTimeline) {
  const apiKey = process.env.FISH_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      'FISH_API_KEY environment variable is required for TTS synthesis. ' +
        'Load it in memory before running scripts/generate-tts.mjs.',
    );
  }

  mkdirSync(VO_DIR, { recursive: true });
  const lines = script.lines || [];
  const fetchedIds = new Set();

  // If re-synthesizing a subset (--only), default to the model already recorded in timeline.json
  // so timbre stays consistent across all 15 clips unless --model was explicitly passed.
  let activeModel =
    !opts.explicitModel && opts.only && existingTimeline?.meta?.ttsModel
      ? existingTimeline.meta.ttsModel
      : opts.model;
  let fallbackInfo = existingTimeline?.meta?.ttsFallbackFrom
    ? {
        from: existingTimeline.meta.ttsFallbackFrom,
        reason: existingTimeline.meta.ttsFallbackReason || 'prior_fallback',
      }
    : null;

  console.log(
    `[generate-tts] Synthesizing ${opts.only ? opts.only.size : lines.length} line(s) via Fish Audio (header model=${activeModel}, ref=${opts.referenceId}, defaultSpeed=${opts.speed})...`,
  );

  let generated = 0;
  let skipped = 0;

  for (const line of lines) {
    if (opts.only && !opts.only.has(line.id)) continue;
    const outPath = join(VO_DIR, `${line.id}.mp3`);
    if (existsSync(outPath) && !opts.force) {
      skipped++;
      console.log(`  [skip] ${line.id}.mp3 already exists (pass --force to overwrite)`);
      continue;
    }

    const lineSpeed = opts.explicitSpeed
      ? opts.speed
      : typeof line.speed === 'number'
        ? line.speed
        : opts.speed;

    const t0 = Date.now();
    let buf = null;
    try {
      buf = await synthesizeOnce(apiKey.trim(), {
        text: line.text,
        referenceId: opts.referenceId,
        model: activeModel,
        speed: lineSpeed,
      });
    } catch (err) {
      const canFallback =
        !opts.explicitModel &&
        activeModel === DEFAULT_TTS_MODEL &&
        err.httpStatus &&
        isModelTierQuotaError(err.httpStatus, err.responseBody || err.message);

      if (!canFallback) {
        throw err;
      }

      console.warn(
        `  [fallback] Primary model "${activeModel}" failed (${err.message}); trying fallback chain: ${FALLBACK_MODELS.join(' -> ')}`,
      );
      let recovered = false;
      for (const candidate of FALLBACK_MODELS) {
        if (candidate === activeModel) continue;
        try {
          buf = await synthesizeOnce(apiKey.trim(), {
            text: line.text,
            referenceId: opts.referenceId,
            model: candidate,
            speed: lineSpeed,
          });
          fallbackInfo = {
            from: activeModel,
            reason: `HTTP ${err.httpStatus}: ${(err.responseBody || err.message).slice(0, 140)}`,
          };
          activeModel = candidate;
          recovered = true;
          console.warn(`  [fallback-ok] Switched active TTS model to "${activeModel}" (will record in audio/timeline.json).`);
          break;
        } catch (fbErr) {
          console.warn(`  [fallback-fail] Candidate "${candidate}" failed: ${fbErr.message}`);
        }
      }
      if (!recovered) {
        throw err;
      }
    }

    writeFileSync(outPath, buf);
    fetchedIds.add(line.id);
    generated++;
    console.log(
      `  [ok] ${line.id}.mp3 (${buf.length} bytes, model=${activeModel}, speed=${lineSpeed}, ${Date.now() - t0}ms)`,
    );
    await sleep(280);
  }

  console.log(`[generate-tts] Fetch complete: ${generated} synthesized, ${skipped} skipped (actualModel=${activeModel}).`);
  return { fetchedIds, actualModel: activeModel, fallbackInfo };
}

function trimAndNormalizeClip(mp3Path, atempo = 1.0) {
  const beforeProbe = ffprobeJson(mp3Path);
  const beforeStream = (beforeProbe.streams || []).find((s) => s.codec_type === 'audio');
  if (!beforeStream) {
    throw new Error(`No valid audio stream in ${mp3Path}`);
  }
  const beforeDur = Number(beforeProbe.format.duration || beforeStream.duration || 0);
  if (!Number.isFinite(beforeDur) || beforeDur <= 0.1) {
    throw new Error(`Invalid duration (${beforeDur}s) in ${mp3Path}`);
  }

  const tmpPath = `${mp3Path}.trim.mp3`;
  const filters = [
    'silenceremove=start_periods=1:start_silence=0.025:start_threshold=-44dB',
    'areverse',
    'silenceremove=start_periods=1:start_silence=0.055:start_threshold=-44dB',
    'areverse',
  ];
  if (Number.isFinite(atempo) && Math.abs(atempo - 1.0) > 1e-3 && atempo >= 0.85 && atempo <= 1.25) {
    filters.push(`atempo=${atempo.toFixed(4)}`);
  }
  filters.push('loudnorm=I=-16:TP=-1.5:LRA=8');
  const af = filters.join(',');

  const res = spawnSync(
    'ffmpeg',
    [
      '-v', 'error',
      '-y',
      '-i', mp3Path,
      '-af', af,
      '-ar', '48000',
      '-ac', '1',
      '-c:a', 'libmp3lame',
      '-b:a', '192k',
      tmpPath,
    ],
    { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
  );

  if (res.status !== 0) {
    if (existsSync(tmpPath)) unlinkSync(tmpPath);
    throw new Error(`ffmpeg trim failed on ${mp3Path}: ${(res.stderr || '').slice(-400)}`);
  }

  const afterProbe = ffprobeJson(tmpPath);
  const afterDur = Number(afterProbe.format.duration || 0);
  if (!Number.isFinite(afterDur) || afterDur < 0.35 || afterDur < beforeDur * 0.45) {
    unlinkSync(tmpPath);
    console.warn(
      `  [warn] Skipping trim on ${mp3Path} (before=${beforeDur.toFixed(3)}s, after=${afterDur.toFixed(3)}s)`,
    );
    return beforeDur;
  }

  renameSync(tmpPath, mp3Path);
  return afterDur;
}

function finalizeTimeline(script, opts, { fetchedIds = new Set(), actualModel, fallbackInfo, existingTimeline }) {
  const lines = script.lines || [];
  if (lines.length === 0) {
    throw new Error('narration-script.json contains no lines.');
  }

  const resolvedModel =
    actualModel || existingTimeline?.meta?.ttsModel || opts.model || DEFAULT_TTS_MODEL;

  console.log(
    `[generate-tts] Verifying${opts.skipTrim ? '' : ' & normalizing'} ${lines.length} VO clips (model=${resolvedModel})...`,
  );

  const measured = [];
  for (const line of lines) {
    const mp3Path = join(VO_DIR, `${line.id}.mp3`);
    if (!existsSync(mp3Path)) {
      throw new Error(`Missing synthesized VO clip: audio/vo/${line.id}.mp3`);
    }
    const rawProbe = ffprobeJson(mp3Path);
    const rawStream = (rawProbe.streams || []).find((s) => s.codec_type === 'audio');
    if (!rawStream) {
      throw new Error(`No audio stream in audio/vo/${line.id}.mp3`);
    }
    const rawDur = Number(rawProbe.format.duration || rawStream.duration || 0);
    const rawSampleRate = Number(rawStream.sample_rate || 0);
    const rawChannels = Number(rawStream.channels || 0);
    const needsTrim =
      !opts.skipTrim &&
      (opts.retrim || fetchedIds.has(line.id) || rawSampleRate !== 48000 || rawChannels !== 1);
    if (needsTrim) {
      trimAndNormalizeClip(mp3Path, opts.atempo);
    }

    const finalProbe = ffprobeJson(mp3Path);
    const audioStream = (finalProbe.streams || []).find((s) => s.codec_type === 'audio');
    if (!audioStream) {
      throw new Error(`Corrupt audio stream in audio/vo/${line.id}.mp3`);
    }
    const durationSec = Number(finalProbe.format.duration || audioStream.duration);
    if (!Number.isFinite(durationSec) || durationSec <= 0) {
      throw new Error(`Zero/invalid duration in audio/vo/${line.id}.mp3`);
    }
    const vol = detectVolume(mp3Path);
    if (vol.meanVolumeDb !== null && vol.meanVolumeDb < -55) {
      throw new Error(`Clip ${line.id} appears silent (mean=${vol.meanVolumeDb} dB)`);
    }
    measured.push({
      line,
      rawDurationSec: round3(rawDur),
      durationSec: round3(durationSec),
      sampleRate: Number(audioStream.sample_rate),
      channels: Number(audioStream.channels),
      meanVolumeDb: vol.meanVolumeDb,
      maxVolumeDb: vol.maxVolumeDb,
    });
  }

  const timelineLines = [];
  let cursorSec = 0;

  for (let i = 0; i < measured.length; i++) {
    const item = measured[i];
    const { line, durationSec } = item;
    const targetStart = Number(line.targetStartSec ?? cursorSec);
    const pauseAfter = Number(line.pauseAfterSec ?? 0.3);

    let startSec;
    if (i === 0) {
      startSec = Math.max(0.25, targetStart);
    } else {
      const prev = timelineLines[i - 1];
      const prevPause = Number(prev.pauseAfterSec ?? 0.3);
      const minGap = prev.act === line.act ? Math.min(prevPause, 0.25) : Math.min(prevPause, 0.3);
      const earliestStart = prev.endSec + minGap;
      startSec = targetStart >= earliestStart ? targetStart : earliestStart;
    }

    startSec = round3(startSec);
    const endSec = round3(startSec + durationSec);
    const startMs = Math.round(startSec * 1000);
    const endMs = Math.round(endSec * 1000);
    const durationMs = endMs - startMs;
    const startFrame = Math.round(startSec * VIDEO_FPS);
    const endFrame = Math.round(endSec * VIDEO_FPS);
    const driftSec = round3(startSec - targetStart);
    const voFile = `audio/vo/${line.id}.mp3`;

    timelineLines.push({
      index: i + 1,
      id: line.id,
      act: line.act ?? 1,
      scene: line.scene,
      stepLabel: line.stepLabel ?? null,
      targetStartSec: targetStart,
      startSec,
      endSec,
      durationSec,
      startMs,
      endMs,
      durationMs,
      startFrame,
      endFrame,
      driftFromTargetSec: driftSec,
      pauseAfterSec: pauseAfter,
      text: line.text,
      subtitle: line.subtitle,
      callout: line.callout,
      action: line.action,
      voFile,
      audioFile: voFile,
      meanVolumeDb: item.meanVolumeDb,
      maxVolumeDb: item.maxVolumeDb,
    });

    cursorSec = endSec + pauseAfter;
    console.log(
      `  [${String(i + 1).padStart(2, '0')} ${line.id.padEnd(20)}] ${startSec.toFixed(3)}s -> ${endSec.toFixed(3)}s ` +
        `(dur=${durationSec.toFixed(3)}s, drift=${driftSec >= 0 ? '+' : ''}${driftSec.toFixed(3)}s, ` +
        `mean=${item.meanVolumeDb}dB, max=${item.maxVolumeDb}dB)`,
    );
  }

  const last = timelineLines[timelineLines.length - 1];
  const outroPadSec = Number(script.meta?.outroPadSec ?? DEFAULT_OUTRO_PAD_SEC);
  const outroFadeSec = Number(script.meta?.outroFadeSec ?? DEFAULT_OUTRO_FADE_SEC);
  const totalDurationSec = round3(last.endSec + outroPadSec);
  const totalFrames = Math.ceil(totalDurationSec * VIDEO_FPS);

  const bgmFile = (script.meta?.bgmFile || VIDEO_CFG.bgmPath || 'audio/MIMI - Mashmary (Off Vocal).mp3').replace(/\\/g, '/');
  const bgmStartSec = Number(
    existingTimeline?.meta?.bgmStartAnchorStatus === 'measured-downbeat'
      ? existingTimeline.meta.bgmStartSec
      : (script.meta?.bgmStartSec ?? VIDEO_CFG.bgmStartSec ?? 39.0),
  );
  const bgmBpm =
    existingTimeline?.bgmBpm ??
    existingTimeline?.meta?.bgmBpm ??
    script.meta?.bgmBpm ??
    null;

  const actMap = new Map();
  for (const l of timelineLines) {
    if (!actMap.has(l.act)) {
      actMap.set(l.act, { act: l.act, startSec: l.startSec, endSec: l.endSec, lineIds: [l.id] });
    } else {
      const a = actMap.get(l.act);
      a.endSec = l.endSec;
      a.lineIds.push(l.id);
    }
  }
  const acts = Array.from(actMap.values()).map((a, idx, arr) => {
    const startSec = idx === 0 ? 0 : a.startSec;
    const endSec = idx === arr.length - 1 ? totalDurationSec : arr[idx + 1].startSec;
    return {
      act: a.act,
      startSec: round3(startSec),
      endSec: round3(endSec),
      startFrame: Math.round(startSec * VIDEO_FPS),
      endFrame: Math.round(endSec * VIDEO_FPS),
      lineIds: a.lineIds,
    };
  });

  const meta = {
    ...(script.meta || {}),
    bgmFile,
    bgmCredits: script.meta?.bgmCredits || VIDEO_CFG.bgmCredits || 'MIMI (mimi_music) - マシュマリー / Mashmary (Off Vocal)',
    bgmBpm,
    bgmStartSec,
    bgmStartAnchorStatus:
      existingTimeline?.meta?.bgmStartAnchorStatus || VIDEO_CFG.bgmStartAnchorStatus || 'provisional-phrase-anchor',
    outroPadSec,
    outroFadeSec,
    ttsProvider: 'fish.audio',
    ttsModel: resolvedModel,
    referenceId: opts.referenceId,
    defaultSpeed: opts.speed,
    masterMixWav: 'audio/master-mix.wav',
    masterMixAac: 'audio/master-mix.aac',
    bgmEnergyFile: 'audio/bgm-energy.json',
    generatedAt: new Date().toISOString(),
  };

  if (fallbackInfo) {
    meta.ttsFallbackFrom = fallbackInfo.from;
    meta.ttsFallbackReason = fallbackInfo.reason;
  }

  const timeline = {
    meta,
    fps: VIDEO_FPS,
    bgmBpm,
    beatAnchorsSec: script.meta?.beatAnchorsSec || [],
    totalDurationSec,
    totalFrames,
    lineCount: timelineLines.length,
    acts,
    lines: timelineLines,
  };

  writeFileSync(TIMELINE_PATH, JSON.stringify(timeline, null, 2) + '\n', 'utf8');
  console.log(
    `\n[generate-tts] Wrote audio/timeline.json (${timelineLines.length} lines, ttsModel=${resolvedModel}, ` +
      `totalDurationSec=${totalDurationSec}s, totalFrames=${totalFrames}@${VIDEO_FPS}fps).`,
  );

  const prismLine = timelineLines.find((l) => l.id === '13_prism_cameo');
  if (prismLine) {
    const ok = prismLine.durationSec >= 4.0 && prismLine.durationSec <= 5.0;
    console.log(
      `[generate-tts] Cameo check 13_prism_cameo: ${prismLine.durationSec.toFixed(3)}s ` +
        `(${ok ? 'IN 4.0-5.0s BUDGET' : 'OUTSIDE 4.0-5.0s BUDGET'})`,
    );
  }
  return timeline;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!existsSync(SCRIPT_PATH)) {
    throw new Error('Narration script not found: docs/narration-script.json');
  }
  const script = JSON.parse(readFileSync(SCRIPT_PATH, 'utf8'));
  const existingTimeline = loadJsonSafe(TIMELINE_PATH);

  let fetchedIds = new Set();
  let actualModel = null;
  let fallbackInfo = null;

  if (!opts.finalizeOnly) {
    const fetchRes = await fetchAllLines(script, opts, existingTimeline);
    fetchedIds = fetchRes.fetchedIds;
    actualModel = fetchRes.actualModel;
    fallbackInfo = fetchRes.fallbackInfo;
  }
  if (!opts.fetchOnly) {
    finalizeTimeline(script, opts, { fetchedIds, actualModel, fallbackInfo, existingTimeline });
  }
}

main().catch((err) => {
  console.error('[generate-tts] ERROR:', err.message);
  process.exit(1);
});
