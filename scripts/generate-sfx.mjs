#!/usr/bin/env node
/**
 * Procedural Studio UI Foley SFX Generator (`scripts/generate-sfx.mjs`)
 *
 * Generates 100% original, zero-copyright 48kHz stereo 16-bit PCM WAV SFX under `audio/sfx/`:
 *   - `audio/sfx/01_shatter_whoosh.wav` (crystal prism sweep & transition impact)
 *   - `audio/sfx/02_glass_click.wav`    (clean tactile glass UI tap)
 *   - `audio/sfx/03_drawer_slide.wav`   (frosted glass drawer & panel glide)
 *   - `audio/sfx/04_mech_type.wav`      (crisp mechanical terminal keystroke burst)
 *   - `audio/sfx/05_sub_boom.wav`       (warm cinematic sub-bass reveal & outro hit)
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const CONFIG_PATH = join(PROJECT_ROOT, 'video.config.json');
const SFX_DIR = join(PROJECT_ROOT, 'audio', 'sfx');
const SR = 48000;

function loadConfig() {
  if (!existsSync(CONFIG_PATH)) return {};
  try {
    return JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  } catch {
    return {};
  }
}

// Deterministic PRNG for reproducible texture noise
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizePeak(L, R, targetPeak = 0.78) {
  let maxAbs = 0;
  for (let i = 0; i < L.length; i++) {
    const al = Math.abs(L[i]);
    const ar = Math.abs(R[i]);
    if (al > maxAbs) maxAbs = al;
    if (ar > maxAbs) maxAbs = ar;
  }
  if (maxAbs > 1e-6) {
    const gain = targetPeak / maxAbs;
    for (let i = 0; i < L.length; i++) {
      L[i] *= gain;
      R[i] *= gain;
    }
  }
  return { L, R };
}

function writeStereoWav(filePath, left, right) {
  const numSamples = left.length;
  const dataBytes = numSamples * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let off = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    buf.writeInt16LE(Math.round(l * 32767), off);
    buf.writeInt16LE(Math.round(r * 32767), off + 2);
    off += 4;
  }
  writeFileSync(filePath, buf);
}

function makeShatterWhoosh() {
  const dur = 0.72;
  const n = Math.floor(SR * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rng = mulberry32(101);
  let lpL = 0;
  let lpR = 0;
  let subPhase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const attack = Math.min(1, t / 0.08);
    const env = Math.pow(Math.sin(attack * Math.PI * 0.5), 1.15) * Math.exp(-t * 5.0);
    const freq = 185 * Math.exp(-t * 4.4) + 46;
    subPhase += (2 * Math.PI * freq) / SR;
    const sub = Math.sin(subPhase) * Math.exp(-t * 6.8) * 0.68;
    const shimmer =
      (Math.sin(2 * Math.PI * 1680 * t) * 0.16 +
        Math.sin(2 * Math.PI * 2520 * t + 0.4) * 0.12 +
        Math.sin(2 * Math.PI * 3360 * t + 1.1) * 0.07) *
      Math.exp(-t * 8.5);
    const cutoff = 0.06 + 0.36 * Math.exp(-t * 3.8);
    lpL += cutoff * ((rng() * 2 - 1) - lpL);
    lpR += cutoff * ((rng() * 2 - 1) - lpR);
    const tailFade = t > dur - 0.04 ? Math.max(0, (dur - t) / 0.04) : 1;
    L[i] = Math.tanh((sub + shimmer + lpL * 0.52 * env) * 1.1) * tailFade;
    R[i] = Math.tanh((sub + shimmer * 0.94 + lpR * 0.52 * env) * 1.1) * tailFade;
  }
  return normalizePeak(L, R, 0.76);
}

function makeGlassClick() {
  const dur = 0.18;
  const n = Math.floor(SR * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const attack = Math.min(1, t / 0.0025);
    const env = attack * Math.exp(-t * 36);
    const ping =
      Math.sin(2 * Math.PI * 1320 * t) * 0.42 +
      Math.sin(2 * Math.PI * 2640 * t) * 0.22 +
      Math.sin(2 * Math.PI * 4120 * t) * 0.1;
    const body = Math.sin(2 * Math.PI * 360 * Math.exp(-t * 12) * t) * attack * Math.exp(-t * 55) * 0.44;
    const tailFade = t > dur - 0.02 ? Math.max(0, (dur - t) / 0.02) : 1;
    const v = Math.tanh((ping * env + body) * 0.9) * tailFade;
    L[i] = v;
    R[i] = v * 0.97;
  }
  return normalizePeak(L, R, 0.72);
}

function makeDrawerSlide() {
  const dur = 0.42;
  const n = Math.floor(SR * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rng = mulberry32(303);
  let lpL = 0;
  let lpR = 0;
  let hpL = 0;
  let hpR = 0;
  let tonePhase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const norm = t / dur;
    const airEnv = Math.sin(Math.PI * Math.pow(norm, 0.78)) * Math.exp(-norm * 1.2);
    const freq = 340 + 520 * (1 - Math.exp(-t * 9.5));
    tonePhase += (2 * Math.PI * freq) / SR;
    const glassTone =
      (Math.sin(tonePhase) * 0.22 + Math.sin(tonePhase * 2.0) * 0.09) *
      Math.sin(Math.PI * Math.min(1, norm * 1.15)) *
      Math.exp(-t * 5.4);
    const settleChime =
      t > 0.18
        ? Math.sin(2 * Math.PI * 1480 * (t - 0.18)) *
          Math.exp(-(t - 0.18) * 28) *
          0.16
        : 0;

    // Band-limited stereo air sweep (sweeps gently left-to-right like a drawer gliding open)
    const lpCut = 0.05 + 0.28 * Math.sin(Math.PI * norm);
    const nL = rng() * 2 - 1;
    const nR = rng() * 2 - 1;
    lpL += lpCut * (nL - lpL);
    lpR += lpCut * (nR - lpR);
    hpL += 0.025 * (lpL - hpL);
    hpR += 0.025 * (lpR - hpR);
    const bandL = lpL - hpL;
    const bandR = lpR - hpR;

    const panR = 0.35 + 0.3 * norm;
    const panL = 1 - panR * 0.45;
    const tailFade = t > dur - 0.03 ? Math.max(0, (dur - t) / 0.03) : 1;
    L[i] = Math.tanh((bandL * airEnv * 0.85 * panL + glassTone + settleChime) * 1.05) * tailFade;
    R[i] = Math.tanh((bandR * airEnv * 0.85 * (0.55 + panR * 0.45) + glassTone * 0.96 + settleChime) * 1.05) * tailFade;
  }
  return normalizePeak(L, R, 0.72);
}

function makeMechType() {
  const dur = 0.92;
  const n = Math.floor(SR * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rng = mulberry32(202);
  const hits = [0.02, 0.085, 0.145, 0.21, 0.28, 0.345, 0.415, 0.48, 0.55, 0.625, 0.70, 0.78];
  for (const h of hits) {
    const start = Math.floor(h * SR);
    const pan = 0.32 + rng() * 0.36;
    const baseF = 1150 + rng() * 720;
    const keyLen = Math.floor(SR * 0.045);
    for (let j = 0; j < keyLen && start + j < n; j++) {
      const dt = j / SR;
      const env = Math.exp(-dt * 125);
      const click = (Math.sin(2 * Math.PI * baseF * dt) * 0.46 + (rng() * 2 - 1) * 0.54) * env;
      const thock = Math.sin(2 * Math.PI * 195 * dt) * Math.exp(-dt * 85) * 0.42;
      const s = (click + thock) * 0.62;
      L[start + j] += s * (1 - pan * 0.4);
      R[start + j] += s * (0.6 + pan * 0.4);
    }
  }
  return normalizePeak(L, R, 0.72);
}

function makeSubBoom() {
  const dur = 1.1;
  const n = Math.floor(SR * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const freq = 94 * Math.exp(-t * 4.1) + 38;
    phase += (2 * Math.PI * freq) / SR;
    const attack = Math.min(1, t / 0.014);
    const env = attack * Math.exp(-t * 3.1);
    const punch = Math.sin(2 * Math.PI * 155 * t) * attack * Math.exp(-t * 28) * 0.32;
    const tailFade = t > dur - 0.05 ? Math.max(0, (dur - t) / 0.05) : 1;
    const v = Math.tanh((Math.sin(phase) * env * 0.86 + punch) * 1.08) * tailFade;
    L[i] = v;
    R[i] = v;
  }
  return normalizePeak(L, R, 0.78);
}

function main() {
  const cfg = loadConfig();
  mkdirSync(SFX_DIR, { recursive: true });
  const specs = [
    ['01_shatter_whoosh.wav', makeShatterWhoosh()],
    ['02_glass_click.wav', makeGlassClick()],
    ['03_drawer_slide.wav', makeDrawerSlide()],
    ['04_mech_type.wav', makeMechType()],
    ['05_sub_boom.wav', makeSubBoom()],
  ];
  console.log(`[sfx] Generating ${specs.length} procedural 48kHz stereo WAVs for ${cfg.projectSlug || 'agy-market-v231-promo'}...`);
  for (const [name, { L, R }] of specs) {
    const out = join(SFX_DIR, name);
    writeStereoWav(out, L, R);
    console.log(`  [ok] audio/sfx/${name} (${(L.length / SR).toFixed(2)}s @ ${SR}Hz stereo)`);
  }
}

main();
