#!/usr/bin/env python3
"""
audit-tts.py

Stage 1 (acoustic/format) + Stage 2 (offline local faster-whisper ASR) per-sentence
audit for `audio/vo/*.mp3` against `docs/narration-script.json` and `audio/timeline.json`.

Verified Windows runtime workarounds applied:
1. Prepend `site-packages/nvidia/*/bin` directories to `os.environ['PATH']`
   and call `os.add_dll_directory()` BEFORE importing `ctranslate2`/`faster_whisper`
   so `cublas64_12.dll` resolves reliably during `model.encode()`.
2. Decode each MP3 via `ffmpeg -f f32le -ac 1 -ar 16000` into a float32
   `numpy.ndarray` and pass the array directly to `model.transcribe(wav_np, ...)`
   to bypass PyAV 19.0.2's incompatible `metadata_errors` kwarg in faster-whisper 1.2.1.

Also concatenates all 15 VO clips (with 0.5s silence spacers) into
`audio/vo-audit-reel.mp3` for convenient sequential review, and writes
privacy-safe `audio/vo-audit.json` (relative paths only).
"""

from __future__ import annotations

import json
import os
import re
import site
import subprocess
import sys
import time
from datetime import datetime, timezone
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

_DLL_HANDLES: list[Any] = []


def register_nvidia_dll_paths() -> list[str]:
    """Register site-packages/nvidia/*/bin via both os.add_dll_directory and PATH prepend."""
    if sys.platform != "win32":
        return []

    roots: list[Path] = []
    for candidate in list(site.getsitepackages()) + [site.getusersitepackages(), *sys.path]:
        if not candidate:
            continue
        p = Path(candidate)
        if p.name == "site-packages" and p.is_dir():
            roots.append(p)
        elif (p / "nvidia").is_dir():
            roots.append(p)

    discovered: list[Path] = []
    seen: set[str] = set()
    for root in roots:
        nvidia_dir = root / "nvidia"
        if not nvidia_dir.is_dir():
            continue
        for pkg in sorted(nvidia_dir.iterdir(), key=lambda x: x.name.lower()):
            bin_dir = pkg / "bin"
            if not bin_dir.is_dir():
                continue
            resolved = bin_dir.resolve()
            key = os.path.normcase(str(resolved))
            if key not in seen:
                seen.add(key)
                discovered.append(resolved)

    registered: list[str] = []
    for d in discovered:
        ds = str(d)
        if hasattr(os, "add_dll_directory"):
            try:
                _DLL_HANDLES.append(os.add_dll_directory(ds))
            except OSError:
                pass
        registered.append(ds)

    if registered:
        existing = os.environ.get("PATH", "")
        existing_parts = [p for p in existing.split(os.pathsep) if p]
        existing_norm = {os.path.normcase(p) for p in existing_parts}
        to_prepend = [d for d in registered if os.path.normcase(d) not in existing_norm]
        if to_prepend:
            os.environ["PATH"] = os.pathsep.join(to_prepend + existing_parts)

    return registered


NVIDIA_DLL_DIRS = register_nvidia_dll_paths()

import numpy as np  # noqa: E402

PROJECT_ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = PROJECT_ROOT / "video.config.json"
SCRIPT_PATH = PROJECT_ROOT / "docs" / "narration-script.json"
TIMELINE_PATH = PROJECT_ROOT / "audio" / "timeline.json"
VO_DIR = PROJECT_ROOT / "audio" / "vo"
OUT_PATH = PROJECT_ROOT / "audio" / "vo-audit.json"
REEL_PATH = PROJECT_ROOT / "audio" / "vo-audit-reel.mp3"
SPACER_SEC = 0.5


def ffprobe_json(path: Path) -> dict[str, Any]:
    proc = subprocess.run(
        [
            "ffprobe",
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            str(path),
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return json.loads(proc.stdout)


def detect_acoustics(path: Path) -> dict[str, Any]:
    proc = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "info",
            "-i",
            str(path),
            "-af",
            "volumedetect,silencedetect=noise=-38dB:d=0.65",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    stderr = proc.stderr or ""
    mean_m = re.search(r"mean_volume:\s*([-\d.]+)\s*dB", stderr)
    max_m = re.search(r"max_volume:\s*([-\d.]+)\s*dB", stderr)

    silences: list[dict[str, float]] = []
    cur_start: float | None = None
    for line in stderr.splitlines():
        sm = re.search(r"silence_start:\s*([-\d.]+)", line)
        if sm:
            cur_start = float(sm.group(1))
        em = re.search(r"silence_end:\s*([-\d.]+)\s*\|\s*silence_duration:\s*([-\d.]+)", line)
        if em:
            silences.append(
                {
                    "startSec": round(
                        cur_start if cur_start is not None else max(0.0, float(em.group(1)) - float(em.group(2))),
                        3,
                    ),
                    "endSec": round(float(em.group(1)), 3),
                    "durationSec": round(float(em.group(2)), 3),
                }
            )
            cur_start = None

    return {
        "meanVolumeDb": float(mean_m.group(1)) if mean_m else None,
        "maxVolumeDb": float(max_m.group(1)) if max_m else None,
        "internalSilences": silences,
    }


def decode_audio_ffmpeg_16k(path: Path) -> np.ndarray:
    """Decode audio to 16 kHz mono float32 ndarray via ffmpeg (bypasses PyAV 19.0.2)."""
    proc = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(path),
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "f32le",
            "pipe:1",
        ],
        capture_output=True,
        check=True,
    )
    return np.frombuffer(proc.stdout, dtype=np.float32).copy()


def build_audit_reel(clip_paths: list[Path], out_path: Path, spacer_sec: float = SPACER_SEC) -> dict[str, Any] | None:
    """Concatenate all existing VO clips with 0.5s silence spacers into audio/vo-audit-reel.mp3."""
    if not clip_paths:
        return None

    cmd: list[str] = ["ffmpeg", "-v", "error", "-y"]
    for p in clip_paths:
        cmd.extend(["-i", str(p)])

    filter_parts: list[str] = []
    concat_inputs: list[str] = []
    n = len(clip_paths)
    for i in range(n):
        filter_parts.append(f"[{i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono[c{i}]")
        concat_inputs.append(f"[c{i}]")
        if i < n - 1:
            filter_parts.append(f"anullsrc=r=48000:cl=mono,atrim=0:{spacer_sec:.3f}[s{i}]")
            concat_inputs.append(f"[s{i}]")

    total_segments = len(concat_inputs)
    filter_parts.append(f"{''.join(concat_inputs)}concat=n={total_segments}:v=0:a=1[reel]")

    cmd.extend(
        [
            "-filter_complex",
            ";".join(filter_parts),
            "-map",
            "[reel]",
            "-ar",
            "48000",
            "-ac",
            "1",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            str(out_path),
        ]
    )
    subprocess.run(cmd, capture_output=True, check=True)
    probe = ffprobe_json(out_path)
    return {
        "file": "audio/vo-audit-reel.mp3",
        "clipCount": n,
        "spacerSec": spacer_sec,
        "durationSec": round(float(probe.get("format", {}).get("duration") or 0.0), 3),
        "sizeBytes": int(probe.get("format", {}).get("size") or out_path.stat().st_size),
    }


def count_spoken_units(text: str) -> int:
    """Estimate spoken syllable/character units for Chinese + English mixed text."""
    cjk = len(re.findall(r"[\u4e00-\u9fff]", text))
    ascii_words = re.findall(r"[A-Za-z0-9]+", text)
    ascii_units = sum(max(1, min(4, len(w) // 2 + 1)) for w in ascii_words)
    return cjk + ascii_units


def normalize_for_compare(text: str) -> str:
    s = text.lower()
    s = re.sub(r"[\s\W_]+", "", s, flags=re.UNICODE)
    return s


def find_cached_whisper_model() -> tuple[str, Path] | tuple[None, None]:
    hf_hub = Path.home() / ".cache" / "huggingface" / "hub"
    candidates = [
        ("large-v3-turbo", "models--mobiuslabsgmbh--faster-whisper-large-v3-turbo"),
        ("large-v3-turbo", "models--Systran--faster-whisper-large-v3-turbo"),
        ("large-v3", "models--Systran--faster-whisper-large-v3"),
        ("medium", "models--Systran--faster-whisper-medium"),
        ("small", "models--Systran--faster-whisper-small"),
        ("base", "models--Systran--faster-whisper-base"),
        ("tiny", "models--Systran--faster-whisper-tiny"),
    ]
    for label, folder in candidates:
        snaps_dir = hf_hub / folder / "snapshots"
        if not snaps_dir.is_dir():
            continue
        for snap in sorted(snaps_dir.iterdir()):
            if (snap / "model.bin").is_file():
                return label, snap
    return None, None


def init_asr_model() -> tuple[Any, dict[str, Any]]:
    label, snap_path = find_cached_whisper_model()
    if not snap_path or not label:
        return None, {"engine": "none", "reason": "no_offline_cached_faster_whisper_model"}

    from faster_whisper import WhisperModel  # noqa: WPS433

    # Try RTX GPU with float16 (Blackwell sm_120 safe), fall back to CPU int8
    for device, compute_type in [("cuda", "float16"), ("cpu", "int8")]:
        t0 = time.perf_counter()
        try:
            model = WhisperModel(
                str(snap_path),
                device=device,
                compute_type=compute_type,
                local_files_only=True,
            )
            # Quick smoke encode test to catch missing cublas64_12.dll early
            probe_wav = np.zeros(16000, dtype=np.float32)
            segs, _ = model.transcribe(probe_wav, language="zh", beam_size=1)
            list(segs)
            return model, {
                "engine": "faster_whisper",
                "modelLabel": label,
                "device": device,
                "computeType": compute_type,
                "loadSec": round(time.perf_counter() - t0, 3),
                "nvidiaDllDirsCount": len(NVIDIA_DLL_DIRS),
                "pyavBypass": "ffmpeg_f32le_16k_ndarray",
            }
        except Exception as exc:  # noqa: BLE001
            if device == "cuda":
                print(f"[audit-tts] CUDA float16 unavailable ({type(exc).__name__}); falling back to CPU int8...")
            else:
                return None, {"engine": "error", "error": type(exc).__name__}

    return None, {"engine": "none"}


def main() -> int:
    if not SCRIPT_PATH.is_file():
        print("[audit-tts] ERROR: missing docs/narration-script.json", file=sys.stderr)
        return 1

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8")) if CONFIG_PATH.is_file() else {}
    script = json.loads(SCRIPT_PATH.read_text(encoding="utf-8"))
    timeline = json.loads(TIMELINE_PATH.read_text(encoding="utf-8")) if TIMELINE_PATH.is_file() else {}
    timeline_by_id = {line["id"]: line for line in timeline.get("lines", [])}

    asr_model, asr_meta = init_asr_model()
    print(f"[audit-tts] ASR backend: {json.dumps(asr_meta, ensure_ascii=False)}")

    initial_prompt = (
        "以下是一段中文技术介绍旁白，包含术语：Antigravity、AGY Market、v2.3.1、v2.6.0、v2.43、"
        "/theme、Obsidian Aurora、Apply、CDP、SVG、MCP Apps、Agent Plugins、Wallpaper Prism、"
        "Workspace Trust、Floating Composer、GitHub、npx、Star、侧边栏、插件市场、原生主题、色卡、门禁、防撞库。"
    )

    results: list[dict[str, Any]] = []
    existing_clip_paths: list[Path] = []
    pass_count = 0
    warn_count = 0
    fail_count = 0

    for idx, line in enumerate(script.get("lines", []), start=1):
        line_id = line["id"]
        rel_vo = f"audio/vo/{line_id}.mp3"
        vo_path = VO_DIR / f"{line_id}.mp3"
        flags: list[str] = []

        if not vo_path.is_file():
            fail_count += 1
            results.append(
                {
                    "index": idx,
                    "id": line_id,
                    "voFile": rel_vo,
                    "status": "FAIL",
                    "flags": ["missing_file"],
                }
            )
            continue

        existing_clip_paths.append(vo_path)
        probe = ffprobe_json(vo_path)
        audio_stream = next((s for s in probe.get("streams", []) if s.get("codec_type") == "audio"), None)
        if not audio_stream:
            fail_count += 1
            results.append(
                {
                    "index": idx,
                    "id": line_id,
                    "voFile": rel_vo,
                    "status": "FAIL",
                    "flags": ["no_audio_stream"],
                }
            )
            continue

        duration_sec = round(float(probe.get("format", {}).get("duration") or audio_stream.get("duration") or 0.0), 3)
        sample_rate = int(audio_stream.get("sample_rate") or 0)
        channels = int(audio_stream.get("channels") or 0)
        bit_rate = int(audio_stream.get("bit_rate") or probe.get("format", {}).get("bit_rate") or 0)
        size_bytes = int(probe.get("format", {}).get("size") or vo_path.stat().st_size)

        acoustics = detect_acoustics(vo_path)
        mean_db = acoustics["meanVolumeDb"]
        max_db = acoustics["maxVolumeDb"]
        silences = acoustics["internalSilences"]

        spoken_units = count_spoken_units(line["subtitle"])
        units_per_sec = round(spoken_units / duration_sec, 2) if duration_sec > 0 else 0.0

        # Deterministic Stage 1 gates
        if sample_rate != 48000:
            flags.append(f"unexpected_sample_rate:{sample_rate}")
        if channels != 1:
            flags.append(f"unexpected_channels:{channels}")
        if duration_sec < 1.5 or duration_sec > 12.0:
            flags.append(f"duration_out_of_range:{duration_sec}s")
        if line_id == "13_prism_cameo" and (duration_sec < 4.0 or duration_sec > 5.0):
            flags.append(f"cameo_duration_budget:{duration_sec}s")
        if units_per_sec < 3.2 or units_per_sec > 8.5:
            flags.append(f"speaking_rate_outlier:{units_per_sec}/s")
        if mean_db is None or mean_db < -26.0 or mean_db > -12.0:
            flags.append(f"mean_volume_out_of_range:{mean_db}dB")
        if max_db is None or max_db > -0.5:
            flags.append(f"peak_too_hot:{max_db}dB")
        if silences:
            flags.append(f"internal_silence_gap:{len(silences)}")

        # Stage 2 local ASR check
        asr_text = ""
        avg_logprob = None
        no_speech_prob = None
        asr_elapsed = None
        similarity = None
        asr_len_ratio = None

        if asr_model is not None:
            t0 = time.perf_counter()
            wav_np = decode_audio_ffmpeg_16k(vo_path)
            segs_iter, _ = asr_model.transcribe(
                wav_np,
                language="zh",
                beam_size=5,
                vad_filter=False,
                condition_on_previous_text=False,
                initial_prompt=initial_prompt,
            )
            segs = list(segs_iter)
            asr_elapsed = round(time.perf_counter() - t0, 3)
            asr_text = "".join(s.text.strip() for s in segs).strip()
            if segs:
                avg_logprob = round(sum(s.avg_logprob for s in segs) / len(segs), 4)
                no_speech_prob = round(max(s.no_speech_prob for s in segs), 4)
            else:
                flags.append("asr_empty_output")

            norm_ref = normalize_for_compare(line["subtitle"])
            norm_hyp = normalize_for_compare(asr_text)
            if norm_ref:
                similarity = round(SequenceMatcher(None, norm_ref, norm_hyp).ratio(), 3)
                asr_len_ratio = round(len(norm_hyp) / len(norm_ref), 3)
                if asr_len_ratio < 0.55 or asr_len_ratio > 1.55:
                    flags.append(f"asr_length_ratio_outlier:{asr_len_ratio}")
            if no_speech_prob is not None and no_speech_prob > 0.6:
                flags.append(f"high_no_speech_prob:{no_speech_prob}")

        hard_fail_prefixes = (
            "missing_file",
            "no_audio_stream",
            "unexpected_sample_rate",
            "unexpected_channels",
            "duration_out_of_range",
            "mean_volume_out_of_range",
            "peak_too_hot",
            "asr_empty_output",
        )
        has_hard_fail = any(f.startswith(hard_fail_prefixes) for f in flags)
        if has_hard_fail:
            status = "FAIL"
            fail_count += 1
        elif flags:
            status = "WARN"
            warn_count += 1
        else:
            status = "PASS"
            pass_count += 1

        tl = timeline_by_id.get(line_id, {})
        results.append(
            {
                "index": idx,
                "id": line_id,
                "act": line.get("act"),
                "stepLabel": line.get("stepLabel"),
                "voFile": rel_vo,
                "startSec": tl.get("startSec"),
                "endSec": tl.get("endSec"),
                "durationSec": duration_sec,
                "sampleRate": sample_rate,
                "channels": channels,
                "bitRate": bit_rate,
                "sizeBytes": size_bytes,
                "spokenUnits": spoken_units,
                "unitsPerSec": units_per_sec,
                "meanVolumeDb": mean_db,
                "maxVolumeDb": max_db,
                "internalSilences": silences,
                "subtitle": line["subtitle"],
                "ttsText": line["text"],
                "asrText": asr_text,
                "avgLogprob": avg_logprob,
                "noSpeechProb": no_speech_prob,
                "charSimilarity": similarity,
                "asrLenRatio": asr_len_ratio,
                "asrElapsedSec": asr_elapsed,
                "flags": flags,
                "status": status,
            }
        )
        print(
            f"  [{idx:02d} {line_id:20s}] {status:4s} dur={duration_sec:5.2f}s rate={units_per_sec:4.2f}/s "
            f"mean={mean_db:5.1f}dB max={max_db:4.1f}dB sim={similarity} ratio={asr_len_ratio} "
            f"flags={flags} | ASR: {asr_text}"
        )

    reel_meta = None
    if len(existing_clip_paths) == len(script.get("lines", [])) and existing_clip_paths:
        reel_meta = build_audit_reel(existing_clip_paths, REEL_PATH, SPACER_SEC)
        print(
            f"\n[audit-tts] Built {reel_meta['file']} ({reel_meta['clipCount']} clips + {SPACER_SEC}s spacers, "
            f"duration={reel_meta['durationSec']}s, size={reel_meta['sizeBytes']} bytes)."
        )

    report = {
        "projectSlug": cfg.get("projectSlug", "agy-market-v231-promo"),
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "ttsModel": timeline.get("meta", {}).get("ttsModel"),
        "totalDurationSec": timeline.get("totalDurationSec"),
        "asrBackend": asr_meta,
        "auditReel": reel_meta,
        "summary": {
            "total": len(results),
            "pass": pass_count,
            "warn": warn_count,
            "fail": fail_count,
        },
        "clips": results,
    }
    OUT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"[audit-tts] Wrote audio/vo-audit.json "
        f"(total={len(results)}, pass={pass_count}, warn={warn_count}, fail={fail_count})."
    )
    return 1 if fail_count > 0 else 0


if __name__ == "__main__":
    raise SystemExit(main())
