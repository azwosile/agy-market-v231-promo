#!/usr/bin/env node
/**
 * mix-audio.mjs
 *
 * 1) Measures precise BPM and exact millisecond downbeat of the configured BGM
 *    (`audio/MIMI - Mashmary (Off Vocal).mp3`) near `video.config.json`'s
 *    `bgmStartSec` (searching `37.0s..41.5s` for the crisp phrase/bar start so
 *    Chorus 1 at ~63s aligns with Act 3 `/theme` and Chorus 2 at ~124s lifts
 *    Act 6 CTA).
 * 2) Extracts 60fps normalized energy envelopes (`rms`, `bass`, `treble`,
 *    `beat`, `beatTimesSec`, `peak`, measured `bpm`, exact `bgmStartSec`) into
 *    `audio/bgm-energy.json` for WebGL2 visual reactivity.
 * 3) Mixes all 15 VO clips (`audio/vo/*.mp3`) at exact millisecond offsets from
 *    `audio/timeline.json` + sidechain-ducked BGM (`0.65s` qsin fade-in, `2.5s`
 *    qsin fade-out) + subtle procedural SFX (`audio/sfx/*.wav`, -12 to -16 dB
 *    below VO at key act/action cues) -> 2-pass EBU R128 mastering
 *    (`loudnorm=I=-14:TP=-1.5:LRA=9`) -> `audio/master-mix.wav` & `audio/master-mix.aac`.
 * 4) Updates `audio/timeline.json` with measured `bgmBpm`, refined `bgmStartSec`,
 *    and `bgmStartAnchorStatus: "measured-downbeat"`.
 *
 * Usage:
 *   node scripts/mix-audio.mjs [--analyze-bgm] [--energy-only] [--bgm-start <sec>] [--bpm <val>]
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const CONFIG_PATH = join(PROJECT_ROOT, 'video.config.json');
const TIMELINE_PATH = join(PROJECT_ROOT, 'audio', 'timeline.json');
const ENERGY_PATH = join(PROJECT_ROOT, 'audio', 'bgm-energy.json');
const MASTER_WAV_PATH = join(PROJECT_ROOT, 'audio', 'master-mix.wav');
const MASTER_AAC_PATH = join(PROJECT_ROOT, 'audio', 'master-mix.aac');

const SAMPLE_RATE = 48000;
const ENERGY_FPS = 60;
const SAMPLES_PER_FRAME = SAMPLE_RATE / ENERGY_FPS; // 800 exact samples/frame

function loadVideoConfig() {
  if (!existsSync(CONFIG_PATH)) return {};
  try {
    return JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  } catch {
    return {};
  }
}

const VIDEO_CFG = loadVideoConfig();
const DEFAULT_BGM_REL = (VIDEO_CFG.bgmPath || 'audio/MIMI - Mashmary (Off Vocal).mp3').replace(/\\/g, '/');
const DEFAULT_PROVISIONAL_START = Number(VIDEO_CFG.bgmStartSec ?? 39.0);

function parseArgs(argv) {
  const opts = {
    analyzeBgm: false,
    energyOnly: false,
    bgmStartSec: null,
    bpm: null,
    durationSec: null,
    bgmRel: null,
    noSfx: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--analyze-bgm') opts.analyzeBgm = true;
    else if (a === '--energy-only') opts.energyOnly = true;
    else if (a === '--no-sfx') opts.noSfx = true;
    else if (a === '--bgm-start' && argv[i + 1]) opts.bgmStartSec = Number(argv[++i]);
    else if (a === '--bpm' && argv[i + 1]) opts.bpm = Number(argv[++i]);
    else if (a === '--duration' && argv[i + 1]) opts.durationSec = Number(argv[++i]);
    else if (a === '--bgm' && argv[i + 1]) opts.bgmRel = argv[++i];
  }
  return opts;
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

export function ffprobeJson(filePath) {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
    { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
  );
  return JSON.parse(out);
}

function runFfmpegCaptureStderr(args) {
  const res = spawnSync('ffmpeg', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (res.status !== 0) {
    throw new Error(`ffmpeg exited ${res.status}:\n${(res.stderr || '').slice(-1500)}`);
  }
  return res.stderr || '';
}

function decodeBandFloat32(bgmAbsPath, filterExpr, startSec = 0, durationSec = null, sampleRate = SAMPLE_RATE) {
  const args = ['-v', 'error'];
  if (startSec > 0) args.push('-ss', startSec.toFixed(4));
  args.push('-i', bgmAbsPath);
  if (durationSec && durationSec > 0) args.push('-t', durationSec.toFixed(4));
  if (filterExpr) args.push('-af', filterExpr);
  args.push('-ac', '1', '-ar', String(sampleRate), '-f', 'f32le', 'pipe:1');

  const buf = execFileSync('ffmpeg', args, {
    maxBuffer: 256 * 1024 * 1024,
  });
  return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
}

/**
 * Analyze the full BGM track to measure:
 *  - precise BPM via bass + full-band onset autocorrelation (with quadratic peak interpolation)
 *  - exact millisecond downbeat anchor inside [searchMinSec, searchMaxSec] (default 37.0..41.5s)
 *    aligned to the track's global beat grid and Chorus 1 (~63s) / Chorus 2 (~124s) energy transitions.
 */
export function analyzeBgmTiming({
  bgmRel = DEFAULT_BGM_REL,
  targetStartSec = DEFAULT_PROVISIONAL_START,
  searchMinSec = 37.0,
  searchMaxSec = 41.5,
  targetAct3Sec = 24.0,
} = {}) {
  const bgmAbs = resolve(PROJECT_ROOT, bgmRel);
  if (!existsSync(bgmAbs)) {
    throw new Error(`BGM file not found: ${bgmRel}`);
  }
  const probe = ffprobeJson(bgmAbs);
  const fullDur = Number(probe.format.duration);

  // Decode at 24kHz, compute 200Hz onset strength envelope (5ms resolution!)
  const sr = 24000;
  const hop = 120; // 5ms exact
  const envRate = sr / hop; // 200 Hz
  const analysisDur = Math.min(fullDur, 165.0);

  const fullSamples = decodeBandFloat32(bgmAbs, null, 0, analysisDur, sr);
  const bassSamples = decodeBandFloat32(bgmAbs, 'lowpass=f=180:p=2', 0, analysisDur, sr);
  const midSamples = decodeBandFloat32(bgmAbs, 'highpass=f=200:p=2,lowpass=f=2200:p=2', 0, analysisDur, sr);

  const nFrames = Math.floor(Math.min(fullSamples.length, bassSamples.length, midSamples.length) / hop);
  const bassE = new Float64Array(nFrames);
  const midE = new Float64Array(nFrames);
  const fullE = new Float64Array(nFrames);

  for (let f = 0; f < nFrames; f++) {
    const s0 = f * hop;
    let bs = 0;
    let ms = 0;
    let fs = 0;
    for (let k = 0; k < hop; k++) {
      const bv = bassSamples[s0 + k];
      const mv = midSamples[s0 + k];
      const fv = fullSamples[s0 + k];
      bs += bv * bv;
      ms += mv * mv;
      fs += fv * fv;
    }
    bassE[f] = Math.sqrt(bs / hop);
    midE[f] = Math.sqrt(ms / hop);
    fullE[f] = Math.sqrt(fs / hop);
  }

  // Positive log-energy derivative onset strength (200Hz)
  const onset = new Float64Array(nFrames);
  const eps = 1e-4;
  for (let f = 1; f < nFrames; f++) {
    const db = Math.max(0, Math.log(bassE[f] + eps) - Math.log(bassE[f - 1] + eps));
    const dm = Math.max(0, Math.log(midE[f] + eps) - Math.log(midE[f - 1] + eps));
    const df = Math.max(0, Math.log(fullE[f] + eps) - Math.log(fullE[f - 1] + eps));
    onset[f] = db * 1.35 + dm * 0.65 + df * 0.45;
  }

  // Remove local mean over 0.25s window so steady energy doesn't bias autocorrelation
  const onsetNorm = new Float64Array(nFrames);
  const winHalf = Math.round(0.12 * envRate);
  for (let f = 0; f < nFrames; f++) {
    const a = Math.max(0, f - winHalf);
    const b = Math.min(nFrames, f + winHalf + 1);
    let sum = 0;
    for (let k = a; k < b; k++) sum += onset[k];
    onsetNorm[f] = Math.max(0, onset[f] - sum / (b - a));
  }

  // Measure tempo across strong rhythmic section (35s..150s)
  const rStart = Math.floor(Math.min(35.0, analysisDur * 0.2) * envRate);
  const rEnd = Math.floor(Math.min(150.0, analysisDur - 2.0) * envRate);

  // Search beat lags for BPM in [80, 210]
  const minLag = Math.floor((60 / 210) * envRate);
  const maxLag = Math.ceil((60 / 80) * envRate);
  const acf = new Float64Array(maxLag + 2);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let acc = 0;
    let cnt = 0;
    for (let f = rStart; f < rEnd - lag; f++) {
      acc += onsetNorm[f] * onsetNorm[f + lag];
      cnt++;
    }
    acf[lag] = cnt > 0 ? acc / cnt : 0;
  }

  // Score candidate lags combining fundamental + 2x + 4x harmonic alignment (favors true beat period)
  let bestLag = minLag;
  let bestScore = -1;
  const scores = new Float64Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (60 * envRate) / lag;
    // Slight musical prior favoring pop/anime tempo 115..190 BPM over sub-harmonics
    const prior = bpm >= 115 && bpm <= 195 ? 1.0 : bpm >= 95 && bpm <= 205 ? 0.88 : 0.72;
    let h2 = 0;
    if (lag * 2 <= maxLag) h2 = acf[lag * 2];
    const score = (acf[lag] + 0.45 * h2) * prior;
    scores[lag] = score;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  // Quadratic interpolation around bestLag for sub-5ms tempo precision
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const y0 = acf[bestLag - 1];
    const y1 = acf[bestLag];
    const y2 = acf[bestLag + 1];
    const denom = 2 * (y0 - 2 * y1 + y2);
    if (Math.abs(denom) > 1e-12) {
      const delta = Math.max(-0.5, Math.min(0.5, (y0 - y2) / denom));
      refinedLag = bestLag + delta;
    }
  }

  // Also test 2x-bar/4-beat comb across 35..145s to refine BPM to 0.05 precision
  const coarseBpm = (60 * envRate) / refinedLag;
  let bestFineBpm = coarseBpm;
  let bestFinePhase = 0;
  let bestFineScore = -1;

  for (let db = -1.5; db <= 1.5001; db += 0.05) {
    const candBpm = coarseBpm + db;
    const periodFrames = (60 / candBpm) * envRate;
    const phaseSteps = Math.max(20, Math.round(periodFrames));
    for (let phIdx = 0; phIdx < phaseSteps; phIdx++) {
      const phase = (phIdx / phaseSteps) * periodFrames;
      let acc = 0;
      let beats = 0;
      for (let t = rStart + phase; t < rEnd - 2; t += periodFrames) {
        const idx = Math.round(t);
        acc += onsetNorm[idx] + 0.5 * (onsetNorm[idx - 1] + onsetNorm[idx + 1]);
        beats++;
      }
      const avg = beats > 0 ? acc / beats : 0;
      if (avg > bestFineScore) {
        bestFineScore = avg;
        bestFineBpm = candBpm;
        bestFinePhase = phase / envRate;
      }
    }
  }

  const measuredBpm = Math.round(bestFineBpm * 100) / 100;
  const beatPeriodSec = 60 / measuredBpm;

  // Compute 1-second RMS energy profile across the track to locate Chorus 1 (~63s) and Chorus 2 (~124s)
  const energyBySec = [];
  const maxSec = Math.floor(analysisDur);
  let maxFullE = 1e-6;
  for (let s = 0; s < maxSec; s++) {
    const f0 = s * envRate;
    const f1 = Math.min(nFrames, (s + 1) * envRate);
    let sum = 0;
    for (let f = f0; f < f1; f++) sum += fullE[f];
    const avg = sum / Math.max(1, f1 - f0);
    if (avg > maxFullE) maxFullE = avg;
    energyBySec.push({ sec: s, rms: avg });
  }
  for (const row of energyBySec) {
    row.rms = round3(row.rms / maxFullE);
  }

  // Locate Chorus 1 energy jump around 55..72s and Chorus 2 around 115..135s
  const findChorusRise = (loSec, hiSec) => {
    let bestT = loSec;
    let bestJump = -1;
    for (let t = loSec; t <= hiSec; t += 0.05) {
      const f = Math.round(t * envRate);
      const wBefore0 = Math.max(0, f - Math.round(1.5 * envRate));
      const wAfter1 = Math.min(nFrames, f + Math.round(1.5 * envRate));
      let pre = 0;
      let post = 0;
      for (let k = wBefore0; k < f; k++) pre += fullE[k];
      for (let k = f; k < wAfter1; k++) post += fullE[k];
      pre /= Math.max(1, f - wBefore0);
      post /= Math.max(1, wAfter1 - f);
      const jump = post - pre * 1.05;
      if (jump > bestJump) {
        bestJump = jump;
        bestT = t;
      }
    }
    return round3(bestT);
  };

  const chorus1ApproxSec = findChorusRise(56, 70);
  const chorus2ApproxSec = findChorusRise(116, 134);

  // Enumerate all beat-grid ticks inside [searchMinSec, searchMaxSec]
  const gridOriginSec = rStart / envRate + bestFinePhase;
  const kStart = Math.floor((searchMinSec - gridOriginSec) / beatPeriodSec);
  const kEnd = Math.ceil((searchMaxSec - gridOriginSec) / beatPeriodSec);

  const candidates = [];
  for (let k = kStart; k <= kEnd; k++) {
    const beatSec = gridOriginSec + k * beatPeriodSec;
    if (beatSec < searchMinSec || beatSec > searchMaxSec) continue;

    // Refine beatSec within +/-25ms to exact local onset transient peak
    const centerF = Math.round(beatSec * envRate);
    let peakF = centerF;
    let peakVal = -1;
    for (let df = -5; df <= 5; df++) {
      const f = centerF + df;
      if (f >= 1 && f < nFrames - 1) {
        const v = onsetNorm[f] + 0.35 * (bassE[f] / (maxFullE + 1e-6));
        if (v > peakVal) {
          peakVal = v;
          peakF = f;
        }
      }
    }
    const exactSec = round3(peakF / envRate);

    // Measure local energy contrast before vs after (phrase/bar downbeats have stronger attack/lift)
    const preWin = Math.round(0.35 * envRate);
    const postWin = Math.round(0.35 * envRate);
    let preE = 0;
    let postE = 0;
    for (let f = Math.max(0, peakF - preWin); f < peakF; f++) preE += bassE[f];
    for (let f = peakF; f < Math.min(nFrames, peakF + postWin); f++) postE += bassE[f];
    preE /= Math.max(1, preWin);
    postE /= Math.max(1, postWin);

    // Check 4-beat bar alignment relative to Chorus 1 downbeat!
    const beatsToChorus1 = (chorus1ApproxSec - exactSec) / beatPeriodSec;
    const mod4Dist = Math.min(
      Math.abs(beatsToChorus1 - Math.round(beatsToChorus1 / 4) * 4),
      2.0,
    );
    const act3OffsetError = Math.abs((chorus1ApproxSec - exactSec) - targetAct3Sec);
    const targetDist = Math.abs(exactSec - targetStartSec);

    // Combined phrase/bar anchor score:
    // - Strong onset + bass attack at beat
    // - Crisp 4-beat bar alignment with Chorus 1
    // - Lands Chorus 1 close to Act 3 start (~24s) and stays near provisional 39.0s
    const barBonus = Math.max(0, 1 - mod4Dist / 1.5);
    const chorusAlignBonus = Math.max(0, 1 - act3OffsetError / 4.0);
    const proximityBonus = Math.max(0, 1 - targetDist / 3.0);
    const onsetScore = Math.min(2.0, onsetNorm[peakF] * 2.5) + Math.max(0, (postE - preE) / (maxFullE + 1e-6)) * 2.0;

    const totalScore = onsetScore * 0.4 + barBonus * 1.4 + chorusAlignBonus * 1.2 + proximityBonus * 0.6;
    candidates.push({
      sec: exactSec,
      beatIndex: k,
      onsetStrength: round3(onsetNorm[peakF]),
      bassLift: round3((postE - preE) / (maxFullE + 1e-6)),
      beatsToChorus1: round3(beatsToChorus1),
      chorus1AtVideoSec: round3(chorus1ApproxSec - exactSec),
      chorus2AtVideoSec: round3(chorus2ApproxSec - exactSec),
      score: round3(totalScore),
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0] || {
    sec: round3(targetStartSec),
    chorus1AtVideoSec: round3(chorus1ApproxSec - targetStartSec),
    chorus2AtVideoSec: round3(chorus2ApproxSec - targetStartSec),
    score: 0,
  };

  return {
    source: bgmRel.replace(/\\/g, '/'),
    fullDurationSec: round3(fullDur),
    measuredBpm,
    beatPeriodSec: round3(beatPeriodSec),
    barDurationSec: round3(beatPeriodSec * 4),
    chorus1TrackSec: chorus1ApproxSec,
    chorus2TrackSec: chorus2ApproxSec,
    recommendedBgmStartSec: best.sec,
    chorus1AtVideoSec: best.chorus1AtVideoSec,
    chorus2AtVideoSec: best.chorus2AtVideoSec,
    topCandidates: candidates.slice(0, 6),
    energyProfileSample: energyBySec.filter((r) => r.sec >= 34 && r.sec <= 136 && r.sec % 2 === 0),
  };
}

function computeFrameEnvelopes(samples, totalFrames) {
  const rms = new Float64Array(totalFrames);
  const peak = new Float64Array(totalFrames);
  for (let f = 0; f < totalFrames; f++) {
    const start = f * SAMPLES_PER_FRAME;
    const end = Math.min(start + SAMPLES_PER_FRAME, samples.length);
    if (start >= samples.length) break;
    let sumSq = 0;
    let maxAbs = 0;
    const count = end - start;
    for (let i = start; i < end; i++) {
      const v = samples[i];
      sumSq += v * v;
      const av = v < 0 ? -v : v;
      if (av > maxAbs) maxAbs = av;
    }
    rms[f] = count > 0 ? Math.sqrt(sumSq / count) : 0;
    peak[f] = maxAbs;
  }
  return { rms, peak };
}

function normalizeArray(arr, percentile = 0.992) {
  const sorted = Array.from(arr).sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * percentile)));
  const ref = sorted[idx] > 1e-6 ? sorted[idx] : 1;
  const out = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    const v = Math.min(1, Math.max(0, arr[i] / ref));
    out[i] = Math.round(v * 10000) / 10000;
  }
  return out;
}

function detectBeats(bassNorm, rmsNorm, fps, bpm) {
  const beatTimesSec = [];
  const minGapSec = Math.max(0.22, (60 / Math.max(80, bpm || 140)) * 0.65);
  const minGapFrames = Math.round(fps * minGapSec);
  let lastBeat = -minGapFrames;
  const win = Math.round(fps * 0.5);
  for (let i = 2; i < bassNorm.length - 1; i++) {
    let sum = 0;
    let cnt = 0;
    const w0 = Math.max(0, i - win);
    for (let j = w0; j < i; j++) {
      sum += bassNorm[j];
      cnt++;
    }
    const localAvg = cnt > 0 ? sum / cnt : 0;
    const flux = bassNorm[i] - bassNorm[i - 1];
    const isLocalMax = bassNorm[i] >= bassNorm[i - 1] && bassNorm[i] >= bassNorm[i + 1];
    if (
      isLocalMax &&
      i - lastBeat >= minGapFrames &&
      bassNorm[i] > Math.max(0.36, localAvg * 1.2) &&
      flux > 0.032 &&
      rmsNorm[i] > 0.18
    ) {
      beatTimesSec.push(round3(i / fps));
      lastBeat = i;
    }
  }
  return beatTimesSec;
}

function buildBeatEnvelope(beatTimesSec, bassNorm, totalFrames, fps) {
  const beat = new Array(totalFrames).fill(0);
  const decayFrames = Math.round(fps * 0.14);
  const maxSpan = Math.round(fps * 0.45);
  for (const tSec of beatTimesSec) {
    const f0 = Math.round(tSec * fps);
    if (f0 < 0 || f0 >= totalFrames) continue;
    const strength = Math.min(1, Math.max(0.55, bassNorm[f0] * 1.15));
    const fEnd = Math.min(totalFrames, f0 + maxSpan);
    for (let f = f0; f < fEnd; f++) {
      const val = strength * Math.exp(-(f - f0) / decayFrames);
      if (val > beat[f]) beat[f] = val;
    }
  }
  for (let f = 0; f < totalFrames; f++) {
    beat[f] = Math.round(beat[f] * 10000) / 10000;
  }
  return beat;
}

export function extractBgmEnergy({
  bgmRel = DEFAULT_BGM_REL,
  bgmStartSec = DEFAULT_PROVISIONAL_START,
  durationSec = null,
  bpm = 138.0,
} = {}) {
  const bgmAbs = resolve(PROJECT_ROOT, bgmRel);
  if (!existsSync(bgmAbs)) {
    throw new Error(`BGM file not found: ${bgmRel}`);
  }
  const probe = ffprobeJson(bgmAbs);
  const fullDuration = Number(probe.format.duration);
  const effectiveDuration =
    durationSec && durationSec > 0
      ? Math.min(durationSec, Math.max(0.1, fullDuration - bgmStartSec))
      : Math.max(0.1, fullDuration - bgmStartSec);
  const totalFrames = Math.ceil(effectiveDuration * ENERGY_FPS);

  const fullSamples = decodeBandFloat32(bgmAbs, null, bgmStartSec, effectiveDuration);
  const bassSamples = decodeBandFloat32(bgmAbs, 'lowpass=f=180:p=2', bgmStartSec, effectiveDuration);
  const trebleSamples = decodeBandFloat32(bgmAbs, 'highpass=f=2500:p=2', bgmStartSec, effectiveDuration);

  const fullEnv = computeFrameEnvelopes(fullSamples, totalFrames);
  const bassEnv = computeFrameEnvelopes(bassSamples, totalFrames);
  const trebleEnv = computeFrameEnvelopes(trebleSamples, totalFrames);

  const rms = normalizeArray(fullEnv.rms, 0.99);
  const peak = normalizeArray(fullEnv.peak, 0.995);
  const bass = normalizeArray(bassEnv.rms, 0.985);
  const treble = normalizeArray(trebleEnv.rms, 0.985);
  const beatTimesSec = detectBeats(bass, rms, ENERGY_FPS, bpm);
  const beat = buildBeatEnvelope(beatTimesSec, bass, totalFrames, ENERGY_FPS);

  const secCount = Math.ceil(effectiveDuration);
  const energyBySecond = [];
  for (let s = 0; s < secCount; s++) {
    const f0 = s * ENERGY_FPS;
    const f1 = Math.min(totalFrames, (s + 1) * ENERGY_FPS);
    let rSum = 0;
    let bSum = 0;
    let tSum = 0;
    const n = Math.max(1, f1 - f0);
    for (let f = f0; f < f1; f++) {
      rSum += rms[f];
      bSum += bass[f];
      tSum += treble[f];
    }
    energyBySecond.push({
      sec: s,
      bgmSec: Math.round((bgmStartSec + s) * 100) / 100,
      rms: round3(rSum / n),
      bass: round3(bSum / n),
      treble: round3(tSum / n),
    });
  }

  const result = {
    source: bgmRel.replace(/\\/g, '/'),
    bgmStartSec: round3(bgmStartSec),
    bpm: Number(bpm),
    fps: ENERGY_FPS,
    durationSec: round3(effectiveDuration),
    totalFrames,
    beatCount: beatTimesSec.length,
    beatTimesSec,
    beats: beatTimesSec,
    beat,
    rms,
    bass,
    treble,
    peak,
    energyBySecond,
  };

  mkdirSync(dirname(ENERGY_PATH), { recursive: true });
  writeFileSync(ENERGY_PATH, JSON.stringify(result));
  return result;
}

function buildSfxCues(timeline) {
  const byId = new Map((timeline.lines || []).map((l) => [l.id, l]));
  const totalDur = Number(timeline.totalDurationSec || 100);
  const cues = [];

  const add = (file, atSec, gainDb, label) => {
    const abs = resolve(PROJECT_ROOT, 'audio', 'sfx', file);
    if (!existsSync(abs)) return;
    const t = Math.max(0.02, Math.min(totalDur - 0.5, atSec));
    cues.push({
      file: `audio/sfx/${file}`,
      absPath: abs,
      atSec: round3(t),
      gainDb,
      label,
    });
  };

  // Subtle procedural UI foley cues (-12 to -16 dB below VO) synced to act/action transitions
  const l01 = byId.get('01_hook_positioning');
  const l03 = byId.get('03_aurora_scale');
  const l04 = byId.get('04_theme_gap');
  const l05 = byId.get('05_theme_filter');
  const l06 = byId.get('06_theme_drawer');
  const l07 = byId.get('07_theme_gate');
  const l08 = byId.get('08_light_badges');
  const l10 = byId.get('10_url_preflight');
  const l11 = byId.get('11_conflicts_review');
  const l12 = byId.get('12_review_clearance');
  const l13 = byId.get('13_prism_cameo');
  const l14 = byId.get('14_upgrade_install');
  const l15 = byId.get('15_opensource_cta');

  if (l01) add('05_sub_boom.wav', Math.max(0.05, l01.startSec - 0.25), -15, 'act1_hook_open');
  if (l03) add('01_shatter_whoosh.wav', l03.startSec - 0.18, -14, 'act2_aurora_reveal');
  if (l04) add('05_sub_boom.wav', l04.startSec - 0.12, -14, 'act3_chorus1_theme_gallery');
  if (l05) {
    add('02_glass_click.wav', l05.startSec + 0.75, -13, 'act3_ui_themes_click');
    add('02_glass_click.wav', l05.startSec + 2.25, -13, 'act3_pink_subfilter_click');
  }
  if (l06) add('03_drawer_slide.wav', l06.startSec + 0.25, -14, 'act3_theme_drawer_open');
  if (l07) add('02_glass_click.wav', l07.startSec + 0.5, -14, 'act3_security_gate_pass');
  if (l08) add('03_drawer_slide.wav', l08.startSec - 0.1, -14, 'act4_light_mode_switch');
  if (l10) add('02_glass_click.wav', l10.startSec + 0.4, -14, 'act4_github_url_preflight');
  if (l11) add('01_shatter_whoosh.wav', l11.startSec - 0.15, -15, 'act5_safety_radar');
  if (l12) add('03_drawer_slide.wav', l12.startSec + 0.25, -14, 'act5_review_and_3col_expand');
  if (l13) add('01_shatter_whoosh.wav', l13.startSec - 0.15, -14, 'act5_prism_v26_cameo');
  if (l14) {
    const slotDur = l15 ? l15.startSec - l14.startSec : l14.durationSec;
    add('04_mech_type.wav', l14.startSec + slotDur * 0.24, -14, 'act6_npx_typing');
  }
  if (l15) {
    add('05_sub_boom.wav', l15.startSec - 0.1, -14, 'act6_outro_reveal');
    add('02_glass_click.wav', l15.startSec + 0.9, -15, 'act6_cta_like');
  }

  return cues;
}

function extractLoudnormJson(stderrText) {
  const matches = stderrText.match(/\{[\s\S]*?"input_i"[\s\S]*?\}/g);
  if (!matches || matches.length === 0) {
    throw new Error(`Could not find loudnorm JSON in ffmpeg output:\n${stderrText.slice(-800)}`);
  }
  return JSON.parse(matches[matches.length - 1]);
}

function extractVolumeDetect(stderrText) {
  const meanMatch = stderrText.match(/mean_volume:\s*([-\d.]+)\s*dB/);
  const maxMatch = stderrText.match(/max_volume:\s*([-\d.]+)\s*dB/);
  return {
    meanVolumeDb: meanMatch ? Number(meanMatch[1]) : null,
    maxVolumeDb: maxMatch ? Number(maxMatch[1]) : null,
  };
}

function mixMaster(opts) {
  if (!existsSync(TIMELINE_PATH)) {
    throw new Error('Timeline file not found: audio/timeline.json. Run generate-tts.mjs first.');
  }
  const timeline = JSON.parse(readFileSync(TIMELINE_PATH, 'utf8'));
  const bgmRel = (opts.bgmRel || timeline.meta?.bgmFile || DEFAULT_BGM_REL).replace(/\\/g, '/');
  const bgmAbs = resolve(PROJECT_ROOT, bgmRel);
  if (!existsSync(bgmAbs)) {
    throw new Error(`BGM file not found: ${bgmRel}`);
  }

  const lines = timeline.lines || [];
  if (lines.length === 0) {
    throw new Error('audio/timeline.json contains no narration lines.');
  }

  const act3Line = lines.find((l) => l.act === 3);
  const targetAct3Sec = act3Line ? Number(act3Line.startSec) : 24.0;

  console.log(`[mix-audio] Analyzing BGM tempo & downbeat near ${DEFAULT_PROVISIONAL_START}s (Act 3 target=${targetAct3Sec.toFixed(2)}s)...`);
  const bgmAnalysis = analyzeBgmTiming({
    bgmRel,
    targetStartSec: DEFAULT_PROVISIONAL_START,
    searchMinSec: 37.0,
    searchMaxSec: 41.5,
    targetAct3Sec,
  });

  const bgmStartSec = opts.bgmStartSec !== null ? round3(opts.bgmStartSec) : bgmAnalysis.recommendedBgmStartSec;
  const bgmBpm = opts.bpm !== null ? Number(opts.bpm) : bgmAnalysis.measuredBpm;
  console.log(
    `[mix-audio] Measured BPM=${bgmBpm} (beat=${bgmAnalysis.beatPeriodSec}s), refined bgmStartSec=${bgmStartSec}s ` +
      `(Chorus 1 @ video ~${round3(bgmAnalysis.chorus1TrackSec - bgmStartSec)}s, Chorus 2 @ video ~${round3(bgmAnalysis.chorus2TrackSec - bgmStartSec)}s)`,
  );

  // Sync measured BPM & downbeat anchor back into audio/timeline.json
  timeline.bgmBpm = bgmBpm;
  timeline.meta = {
    ...(timeline.meta || {}),
    bgmFile: bgmRel,
    bgmBpm,
    bgmStartSec,
    bgmStartAnchorStatus: 'measured-downbeat',
    bgmChorus1TrackSec: bgmAnalysis.chorus1TrackSec,
    bgmChorus2TrackSec: bgmAnalysis.chorus2TrackSec,
    bgmChorus1VideoSec: round3(bgmAnalysis.chorus1TrackSec - bgmStartSec),
    bgmChorus2VideoSec: round3(bgmAnalysis.chorus2TrackSec - bgmStartSec),
  };
  writeFileSync(TIMELINE_PATH, JSON.stringify(timeline, null, 2) + '\n', 'utf8');

  const lastLine = lines[lines.length - 1];
  const outroPadSec = Number(timeline.meta?.outroPadSec ?? VIDEO_CFG.outroPadSec ?? 2.4);
  const totalDurationSec = round3(lastLine.endSec + outroPadSec);

  const voInputs = lines.map((line) => {
    const rel = line.voFile || line.audioFile || `audio/vo/${line.id}.mp3`;
    const abs = resolve(PROJECT_ROOT, rel);
    if (!existsSync(abs)) {
      throw new Error(`Missing VO clip for ${line.id}: ${rel}`);
    }
    return { ...line, absPath: abs };
  });

  const sfxCues = opts.noSfx ? [] : buildSfxCues(timeline);

  const bgmProbe = ffprobeJson(bgmAbs);
  const bgmFullDur = Number(bgmProbe.format.duration);
  const needsLoop = bgmStartSec + totalDurationSec > bgmFullDur - 0.1;

  const inputArgs = ['-v', 'error', '-y'];
  if (needsLoop) inputArgs.push('-stream_loop', '-1');
  if (bgmStartSec > 0) inputArgs.push('-ss', bgmStartSec.toFixed(4));
  inputArgs.push('-t', totalDurationSec.toFixed(4), '-i', bgmAbs);

  for (const clip of voInputs) {
    inputArgs.push('-i', clip.absPath);
  }
  const sfxStartInputIdx = 1 + voInputs.length;
  for (const cue of sfxCues) {
    inputArgs.push('-i', cue.absPath);
  }

  const filters = [];
  const voLabels = [];

  for (let i = 0; i < voInputs.length; i++) {
    const clip = voInputs[i];
    const inIdx = i + 1;
    const delayMs = Math.max(0, Math.round(clip.startSec * 1000));
    const lbl = `v${i}`;
    voLabels.push(`[${lbl}]`);
    filters.push(
      `[${inIdx}:a]aresample=${SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,` +
        `highpass=f=85,equalizer=f=3200:t=q:w=1.2:g=1.6,` +
        `adelay=${delayMs}|${delayMs}[${lbl}]`,
    );
  }

  filters.push(
    `${voLabels.join('')}amix=inputs=${voLabels.length}:duration=longest:dropout_transition=0:normalize=0,` +
      `apad=whole_dur=${totalDurationSec.toFixed(4)},atrim=0:${totalDurationSec.toFixed(4)},` +
      `acompressor=threshold=-18dB:ratio=2.6:attack=8:release=110:makeup=2.2dB,` +
      `alimiter=limit=0.92:attack=3:release=40,` +
      `volume=1.18,asplit=2[vo_main][vo_sc]`,
  );

  // Subtle procedural SFX bus positioned -12 to -16 dB below VO
  let hasSfxBus = false;
  if (sfxCues.length > 0) {
    hasSfxBus = true;
    const sfxLabels = [];
    for (let i = 0; i < sfxCues.length; i++) {
      const cue = sfxCues[i];
      const inIdx = sfxStartInputIdx + i;
      const delayMs = Math.max(0, Math.round(cue.atSec * 1000));
      const lbl = `sx${i}`;
      sfxLabels.push(`[${lbl}]`);
      // VO clips are normalized to -16 LUFS (~0.16 RMS); SFX WAVs peak at ~0.75.
      // Applying cue.gainDb (-13 to -15 dB) plus bus trim (-12 dB) places SFX ~-12 to -16 dB below VO.
      const totalDb = cue.gainDb - 11;
      filters.push(
        `[${inIdx}:a]aresample=${SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,` +
          `volume=${totalDb}dB,adelay=${delayMs}|${delayMs}[${lbl}]`,
      );
    }
    filters.push(
      `${sfxLabels.join('')}amix=inputs=${sfxLabels.length}:duration=longest:dropout_transition=0:normalize=0,` +
        `apad=whole_dur=${totalDurationSec.toFixed(4)},atrim=0:${totalDurationSec.toFixed(4)}[sfx_bus]`,
    );
  }

  const fadeOutDur = Number(timeline.meta?.outroFadeSec ?? VIDEO_CFG.outroFadeSec ?? 2.5);
  const fadeOutStart = Math.max(0, totalDurationSec - fadeOutDur);

  filters.push(
    `[0:a]aresample=${SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,` +
      `atrim=0:${totalDurationSec.toFixed(4)},asetpts=PTS-STARTPTS,` +
      `volume=0.46,` +
      `afade=t=in:st=0:d=0.65:curve=qsin,` +
      `afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeOutDur.toFixed(3)}:curve=qsin[bgm_bed]`,
  );

  filters.push(
    `[bgm_bed][vo_sc]sidechaincompress=threshold=0.022:ratio=5.2:attack=18:release=260:knee=4:makeup=1:level_in=1:level_sc=2.2[bgm_ducked]`,
  );

  if (hasSfxBus) {
    filters.push(
      `[bgm_ducked][vo_main][sfx_bus]amix=inputs=3:duration=first:dropout_transition=0:normalize=0,` +
        `atrim=0:${totalDurationSec.toFixed(4)},asetpts=PTS-STARTPTS[pre_master]`,
    );
  } else {
    filters.push(
      `[bgm_ducked][vo_main]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,` +
        `atrim=0:${totalDurationSec.toFixed(4)},asetpts=PTS-STARTPTS[pre_master]`,
    );
  }

  const preMasterPath = join(PROJECT_ROOT, 'audio', 'master-premix.wav');
  const filterComplex = filters.join(';\n');

  console.log(
    `[mix-audio] Mixing ${voInputs.length} VO clips + ${sfxCues.length} SFX cues + BGM ` +
      `(start=${bgmStartSec}s, total=${totalDurationSec.toFixed(3)}s, fadeOut=${fadeOutDur}s qsin)...`,
  );
  runFfmpegCaptureStderr([
    ...inputArgs,
    '-filter_complex', filterComplex,
    '-map', '[pre_master]',
    '-c:a', 'pcm_f32le',
    '-ar', String(SAMPLE_RATE),
    '-ac', '2',
    preMasterPath,
  ]);

  console.log('[mix-audio] Pass 1: EBU R128 loudnorm analysis (I=-14, TP=-1.5, LRA=9)...');
  const pass1Stderr = runFfmpegCaptureStderr([
    '-v', 'info',
    '-i', preMasterPath,
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=9:print_format=json',
    '-f', 'null',
    '-',
  ]);
  const measured = extractLoudnormJson(pass1Stderr);
  console.log(
    `[mix-audio] Pre-master measured: I=${measured.input_i} LUFS, TP=${measured.input_tp} dBTP, LRA=${measured.input_lra} LU`,
  );

  const loudnormPass2 =
    `loudnorm=I=-14:TP=-1.5:LRA=9:` +
    `measured_I=${measured.input_i}:` +
    `measured_TP=${measured.input_tp}:` +
    `measured_LRA=${measured.input_lra}:` +
    `measured_thresh=${measured.input_thresh}:` +
    `offset=${measured.target_offset}:linear=true:print_format=summary`;

  runFfmpegCaptureStderr([
    '-v', 'info',
    '-y',
    '-i', preMasterPath,
    '-af', loudnormPass2,
    '-c:a', 'pcm_s16le',
    '-ar', String(SAMPLE_RATE),
    '-ac', '2',
    MASTER_WAV_PATH,
  ]);

  runFfmpegCaptureStderr([
    '-v', 'error',
    '-y',
    '-i', MASTER_WAV_PATH,
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', String(SAMPLE_RATE),
    '-ac', '2',
    MASTER_AAC_PATH,
  ]);

  if (existsSync(preMasterPath)) unlinkSync(preMasterPath);

  const wavProbe = ffprobeJson(MASTER_WAV_PATH);
  const aacProbe = ffprobeJson(MASTER_AAC_PATH);

  const verifyWavStderr = runFfmpegCaptureStderr([
    '-v', 'info',
    '-i', MASTER_WAV_PATH,
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=9:print_format=json,volumedetect',
    '-f', 'null',
    '-',
  ]);
  const finalWavLoud = extractLoudnormJson(verifyWavStderr);
  const finalWavVol = extractVolumeDetect(verifyWavStderr);

  const verifyAacStderr = runFfmpegCaptureStderr([
    '-v', 'info',
    '-i', MASTER_AAC_PATH,
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=9:print_format=json,volumedetect',
    '-f', 'null',
    '-',
  ]);
  const finalAacLoud = extractLoudnormJson(verifyAacStderr);
  const finalAacVol = extractVolumeDetect(verifyAacStderr);

  console.log(
    `[mix-audio] Extracting 60fps audio/bgm-energy.json (bpm=${bgmBpm}, bgmStartSec=${bgmStartSec}s, dur=${totalDurationSec.toFixed(3)}s)...`,
  );
  const energy = extractBgmEnergy({
    bgmRel,
    bgmStartSec,
    durationSec: totalDurationSec,
    bpm: bgmBpm,
  });

  const report = {
    bgmAnalysis: {
      measuredBpm: bgmBpm,
      bgmStartSec,
      chorus1TrackSec: bgmAnalysis.chorus1TrackSec,
      chorus2TrackSec: bgmAnalysis.chorus2TrackSec,
      chorus1VideoSec: round3(bgmAnalysis.chorus1TrackSec - bgmStartSec),
      chorus2VideoSec: round3(bgmAnalysis.chorus2TrackSec - bgmStartSec),
    },
    sfxCueCount: sfxCues.length,
    sfxCues: sfxCues.map((c) => ({ file: c.file, atSec: c.atSec, gainDb: c.gainDb, label: c.label })),
    wav: {
      path: 'audio/master-mix.wav',
      durationSec: Number(wavProbe.format.duration),
      sampleRate: Number(wavProbe.streams[0].sample_rate),
      channels: wavProbe.streams[0].channels,
      sizeBytes: Number(wavProbe.format.size),
      integratedLufs: Number(finalWavLoud.input_i),
      truePeakDbtp: Number(finalWavLoud.input_tp),
      lraLu: Number(finalWavLoud.input_lra),
      meanVolumeDb: finalWavVol.meanVolumeDb,
      maxVolumeDb: finalWavVol.maxVolumeDb,
    },
    aac: {
      path: 'audio/master-mix.aac',
      durationSec: Number(aacProbe.format.duration),
      sampleRate: Number(aacProbe.streams[0].sample_rate),
      channels: aacProbe.streams[0].channels,
      bitRate: Number(aacProbe.streams[0].bit_rate || aacProbe.format.bit_rate),
      sizeBytes: Number(aacProbe.format.size),
      integratedLufs: Number(finalAacLoud.input_i),
      truePeakDbtp: Number(finalAacLoud.input_tp),
      lraLu: Number(finalAacLoud.input_lra),
      meanVolumeDb: finalAacVol.meanVolumeDb,
      maxVolumeDb: finalAacVol.maxVolumeDb,
    },
    bgmEnergy: {
      path: 'audio/bgm-energy.json',
      bpm: energy.bpm,
      bgmStartSec: energy.bgmStartSec,
      fps: energy.fps,
      durationSec: energy.durationSec,
      totalFrames: energy.totalFrames,
      beatCount: energy.beatCount,
    },
  };

  console.log('[mix-audio] DONE! Verification report:');
  console.log(JSON.stringify(report, null, 2));
  return report;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  try {
    if (opts.analyzeBgm) {
      const analysis = analyzeBgmTiming({
        bgmRel: opts.bgmRel || DEFAULT_BGM_REL,
        targetStartSec: opts.bgmStartSec ?? DEFAULT_PROVISIONAL_START,
      });
      console.log(JSON.stringify(analysis, null, 2));
    } else if (opts.energyOnly) {
      const analysis = analyzeBgmTiming({
        bgmRel: opts.bgmRel || DEFAULT_BGM_REL,
        targetStartSec: opts.bgmStartSec ?? DEFAULT_PROVISIONAL_START,
      });
      const res = extractBgmEnergy({
        bgmRel: opts.bgmRel || DEFAULT_BGM_REL,
        bgmStartSec: opts.bgmStartSec ?? analysis.recommendedBgmStartSec,
        durationSec: opts.durationSec || null,
        bpm: opts.bpm ?? analysis.measuredBpm,
      });
      console.log(
        JSON.stringify(
          {
            path: 'audio/bgm-energy.json',
            source: res.source,
            bpm: res.bpm,
            bgmStartSec: res.bgmStartSec,
            fps: res.fps,
            durationSec: res.durationSec,
            totalFrames: res.totalFrames,
            beatCount: res.beatCount,
            first10Beats: res.beatTimesSec.slice(0, 10),
          },
          null,
          2,
        ),
      );
    } else {
      mixMaster(opts);
    }
  } catch (err) {
    console.error('[mix-audio] ERROR:', err.message);
    process.exit(1);
  }
}
