#!/usr/bin/env python3
"""tinyasr speech-to-text worker for DSH voice input.

Protocol: argv[1] is a language hint ("auto" for automatic detection), stdin is a
canonical 16 kHz mono PCM16 WAV, stdout is one line of JSON:
  {"text": str, "language": str | null, "audio_seconds": float}
With "auto", the recording is split at pauses and sent language changes are
detected and transcribed piece by piece, so one recording may contain several
languages. An explicit hint transcribes the whole recording in that language.
Errors go to stderr and exit non-zero.
"""
import json
import os
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent
# Development fallback: a sibling ../libs folder (not shipped in the published plugin).
_LIBS = ROOT.parent / "libs"
if _LIBS.is_dir():
    sys.path.insert(0, str(_LIBS))

# The languages exposed by the DSH provider. Auto-detection chooses among these.
DETECT_LANGUAGES = ["zh", "en", "yue", "ja", "ko", "es", "fr", "de", "ru", "pt"]
SR = 16000
# Tunable via environment: edge padding, pause needed to start a new language window, minimum window speech.
PAD_S = float(os.environ.get("TINYASR_PAD_S", "0.10"))
LANG_GAP_S = float(os.environ.get("TINYASR_LANG_GAP_S", "0.3"))
MIN_WINDOW_S = float(os.environ.get("TINYASR_MIN_WINDOW_S", "1.5"))


def speech_regions(audio, frame_ms=20, min_gap_s=0.30, min_speech_s=0.15, pad_s=None):
    """Return (start, end) sample ranges that contain speech, using a simple energy VAD."""
    import numpy as np
    if pad_s is None:
        pad_s = PAD_S

    hop = int(SR * frame_ms / 1000)
    n = len(audio) // hop
    if n == 0:
        return []
    frames = audio[: n * hop].reshape(n, hop).astype(np.float64)
    rms = np.sqrt(np.mean(frames * frames, axis=1) + 1e-12)
    p10, p95 = np.percentile(rms, 10), np.percentile(rms, 95)
    threshold = max(p95 * 0.06, p10 * 3.0, 0.002)
    active = rms > threshold
    gap_frames = int(min_gap_s / (frame_ms / 1000))
    i = 0
    while i < n:
        if not active[i]:
            j = i
            while j < n and not active[j]:
                j += 1
            if j - i <= gap_frames and i > 0 and j < n:
                active[i:j] = True
            i = j
        else:
            i += 1
    regions = []
    i = 0
    while i < n:
        if active[i]:
            j = i
            while j < n and active[j]:
                j += 1
            if (j - i) * hop >= min_speech_s * SR:
                start = max(0, i * hop - int(pad_s * SR))
                end = min(len(audio), j * hop + int(pad_s * SR))
                regions.append((start, end))
            i = j
        else:
            i += 1
    merged = []
    for start, end in regions:
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    return merged


def language_windows(regions, max_speech_s=8.0, long_gap_s=None):
    """Group speech regions into windows: start a new window at a pause of at
    least long_gap_s seconds, or when a window reaches max_speech_s seconds."""
    if long_gap_s is None:
        long_gap_s = LANG_GAP_S
    windows = []
    current = None
    for start, end in regions:
        if current is None:
            current = [start, end]
            continue
        gap = (start - current[1]) / SR
        if gap >= long_gap_s or (end - current[0]) / SR > max_speech_s:
            windows.append(tuple(current))
            current = [start, end]
        else:
            current[1] = end
    if current is not None:
        windows.append(tuple(current))
    return windows


def transcribe_auto(transcriber, audio):
    """Transcribe one recording; switch language between pause-separated parts."""
    regions = speech_regions(audio)
    windows = language_windows(regions)
    if len(windows) <= 1:
        transcript = transcriber.transcribe(audio, language=None)
        return transcript.text, transcript.language or "auto", len(audio) / SR
    whole = transcriber.detect_language(audio)
    fallback = whole.code if whole else None
    labels = []
    previous = fallback
    for start, end in windows:
        if (end - start) / SR < MIN_WINDOW_S:
            code = previous or fallback
        else:
            detected = transcriber.detect_language(audio[start:end])
            code = detected.code if detected else (previous or fallback)
        if code is None:
            transcript = transcriber.transcribe(audio[start:end], language=None)
            code = transcript.language
        labels.append(code)
        previous = code
    spans = []
    for (start, end), code in zip(windows, labels):
        if spans and spans[-1][2] == code:
            spans[-1] = (spans[-1][0], end, code)
        else:
            spans.append((start, end, code))
    texts, used = [], []
    for start, end, code in spans:
        transcript = transcriber.transcribe(audio[start:end], language=code)
        text = transcript.text.strip()
        if text:
            texts.append(text)
            used.append(transcript.language or code)
    language = "+".join(dict.fromkeys(used)) if used else "auto"
    return "\n".join(texts), language, len(audio) / SR


def main() -> int:
    hint = (sys.argv[1] if len(sys.argv) > 1 else "auto").strip() or "auto"
    data = sys.stdin.buffer.read()
    if not data:
        print("empty audio", file=sys.stderr)
        return 1
    from tinyasr_kit import Transcriber, load_audio
    from tinyasr_kit.downloads import default_model_dir
    from tinyasr_kit.languages import find_language
    from tinyasr_kit.models import LANGUAGE_ID_FILE, MODEL_FILES, PARAGRAPH_FILE, VAD_FILE, _MANIFEST

    model_dir_path = pathlib.Path(os.environ.get("TINYASR_MODEL_DIR") or default_model_dir())
    cache_dir = model_dir_path / _MANIFEST["revision"][:12]

    def model_file_exists(code):
        kit_code = find_language(code, MODEL_FILES)
        return kit_code is not None and (cache_dir / MODEL_FILES[kit_code]).exists()

    # The plugin passes the downloaded language codes; never fall back to automatic downloads.
    raw_allowed = os.environ.get("TINYASR_LANGUAGES")
    if raw_allowed is None:
        allowed = [code for code in DETECT_LANGUAGES if model_file_exists(code)]
    else:
        wanted = {part.strip() for part in raw_allowed.split(",") if part.strip()}
        allowed = [code for code in DETECT_LANGUAGES if code in wanted]
        if not allowed:
            print("No TinyASR language model is downloaded. Open Plugins -> TinyASR 本地语音转写 and download a language first.", file=sys.stderr)
            return 1
        missing_support = [name for name in (VAD_FILE, LANGUAGE_ID_FILE, PARAGRAPH_FILE) if not (cache_dir / name).exists()]
        if missing_support:
            print("TinyASR support files are missing (" + ", ".join(missing_support) + "). Open the TinyASR plugin page and download a language model first.", file=sys.stderr)
            return 1
        # Re-check the files themselves: a deleted model must not be re-downloaded by tinyasr-kit at recognition time.
        allowed = [code for code in allowed if model_file_exists(code)]
        if not allowed:
            print("The TinyASR language models selected here are missing on disk. Open the plugin page and download them again.", file=sys.stderr)
            return 1
    if hint.lower() != "auto" and hint not in allowed:
        print(f"TinyASR model for language '{hint}' is not downloaded. Open the plugin page and download it first.", file=sys.stderr)
        return 1

    model_dir = os.environ.get("TINYASR_MODEL_DIR") or None
    threads_env = os.environ.get("TINYASR_THREADS", "").strip()
    threads = int(threads_env) if threads_env else min(4, os.cpu_count() or 1)
    transcriber = Transcriber(languages=allowed, threads=threads, model_dir=model_dir)
    if hint.lower() == "auto":
        audio = load_audio(data)
        text, language, audio_seconds = transcribe_auto(transcriber, audio)
    else:
        transcript = transcriber.transcribe(data, language=hint)
        text, language, audio_seconds = transcript.text, transcript.language, transcript.duration
    result = {
        "text": text,
        "language": language,
        "audio_seconds": audio_seconds,
    }
    sys.stdout.write(json.dumps(result, ensure_ascii=False) + "\n")
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # report a single diagnostic line to the Host
        print(f"{type(exc).__name__}: {exc}", file=sys.stderr)
        sys.exit(1)