#!/usr/bin/env bash
# Self-contained Google Colab Ubuntu GPU VM render orchestrator for `agy-market-v231-promo`.
# Strictly LF line endings (0 \r bytes)! Executed from /content after uploading /content/colab-render-bundle.tar.gz.
set -euo pipefail

BUNDLE_PATH="${BUNDLE_PATH:-/content/colab-render-bundle.tar.gz}"
WORK_DIR="${WORK_DIR:-/content/agy-market-v231-promo}"
OUTPUT_ARCHIVE="${OUTPUT_ARCHIVE:-/content/render-outputs.tar.gz}"
FPS="${FPS:-60}"
QUALITY="${QUALITY:-94}"
GL_MODE="${GL_MODE:-auto}"
NODE_FALLBACK_VER="${NODE_FALLBACK_VER:-22.14.0}"
SKIP_STILLS="${SKIP_STILLS:-0}"
SKIP_COVERS_STILLS="${SKIP_COVERS_STILLS:-0}"
SKIP_BENCHMARK="${SKIP_BENCHMARK:-0}"

for arg in "$@"; do
  case "$arg" in
    --skip-stills) SKIP_STILLS=1 ;;
    --skip-covers-stills) SKIP_COVERS_STILLS=1 ;;
    --skip-benchmark) SKIP_BENCHMARK=1 ;;
  esac
done

# Dynamic worker count safe for VM cores: 2 on 2-vCPU T4, up to 4 on >=8-vCPU L4/A100
if [[ -z "${WORKERS:-}" ]]; then
  CPU_CORES="$(nproc 2>/dev/null || echo 2)"
  if (( CPU_CORES >= 8 )); then
    WORKERS=4
  elif (( CPU_CORES >= 4 )); then
    WORKERS=3
  else
    WORKERS=2
  fi
fi

log() {
  printf '[colab-render %s] %s\n' "$(date '+%H:%M:%S')" "$*"
}

die() {
  printf '[colab-render ERROR] %s\n' "$*" >&2
  exit 1
}

# ---------------------------------------------------------------------------
# 1. Unpack /content/colab-render-bundle.tar.gz -> /content/agy-market-v231-promo
# ---------------------------------------------------------------------------
log "=== Step 1/8: Unpack render bundle ==="
if [[ "${SKIP_UNPACK:-0}" == "1" && -d "$WORK_DIR" ]]; then
  log "SKIP_UNPACK=1: using existing $WORK_DIR without unpacking bundle."
else
  if [[ ! -f "$BUNDLE_PATH" ]]; then
    die "Render bundle not found at $BUNDLE_PATH"
  fi
  if [[ ( "$SKIP_COVERS_STILLS" == "1" || "$SKIP_STILLS" == "1" ) && -d "$WORK_DIR" ]]; then
    log "Skip flag detected: preserving existing covers/ and out/stills/ while updating bundle files."
    mkdir -p "$WORK_DIR"
  else
    rm -rf "$WORK_DIR"
    mkdir -p "$WORK_DIR"
  fi
  tar -xzf "$BUNDLE_PATH" -C "$WORK_DIR"
fi
cd "$WORK_DIR"

log "VM host: $(uname -srm) | CPU cores: $(nproc) | RAM: $(free -h | awk '/^Mem:/ {print $2}') | WORKERS=${WORKERS}"
if command -v nvidia-smi >/dev/null 2>&1; then
  log "GPU: $(nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader | head -n 1)"
else
  log "GPU: nvidia-smi unavailable (CPU/SwiftShader fallback ready)"
fi

ensure_nvidia_egl() {
  if [[ -f /usr/lib64-nvidia/libEGL_nvidia.so.0 ]]; then
    mkdir -p /usr/share/glvnd/egl_vendor.d
    cat > /usr/share/glvnd/egl_vendor.d/10_nvidia.json <<'EOF'
{
  "file_format_version": "1.0.0",
  "ICD": {
    "library_path": "/usr/lib64-nvidia/libEGL_nvidia.so.0"
  }
}
EOF
    export LD_LIBRARY_PATH="/usr/lib64-nvidia:${LD_LIBRARY_PATH:-}"
    export __EGL_VENDOR_LIBRARY_FILENAMES="/usr/share/glvnd/egl_vendor.d/10_nvidia.json"
    export EGL_PLATFORM="surfaceless"
    log "NVIDIA surfaceless EGL ICD registered: /usr/share/glvnd/egl_vendor.d/10_nvidia.json"
  fi
  if [[ -f /usr/lib64-nvidia/libnvidia-encode.so.1 ]]; then
    export LD_LIBRARY_PATH="/usr/lib64-nvidia:${LD_LIBRARY_PATH:-}"
    log "NVIDIA NVENC library detected: /usr/lib64-nvidia/libnvidia-encode.so.1"
  fi
}

ensure_nvidia_egl

# ---------------------------------------------------------------------------
# 2. Ensure Node.js >= 22, ffmpeg, fonts-noto-cjk, and google-chrome-stable
# ---------------------------------------------------------------------------
log "=== Step 2/8: Verify/install Node.js >= 22, ffmpeg, Noto CJK fonts & Chrome ==="

ensure_node22() {
  local cur_major=0
  if command -v node >/dev/null 2>&1; then
    cur_major="$(node -p 'Number(process.versions.node.split(".")[0])' 2>/dev/null || echo 0)"
  fi
  if (( cur_major >= 22 )); then
    log "Node.js already ready: $(node -v)"
    return 0
  fi

  log "Installing prebuilt Node.js v22 Linux x64 binary tarball..."
  local tar_name=""
  tar_name="$(curl -fsSL --retry 2 --max-time 15 https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt 2>/dev/null \
    | awk '/linux-x64\.tar\.xz$/ {print $2; exit}' || true)"
  if [[ -z "$tar_name" ]]; then
    tar_name="node-v${NODE_FALLBACK_VER}-linux-x64.tar.xz"
  fi

  local tar_url="https://nodejs.org/dist/latest-v22.x/${tar_name}"
  if [[ "$tar_name" == "node-v${NODE_FALLBACK_VER}-linux-x64.tar.xz" ]]; then
    tar_url="https://nodejs.org/dist/v${NODE_FALLBACK_VER}/${tar_name}"
  fi

  local tmp_tar="/tmp/node-v22-linux-x64.tar.xz"
  curl -fsSL --retry 3 -o "$tmp_tar" "$tar_url"
  rm -rf /usr/local/node-v22
  mkdir -p /usr/local/node-v22
  tar -xJf "$tmp_tar" -C /usr/local/node-v22 --strip-components=1
  rm -f "$tmp_tar"
  ln -sf /usr/local/node-v22/bin/node /usr/local/bin/node
  ln -sf /usr/local/node-v22/bin/npm /usr/local/bin/npm
  ln -sf /usr/local/node-v22/bin/npx /usr/local/bin/npx
  export PATH="/usr/local/node-v22/bin:$PATH"

  local installed_major
  installed_major="$(node -p 'Number(process.versions.node.split(".")[0])')"
  (( installed_major >= 22 )) || die "Failed to install Node.js >= 22 (got $(node -v))"
  log "Node.js installed: $(node -v)"
}

ensure_apt_packages() {
  export DEBIAN_FRONTEND=noninteractive
  local need_pkgs=()
  command -v ffmpeg >/dev/null 2>&1 || need_pkgs+=(ffmpeg)
  command -v ffprobe >/dev/null 2>&1 || need_pkgs+=(ffmpeg)
  command -v fc-match >/dev/null 2>&1 || need_pkgs+=(fontconfig)
  command -v xz >/dev/null 2>&1 || need_pkgs+=(xz-utils)
  command -v curl >/dev/null 2>&1 || need_pkgs+=(curl)

  if [[ ! -f /usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc && ! -f /usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc ]]; then
    need_pkgs+=(fonts-noto-cjk)
  fi
  if [[ ! -f /usr/share/fonts/truetype/noto/NotoColorEmoji.ttf ]]; then
    need_pkgs+=(fonts-noto-color-emoji)
  fi
  if [[ ! -f /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf ]]; then
    need_pkgs+=(fonts-dejavu-core)
  fi

  if (( ${#need_pkgs[@]} > 0 )); then
    log "Installing system packages: ${need_pkgs[*]}"
    apt-get update -qq
    apt-get install -y -qq --no-install-recommends "${need_pkgs[@]}"
  else
    log "ffmpeg, fontconfig, Noto CJK & DejaVu Mono fonts already installed."
  fi

  fc-cache -fv >/dev/null 2>&1 || true
  log "CJK font match: $(fc-match 'Noto Sans CJK SC:style=Bold' 2>/dev/null || echo 'default')"
  log "Mono font match: $(fc-match 'DejaVu Sans Mono:style=Bold' 2>/dev/null || echo 'default')"
}

ensure_chrome() {
  local bin=""
  for cand in /usr/bin/google-chrome-stable /usr/bin/google-chrome /usr/bin/chromium-browser /usr/bin/chromium; do
    if [[ -x "$cand" ]]; then
      bin="$cand"
      break
    fi
  done

  if [[ -z "$bin" ]]; then
    export DEBIAN_FRONTEND=noninteractive
    log "Installing google-chrome-stable from official .deb..."
    apt-get update -qq
    local deb="/tmp/google-chrome-stable_current_amd64.deb"
    if curl -fsSL --retry 3 -o "$deb" https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb; then
      apt-get install -y -qq "$deb" || { dpkg -i "$deb" || true; apt-get -f install -y -qq; }
      rm -f "$deb"
    else
      log "Official Chrome .deb download failed; falling back to apt chromium..."
      apt-get install -y -qq chromium-browser || apt-get install -y -qq chromium
    fi

    for cand in /usr/bin/google-chrome-stable /usr/bin/google-chrome /usr/bin/chromium-browser /usr/bin/chromium; do
      if [[ -x "$cand" ]]; then
        bin="$cand"
        break
      fi
    done
  fi

  [[ -n "$bin" ]] || die "Could not find or install Chrome/Chromium binary."
  export CHROME_BIN="$bin"
  log "Browser ready: $CHROME_BIN ($("$CHROME_BIN" --version))"
}

ensure_apt_packages
ensure_node22
ensure_chrome

# Read outputMp4 & stillCount dynamically from video.config.json
OUTPUT_MP4="$(node -p 'JSON.parse(require("node:fs").readFileSync("video.config.json","utf8")).outputMp4 || "out/agy-market-v231-promo.mp4"')"
EXPECTED_STILLS="$(node -p 'Number(JSON.parse(require("node:fs").readFileSync("video.config.json","utf8")).stillCount || 15)')"
log "Config resolved: OUTPUT_MP4=${OUTPUT_MP4}, EXPECTED_STILLS=${EXPECTED_STILLS}"

# ---------------------------------------------------------------------------
# 3. Extract 721 60fps 1920x1080 frames from honkai3-source.mp4
# ---------------------------------------------------------------------------
log "=== Step 3/8: Extract 60fps Honkai3 dynamic wallpaper frames ==="
SRC_MP4="assets/showcase/honkai3-source.mp4"
FRAMES_DIR="assets/showcase/honkai3-frames"
[[ -f "$SRC_MP4" ]] || die "Missing source wallpaper video: $SRC_MP4"

EXISTING_FRAMES=0
if [[ -d "$FRAMES_DIR" ]]; then
  EXISTING_FRAMES="$(find "$FRAMES_DIR" -maxdepth 1 -type f -name '*.jpg' | wc -l | tr -d ' ')"
fi

if [[ "$SKIP_COVERS_STILLS" == "1" && "$EXISTING_FRAMES" -ge 600 ]]; then
  log "SKIP_COVERS_STILLS=1: reusing ${EXISTING_FRAMES} existing frames in ${FRAMES_DIR}"
  FRAME_COUNT="$EXISTING_FRAMES"
else
  rm -rf "$FRAMES_DIR"
  mkdir -p "$FRAMES_DIR"
  t_extract_start="$(date +%s)"
  ffmpeg -y -hide_banner -loglevel error \
    -i "$SRC_MP4" \
    -vf "fps=60,scale=1920:1080:flags=lanczos" \
    -start_number 0 \
    -q:v 4 \
    -frames:v 721 \
    "$FRAMES_DIR/%04d.jpg"
  t_extract_end="$(date +%s)"

  FRAME_COUNT="$(find "$FRAMES_DIR" -maxdepth 1 -type f -name '*.jpg' | wc -l | tr -d ' ')"
  log "Extracted ${FRAME_COUNT} frames into ${FRAMES_DIR} in $((t_extract_end - t_extract_start))s"
fi
(( FRAME_COUNT >= 600 )) || die "Expected ~721 extracted frames, got only ${FRAME_COUNT}"

# ---------------------------------------------------------------------------
# 4. Run --benchmark FIRST to verify hardware gl=egl & h264_nvenc
# ---------------------------------------------------------------------------
log "=== Step 4/8: Benchmark hardware gl=egl & h264_nvenc ==="
if [[ "$SKIP_BENCHMARK" == "1" ]]; then
  log "SKIP_BENCHMARK=1: skipping pre-render benchmark."
else
  node scripts/render-video.mjs --benchmark --gl="$GL_MODE" --workers="$WORKERS"
fi

# ---------------------------------------------------------------------------
# 5. Render 16:9 (1920x1080) & 4:3 (1600x1200) Bilibili Covers
# ---------------------------------------------------------------------------
log "=== Step 5/8: Render Bilibili 16:9 & 4:3 covers ==="
if [[ "$SKIP_COVERS_STILLS" == "1" && -s covers/cover-16x9.png && -s covers/cover-4x3.png ]]; then
  log "SKIP_COVERS_STILLS=1: reusing existing covers/cover-16x9.png & covers/cover-4x3.png"
else
  node scripts/render-covers.mjs
fi
[[ -s covers/cover-16x9.png ]] || die "Missing covers/cover-16x9.png"
[[ -s covers/cover-4x3.png ]] || die "Missing covers/cover-4x3.png"

# ---------------------------------------------------------------------------
# 6. Render 15 Lossless 1920x1080 Preview Stills for Visual QA
# ---------------------------------------------------------------------------
log "=== Step 6/8: Render ${EXPECTED_STILLS} preview stills -> out/stills ==="
EXISTING_STILLS=0
if [[ -d out/stills ]]; then
  EXISTING_STILLS="$(find out/stills -maxdepth 1 -type f -name '*.png' | wc -l | tr -d ' ')"
fi
if [[ ( "$SKIP_COVERS_STILLS" == "1" || "$SKIP_STILLS" == "1" ) && "$EXISTING_STILLS" -ge "$EXPECTED_STILLS" ]]; then
  log "Skipping preview stills render: reusing ${EXISTING_STILLS} existing PNGs in out/stills/"
  STILL_COUNT="$EXISTING_STILLS"
else
  rm -rf out/stills
  node scripts/render-video.mjs --preview-stills=out/stills --gl="$GL_MODE"
  STILL_COUNT="$(find out/stills -maxdepth 1 -type f -name '*.png' | wc -l | tr -d ' ')"
  log "Generated ${STILL_COUNT} preview stills in out/stills/"
fi
(( STILL_COUNT >= EXPECTED_STILLS )) || die "Expected ${EXPECTED_STILLS} preview stills, got ${STILL_COUNT}"

# ---------------------------------------------------------------------------
# 7. Render Master 1920x1080 @ 60fps H.264 + AAC Video
# ---------------------------------------------------------------------------
log "=== Step 7/8: Render 1080p60 master MP4 -> ${OUTPUT_MP4} (workers=${WORKERS}, fps=${FPS}, gl=${GL_MODE}) ==="
node scripts/render-video.mjs \
  --workers="$WORKERS" \
  --fps="$FPS" \
  --quality="$QUALITY" \
  --gl="$GL_MODE" \
  --out="$OUTPUT_MP4"
[[ -s "$OUTPUT_MP4" ]] || die "Missing ${OUTPUT_MP4}"

# ---------------------------------------------------------------------------
# 8. Run ffprobe verification & pack /content/render-outputs.tar.gz + 17 MiB parts
# ---------------------------------------------------------------------------
log "=== Step 8/8: Verify media with ffprobe & pack ${OUTPUT_ARCHIVE} ==="

verify_media() {
  OUTPUT_MP4="$OUTPUT_MP4" node --input-type=module -e '
    import { execFileSync } from "node:child_process";
    const mp4Path = process.env.OUTPUT_MP4;
    const probe = (p) => JSON.parse(execFileSync("ffprobe", [
      "-v", "error", "-print_format", "json", "-show_format", "-show_streams", p,
    ], { encoding: "utf8" }));

    const mp4 = probe(mp4Path);
    const v = mp4.streams.find((s) => s.codec_type === "video");
    const a = mp4.streams.find((s) => s.codec_type === "audio");
    if (!v || v.width !== 1920 || v.height !== 1080 || v.codec_name !== "h264" || v.pix_fmt !== "yuv420p" || v.r_frame_rate !== "60/1") {
      throw new Error("MP4 video stream verification failed: " + JSON.stringify(v));
    }
    if (!a || a.codec_name !== "aac" || Number(a.sample_rate) !== 48000 || Number(a.channels) !== 2) {
      throw new Error("MP4 audio stream verification failed: " + JSON.stringify(a));
    }

    const c16 = probe("covers/cover-16x9.png").streams[0];
    if (!c16 || c16.width !== 1920 || c16.height !== 1080) {
      throw new Error("cover-16x9.png verification failed: " + JSON.stringify(c16));
    }
    const c43 = probe("covers/cover-4x3.png").streams[0];
    if (!c43 || c43.width !== 1600 || c43.height !== 1200) {
      throw new Error("cover-4x3.png verification failed: " + JSON.stringify(c43));
    }

    console.log(JSON.stringify({
      mp4: {
        path: mp4Path,
        durationSec: Number(mp4.format.duration),
        sizeMB: Number((Number(mp4.format.size) / (1024 * 1024)).toFixed(2)),
        video: `${v.width}x${v.height} ${v.codec_name} ${v.profile} L${v.level} ${v.pix_fmt} ${v.r_frame_rate} (${v.nb_frames} frames)`,
        audio: `${a.codec_name} ${a.sample_rate}Hz ${a.channels}ch ${Math.round(Number(a.bit_rate || 0) / 1000)}kbps`,
      },
      cover16x9: `${c16.width}x${c16.height} ${c16.codec_name}`,
      cover4x3: `${c43.width}x${c43.height} ${c43.codec_name}`,
    }, null, 2));
  '
}

verify_media

rm -f "$OUTPUT_ARCHIVE"
tar -czf "$OUTPUT_ARCHIVE" \
  -C "$WORK_DIR" \
  "$OUTPUT_MP4" \
  covers/cover-16x9.png \
  covers/cover-4x3.png \
  out/stills

log "Packed outputs archive:"
ls -lh "$OUTPUT_ARCHIVE"
sha256sum "$OUTPUT_ARCHIVE"
tar -tzf "$OUTPUT_ARCHIVE"

rm -f "${OUTPUT_ARCHIVE}.part"*
split -b 17m -d "$OUTPUT_ARCHIVE" "${OUTPUT_ARCHIVE}.part"
log "Split outputs archive into <=17MiB transfer parts:"
ls -lh "${OUTPUT_ARCHIVE}.part"*
sha256sum "${OUTPUT_ARCHIVE}.part"*
log "=== ALL RENDER STEPS COMPLETE ==="
