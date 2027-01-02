#!/usr/bin/env python3
"""TinyASR model inventory, download, and removal for the DSH plugin.

The plugin owns the pinned model manifest and downloader. Only Python's standard
library is required. Downloads happen only in download mode, triggered by the UI.

Modes:
  status                 -> {"languages": [...], "support": bool, "modelDir": str, "native": {...}}
  download <ui-code>     -> download that language model and shared support files, then status
  remove <ui-code>       -> delete that language model file (shared files affect every language using them), then status
"""
import hashlib
import json
import os
import pathlib
import sys
import tempfile
import urllib.request
import zlib

ROOT = pathlib.Path(__file__).resolve().parent
MANIFEST = json.loads((ROOT / "models_manifest.json").read_text(encoding="utf-8"))
UI_LANGUAGES = ["zh", "en", "yue", "ja", "ko", "es", "fr", "de", "ru", "pt"]
SUPPORT = MANIFEST["support"]
SUPPORT_FILES = [SUPPORT["vad"], SUPPORT["languageId"], SUPPORT["paragraph"]]
LANGUAGES = MANIFEST["languages"]
FILES = MANIFEST["files"]


def default_model_dir() -> pathlib.Path:
    base = os.getenv("XDG_CACHE_HOME")
    home = pathlib.Path(base) if base else pathlib.Path.home() / ".cache"
    return home / "tinyasr"


def model_file(ui_code: str) -> str:
    return LANGUAGES[ui_code]["file"]


def download_file(cache: pathlib.Path, name: str) -> pathlib.Path:
    target = cache / name
    if target.exists():
        return target
    entry = FILES[name]
    endpoint = (os.getenv("HF_ENDPOINT") or "https://huggingface.co").rstrip("/")
    url = f"{endpoint}/{MANIFEST['repository']}/resolve/{MANIFEST['revision']}/models/{name}.gz"
    cache.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(dir=cache, prefix=f".{name}.")
    digest = hashlib.sha256()
    received = 0
    decompressor = zlib.decompressobj(zlib.MAX_WBITS | 16)
    try:
        with os.fdopen(descriptor, 'wb') as output, urllib.request.urlopen(
            urllib.request.Request(url, headers={"User-Agent": "dsh-tinyasr-voice"}), timeout=60
        ) as response:
            while chunk := response.read(1 << 20):
                received += len(chunk)
                digest.update(chunk)
                output.write(decompressor.decompress(chunk))
            output.write(decompressor.flush())
        if received != entry["size"]:
            raise OSError(f"size mismatch for {name}")
        if digest.hexdigest() != entry["sha256"]:
            raise OSError(f"sha256 mismatch for {name}")
        if not decompressor.eof:
            raise OSError(f"truncated gzip for {name}")
        os.chmod(temporary, 0o644)
        os.replace(temporary, target)
        return target
    finally:
        try:
            os.unlink(temporary)
        except FileNotFoundError:
            pass


def status(model_dir: pathlib.Path, cache: pathlib.Path):
    ready_support = all((cache / name).exists() for name in SUPPORT_FILES)
    languages = []
    for ui_code in UI_LANGUAGES:
        info = LANGUAGES.get(ui_code)
        if info is not None and ready_support and (cache / info["file"]).exists():
            languages.append(ui_code)
    dll = ROOT / "native" / "win32-x64" / "tinyasr.dll"
    vad = cache / SUPPORT["vad"]
    language_id = cache / SUPPORT["languageId"]
    paragraph = cache / SUPPORT["paragraph"]
    models = {}
    for ui_code in languages:
        info = LANGUAGES[ui_code]
        models[ui_code] = {"language": info["language"], "model": str(cache / info["file"])}
    native = {
        "dll": str(dll) if dll.is_file() else None,
        "vad": str(vad) if vad.is_file() else None,
        "languageId": str(language_id) if language_id.is_file() else None,
        "paragraph": str(paragraph) if paragraph.is_file() else None,
        "models": models,
    }
    return {"languages": languages, "support": ready_support, "modelDir": str(model_dir), "native": native}


def main() -> int:
    model_dir = pathlib.Path(os.environ.get("TINYASR_MODEL_DIR") or default_model_dir())
    cache = model_dir / MANIFEST["cacheDirectory"]
    mode = sys.argv[1] if len(sys.argv) > 1 else "status"
    if mode == "status":
        print(json.dumps(status(model_dir, cache), ensure_ascii=False))
        return 0
    if mode == "download":
        if len(sys.argv) < 3:
            print("usage: models_worker.py download <language>", file=sys.stderr)
            return 2
        ui_code = sys.argv[2].strip()
        if ui_code not in UI_LANGUAGES or ui_code not in LANGUAGES:
            print(f"unsupported language: {ui_code}", file=sys.stderr)
            return 2
        for name in [*SUPPORT_FILES, model_file(ui_code)]:
            download_file(cache, name)
        print(json.dumps(status(model_dir, cache), ensure_ascii=False))
        return 0
    if mode == "remove":
        if len(sys.argv) < 3:
            print("usage: models_worker.py remove <language>", file=sys.stderr)
            return 2
        ui_code = sys.argv[2].strip()
        if ui_code not in UI_LANGUAGES or ui_code not in LANGUAGES:
            print(f"unsupported language: {ui_code}", file=sys.stderr)
            return 2
        target = cache / model_file(ui_code)
        try:
            target.unlink()
        except FileNotFoundError:
            pass
        print(json.dumps(status(model_dir, cache), ensure_ascii=False))
        return 0
    print(f"unknown mode: {mode}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print(f"{type(exc).__name__}: {exc}", file=sys.stderr)
        sys.exit(1)
