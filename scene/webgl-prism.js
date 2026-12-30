// Real WebGL2 GLSL ES 3.00 Optical Backdrop Engine for AGY Market v2.3.1 Showcase
// Blends Nord Ice Blue (#88C0D0) with AGY Market Obsidian Aurora (#6366f1 Indigo, #a855f7 Violet,
// #ec4899 Theme Pink, #38bdf8 Sky, #10b981 Emerald): 4-octave chromatic dispersion caustics,
// concentric Fresnel glass refraction rings, volumetric bokeh particles, diagonal light sweeps,
// dynamic audio-reactive pulses, filmic tone mapping, and 8-bit anti-banding dither.
// Includes graceful Canvas2D optical fallback.

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uTime;
uniform float uRms;
uniform float uBass;
uniform float uTreble;
uniform float uBeat;
uniform float uBurst;
uniform float uSweep;
uniform vec3 uAccent;
uniform vec2 uCam;
uniform float uZoom;
uniform float uMood;

// Palette constants: Nord Ice Blue + AGY Market v2.3.1 Obsidian Aurora
const vec3 COL_NORD_ICE = vec3(0.533, 0.753, 0.816); // #88C0D0
const vec3 COL_INDIGO   = vec3(0.388, 0.400, 0.945); // #6366f1
const vec3 COL_VIOLET   = vec3(0.659, 0.333, 0.969); // #a855f7
const vec3 COL_SKY      = vec3(0.220, 0.741, 0.973); // #38bdf8
const vec3 COL_EMERALD  = vec3(0.063, 0.725, 0.506); // #10b981

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// 4-octave rotated fBm
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.04 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

// 4-octave domain-warped optical caustic silk ribbon field
float causticField(vec2 p, float t) {
  vec2 q = vec2(
    fbm(p * 1.42 + vec2(t * 0.13, -t * 0.08)),
    fbm(p * 1.42 + vec2(-t * 0.10 + 4.2, t * 0.11 + 1.8))
  );
  float n = fbm(p * 2.08 + q * 2.38 + vec2(0.0, t * 0.075));
  float ridge = 1.0 - abs(n * 2.0 - 1.0);
  return pow(clamp(ridge, 0.0, 1.0), 4.1);
}

// Concentric Fresnel glass refraction ring with RGB chromatic dispersion
vec3 glassRing(vec2 p, vec2 center, float radius, float thickness, float disp, float t, float energy) {
  vec2 d = p - center;
  float dist = length(d);
  float ang = atan(d.y, d.x);

  float shimmer = 0.56 + 0.44 * sin(ang * 3.0 - t * 1.38 + radius * 4.2)
                + 0.24 * cos(ang * 5.0 + t * 0.88);
  shimmer = clamp(shimmer, 0.18, 1.38);

  float rDist = abs(dist - (radius - disp));
  float gDist = abs(dist - radius);
  float bDist = abs(dist - (radius + disp));

  float rCore = exp(-pow(rDist / thickness, 2.0));
  float gCore = exp(-pow(gDist / thickness, 2.0));
  float bCore = exp(-pow(bDist / thickness, 2.0));

  float halo = exp(-abs(dist - radius) * 9.2) * 0.30;

  vec3 spectral = vec3(
    rCore * 0.72 + gCore * 0.24,
    gCore * 0.78 + bCore * 0.26,
    bCore * 1.02 + rCore * 0.28
  ) * shimmer;

  vec3 prismTint = COL_NORD_ICE * 0.30
                 + COL_INDIGO   * 0.28
                 + COL_VIOLET   * 0.20
                 + uAccent      * 0.30;

  return (spectral * (0.72 + 0.68 * energy) + halo * prismTint) * (0.55 + 0.45 * shimmer);
}

// Procedural volumetric bokeh particles with Fresnel rim highlight
vec3 bokehLayer(vec2 p, float t, float scale, float seed, float treble) {
  vec2 gv = p * scale;
  vec2 id = floor(gv);
  vec2 uv = fract(gv) - 0.5;
  vec3 col = vec3(0.0);

  for (int oy = -1; oy <= 1; oy++) {
    for (int ox = -1; ox <= 1; ox++) {
      vec2 cid = id + vec2(float(ox), float(oy));
      float h = hash21(cid + seed);
      if (h < 0.71) continue;
      float h2 = hash21(cid * 1.37 + seed + 19.1);
      float h3 = hash21(cid * 2.13 + seed + 7.7);

      vec2 offs = vec2(
        sin(t * (0.27 + h2 * 0.34) + h * 6.2831) * 0.34,
        cos(t * (0.21 + h3 * 0.29) + h2 * 6.2831) * 0.34
      );
      float rad = mix(0.032, 0.125, h3) * (1.0 + treble * 0.24);
      float d = length(uv - vec2(float(ox), float(oy)) - offs);

      float disc = smoothstep(rad, rad * 0.44, d);
      float rim = smoothstep(rad, rad * 0.85, d) * smoothstep(rad * 0.54, rad * 0.92, d);
      float twinkle = 0.54 + 0.46 * sin(t * (1.75 + h2 * 2.35) + h * 12.0);

      vec3 tint = mix(COL_NORD_ICE, COL_INDIGO, h2);
      tint = mix(tint, uAccent, smoothstep(0.42, 0.82, h3));
      tint = mix(tint, COL_EMERALD, smoothstep(0.86, 1.0, h));
      col += tint * (disc * 0.24 + rim * 0.34) * twinkle;
    }
  }
  return col;
}

vec3 filmicToneMap(vec3 x) {
  vec3 a = x * (2.51 * x + 0.03);
  vec3 b = x * (2.43 * x + 0.59) + 0.14;
  return clamp(a / b, 0.0, 1.0);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  vec2 p = (vUv - 0.5) * aspect;

  vec2 pCam = (p - uCam * 0.16) / max(0.62, uZoom);
  float t = uTime;
  float mood = clamp(uMood, 0.0, 1.0);

  // 1. Deep Obsidian Base + Nord Ice & Obsidian Aurora Curtains
  vec3 baseTop = vec3(0.024, 0.033, 0.066);
  vec3 baseBot = vec3(0.042, 0.046, 0.086);
  vec3 col = mix(baseBot, baseTop, smoothstep(-0.58, 0.58, p.y));

  vec2 a1 = vec2(-0.56 + sin(t * 0.18) * 0.12,  0.24 + cos(t * 0.15) * 0.09);
  vec2 a2 = vec2( 0.54 + cos(t * 0.16) * 0.12, -0.18 + sin(t * 0.20) * 0.10);
  vec2 a3 = vec2( 0.04 + sin(t * 0.13) * 0.14,  0.34 + cos(t * 0.17) * 0.08);

  float g1 = exp(-dot((pCam - a1) * vec2(0.85, 1.25), (pCam - a1) * vec2(0.85, 1.25)) * 1.9);
  float g2 = exp(-dot((pCam - a2) * vec2(0.90, 1.15), (pCam - a2) * vec2(0.90, 1.15)) * 2.0);
  float g3 = exp(-dot((pCam - a3) * vec2(0.75, 1.35), (pCam - a3) * vec2(0.75, 1.35)) * 2.2);

  vec3 aurora = COL_NORD_ICE * g1 * (0.19 + uBass * 0.10)
              + mix(COL_INDIGO, COL_VIOLET, 0.48) * g2 * (0.23 + uRms * 0.12)
              + mix(COL_SKY, uAccent, 0.65) * g3 * (0.21 + uBeat * 0.14);

  col += aurora * mix(0.24, 1.0, mood);

  // 2. 4-Octave Chromatic Dispersion Caustics
  float dispAmt = 0.015 + uBass * 0.019 + uBeat * 0.024 + uBurst * 0.048;
  vec2 dispDir = normalize(pCam + vec2(0.0001, 0.0002));
  float cR = causticField(pCam + dispDir * dispAmt, t);
  float cG = causticField(pCam, t);
  float cB = causticField(pCam - dispDir * dispAmt, t);

  vec3 causticTint = mix(
    mix(COL_NORD_ICE, COL_INDIGO, 0.42),
    uAccent * 0.78 + COL_VIOLET * 0.30 + COL_SKY * 0.22,
    0.55
  );
  vec3 caustics = vec3(
    cR * 0.58 + cG * 0.22,
    cG * 0.64 + cB * 0.26,
    cB * 0.98 + cR * 0.26
  ) * causticTint;

  float causticStrength = (0.34 + uRms * 0.50 + uBeat * 0.28) * mix(0.22, 1.0, mood);
  col += caustics * causticStrength;

  // 3. Concentric Fresnel Glass Refraction Rings (audio-reactive; never shakes camera)
  float beatExp = uBeat * 0.056 + uBass * 0.032;
  vec2 c1 = vec2(-0.34 + sin(t * 0.25) * 0.09,  0.13 + cos(t * 0.21) * 0.07);
  vec2 c2 = vec2( 0.40 + cos(t * 0.20) * 0.08, -0.15 + sin(t * 0.27) * 0.08);
  vec2 c3 = vec2( 0.02 + sin(t * 0.16) * 0.06,  0.02 + cos(t * 0.18) * 0.05);

  vec3 rings = vec3(0.0);
  rings += glassRing(pCam, c1, 0.46 + beatExp,        0.0085, 0.0068 + uBeat * 0.008, t,         uRms + uBass * 0.55)   * 0.58;
  rings += glassRing(pCam, c2, 0.59 + beatExp * 1.25, 0.0100, 0.0076 + uBeat * 0.009, -t * 0.85, uRms + uTreble * 0.55) * 0.50;
  rings += glassRing(pCam, c3, 0.84 + beatExp * 1.40, 0.0062, 0.0058 + uBurst * 0.015, t * 0.65, uRms + uBeat * 0.65)   * 0.44;

  if (uBurst > 0.001) {
    float shockR = mix(0.08, 1.38, 1.0 - uBurst);
    vec3 shock = glassRing(pCam, vec2(0.0), shockR, 0.024, 0.019, t * 3.0, 1.7);
    rings += shock * (COL_NORD_ICE * 0.42 + uAccent * 0.78 + vec3(0.35)) * uBurst * 1.85;
  }

  col += rings * 0.68 * mix(0.20, 1.0, mood);

  // 4. Diagonal Volumetric Aurora God-Rays
  float diag = pCam.x * 0.72 + pCam.y * 0.69;
  float beam1 = exp(-pow((diag + 0.36 - sin(t * 0.22) * 0.18) * 3.8, 2.0));
  float beam2 = exp(-pow((diag - 0.42 + cos(t * 0.18) * 0.14) * 4.4, 2.0));
  float beam3 = exp(-pow((diag + 0.04 + sin(t * 0.15) * 0.12) * 5.2, 2.0));
  vec3 beamCol = COL_NORD_ICE * beam1 * 0.15
               + mix(COL_VIOLET, uAccent, 0.5) * beam2 * 0.15
               + mix(COL_INDIGO, COL_SKY, 0.5) * beam3 * 0.11;
  col += beamCol * (0.85 + uRms * 0.68) * mix(0.18, 1.0, mood);

  // 5. Diagonal Chromatic Sweep Wipe (uSweep in 0..1)
  if (uSweep > 0.001 && uSweep < 0.999) {
    float sweepPos = mix(-1.48, 1.48, uSweep);
    float dSweep = diag - sweepPos;
    float env = sin(uSweep * 3.14159265);
    float sR = exp(-pow((dSweep - 0.032) * 14.0, 2.0));
    float sG = exp(-pow((dSweep)         * 16.0, 2.0));
    float sB = exp(-pow((dSweep + 0.032) * 14.0, 2.0));
    vec3 sweepCol = vec3(sR * 0.85, sG * 1.02, sB * 1.18) * mix(vec3(1.0), COL_NORD_ICE + uAccent * 0.45, 0.38);
    col += sweepCol * env * 0.62;
  }

  // 6. Dual-Layer Volumetric Bokeh Particles
  vec3 bokeh = bokehLayer(pCam + vec2(t * 0.017, -t * 0.012), t,       3.2, 11.3, uTreble) * 0.76
             + bokehLayer(pCam * 1.42 - vec2(t * 0.012, t * 0.015), t * 1.2, 5.6, 47.9, uTreble) * 0.56;
  col += bokeh * (0.62 + uTreble * 0.68) * mix(0.22, 1.0, mood);

  // 7. Soft Cinematic Vignette
  float vig = smoothstep(1.42, 0.26, length(p * vec2(0.82, 0.95)));
  col *= mix(0.60, 1.04, vig);

  // 8. Filmic Tone Mapping + 8-bit Anti-Banding Dither
  col = filmicToneMap(col * 1.12);
  float dither = (hash21(frag + fract(t) * 97.3) - 0.5) / 255.0;
  fragColor = vec4(clamp(col + dither, 0.0, 1.0), 1.0);
}
`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`WebGL2 shader compile error: ${log}`);
  }
  return sh;
}

export class MarketPrismWebGL {
  constructor(canvas) {
    this.canvas = canvas;
    this.width = canvas.width || 1920;
    this.height = canvas.height || 1080;
    this.mode = 'none';
    this.gl = null;
    this.ctx2d = null;
    this.uniforms = {};
    this._init();
  }

  _init() {
    try {
      const gl = this.canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      if (gl) {
        const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
        const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          throw new Error(gl.getProgramInfoLog(prog) || 'Program link failed');
        }
        this.gl = gl;
        this.prog = prog;
        this.vao = gl.createVertexArray();
        const names = [
          'uRes', 'uTime', 'uRms', 'uBass', 'uTreble', 'uBeat',
          'uBurst', 'uSweep', 'uAccent', 'uCam', 'uZoom', 'uMood',
        ];
        for (const n of names) {
          this.uniforms[n] = gl.getUniformLocation(prog, n);
        }
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        this.renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        this.mode = 'webgl2';
        return;
      }
    } catch (err) {
      console.warn('[MarketPrismWebGL] WebGL2 init failed, using Canvas2D optical fallback:', err.message);
    }
    this.ctx2d = this.canvas.getContext('2d');
    this.mode = 'canvas2d';
    this.renderer = 'Canvas2D Optical Fallback';
  }

  render(state) {
    const {
      time = 0,
      rms = 0.25,
      bass = 0.25,
      treble = 0.25,
      beat = 0,
      burst = 0,
      sweep = 0,
      accent = [0.533, 0.753, 0.816],
      camX = 0,
      camY = 0,
      zoom = 1,
      mood = 1,
    } = state || {};

    if (this.mode === 'webgl2' && this.gl) {
      const gl = this.gl;
      gl.viewport(0, 0, this.width, this.height);
      gl.useProgram(this.prog);
      gl.bindVertexArray(this.vao);
      gl.uniform2f(this.uniforms.uRes, this.width, this.height);
      gl.uniform1f(this.uniforms.uTime, time);
      gl.uniform1f(this.uniforms.uRms, rms);
      gl.uniform1f(this.uniforms.uBass, bass);
      gl.uniform1f(this.uniforms.uTreble, treble);
      gl.uniform1f(this.uniforms.uBeat, beat);
      gl.uniform1f(this.uniforms.uBurst, burst);
      gl.uniform1f(this.uniforms.uSweep, sweep);
      gl.uniform3f(this.uniforms.uAccent, accent[0], accent[1], accent[2]);
      gl.uniform2f(this.uniforms.uCam, camX, camY);
      gl.uniform1f(this.uniforms.uZoom, zoom);
      gl.uniform1f(this.uniforms.uMood, mood);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }

    const ctx = this.ctx2d;
    if (!ctx) return;
    const w = this.width;
    const h = this.height;
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#070a14');
    g.addColorStop(0.45, '#0d1326');
    g.addColorStop(1, '#090b16');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const drawOrb = (cx, cy, r, rgba) => {
      const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, rgba);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    };
    const aScale = 0.25 + 0.75 * mood;
    const acR = Math.round(accent[0] * 255);
    const acG = Math.round(accent[1] * 255);
    const acB = Math.round(accent[2] * 255);
    drawOrb(w * 0.26 + Math.sin(time * 0.2) * 80, h * 0.34, 520, `rgba(136,192,208,${(0.22 * aScale).toFixed(3)})`);
    drawOrb(w * 0.74 + Math.cos(time * 0.18) * 80, h * 0.62, 560, `rgba(99,102,241,${(0.24 * aScale).toFixed(3)})`);
    drawOrb(w * 0.52 + Math.sin(time * 0.15) * 60, h * 0.25, 440, `rgba(${acR},${acG},${acB},${(0.20 * aScale).toFixed(3)})`);

    const drawRing = (cx, cy, r, color, lw) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.stroke();
      ctx.restore();
    };
    drawRing(w * 0.34 + Math.sin(time * 0.28) * 64, h * 0.42, 340 + bass * 42, `rgba(136,192,208,${(0.32 * aScale).toFixed(3)})`, 3 + beat * 4);
    drawRing(w * 0.68 + Math.cos(time * 0.24) * 64, h * 0.58, 430 + treble * 38, `rgba(${acR},${acG},${acB},${(0.28 * aScale).toFixed(3)})`, 3 + beat * 3.5);
    if (burst > 0.01) {
      drawRing(w * 0.5, h * 0.5, (1 - burst) * 1140, `rgba(136,192,208,${(burst * 0.85).toFixed(3)})`, 6 + burst * 8);
    }
  }
}

export { MarketPrismWebGL as PrismWebGL };
