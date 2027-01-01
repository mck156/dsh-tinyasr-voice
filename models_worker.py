#!/usr/bin/env python3
"""TinyASR model inventory and selective download helper for the DSH plugin.

Modes:
  status                 -> {"languages": [...], "support": bool, "modelDir": str}
  download <ui-code>     -> download that language's model + shared support files, then status
  remove <ui-code>       -> delete that language's model file (shared files affect every language using them), then status
Downloads only happen in download mode (triggered explicitly by the plugin page).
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

UI_LANGUAGES = ["zh", "en", "yue", "ja", "ko", "es", "fr", "de", "ru", "pt"]


def main() -> int:
    import tinyasr_kit
    from tinyasr_kit.downloads import default_model_dir
    from tinyasr_kit.languages import find_language
    from tinyasr_kit.models import (
        LANGUAGE_ID_FILE,
        MODEL_FILES,
        PARAGRAPH_FILE,
        VAD_FILE,
        _MANIFEST,
        fetch_model,
    )

    model_dir = pathlib.Path(os.environ.get("TINYASR_MODEL_DIR") or default_model_dir())
    revision = _MANIFEST["revision"][:12]
    cache_dir = model_dir / revision
    support_names = [VAD_FILE, LANGUAGE_ID_FILE, PARAGRAPH_FILE]

    def kit_code(ui_code):
        return find_language(ui_code, MODEL_FILES)

    def support_ok() -> bool:
        return all((cache_dir / name).exists() for name in support_names)

    def status():
        ready_support = support_ok()
        languages = []
        for ui_code in UI_LANGUAGES:
            code = kit_code(ui_code)
            if code is None:
                continue
            model_file = MODEL_FILES[code]
            if (cache_dir / model_file).exists() and ready_support:
                languages.append(ui_code)
        # The optional native worker needs the resolved language code (zh -> zh-Hans) and the
        # actual files. Return them here so the Host does not duplicate tinyasr-kit's model
        # manifest. The DLL stays in tinyasr-kit so both workers use the same version.
        dll = pathlib.Path(tinyasr_kit.__file__).resolve().parent / "tinyasr.dll"
        vad_path = cache_dir / VAD_FILE
        language_id_path = cache_dir / LANGUAGE_ID_FILE
        paragraph_path = cache_dir / PARAGRAPH_FILE
        models = {}
        for ui_code in languages:
            code = kit_code(ui_code)
            if code is not None:
                models[ui_code] = {"language": code, "model": str(cache_dir / MODEL_FILES[code])}
        native = {
            "dll": str(dll) if dll.is_file() else None,
            "vad": str(vad_path) if vad_path.is_file() else None,
            "languageId": str(language_id_path) if language_id_path.is_file() else None,
            "paragraph": str(paragraph_path) if paragraph_path.is_file() else None,
            "models": models,
        }
        return {"languages": languages, "support": ready_support, "modelDir": str(model_dir), "native": native}

    mode = sys.argv[1] if len(sys.argv) > 1 else "status"
    if mode == "status":
        print(json.dumps(status(), ensure_ascii=False))
        return 0
    if mode == "download":
        if len(sys.argv) < 3:
            print("usage: models_worker.py download <language>", file=sys.stderr)
            return 2
        ui_code = sys.argv[2].strip()
        code = kit_code(ui_code)
        if ui_code not in UI_LANGUAGES or code is None:
            print(f"unsupported language: {ui_code}", file=sys.stderr)
            return 2
        model_file = MODEL_FILES[code]
        # Shared support files are required by every transcription; fetch them together with the first model.
        for name in [*support_names, model_file]:
            fetch_model(name, model_dir)
        print(json.dumps(status(), ensure_ascii=False))
        return 0
    if mode == "remove":
        if len(sys.argv) < 3:
            print("usage: models_worker.py remove <language>", file=sys.stderr)
            return 2
        ui_code = sys.argv[2].strip()
        code = kit_code(ui_code)
        if ui_code not in UI_LANGUAGES or code is None:
            print(f"unsupported language: {ui_code}", file=sys.stderr)
            return 2
        model_file = MODEL_FILES[code]
        target = cache_dir / model_file
        try:
            target.unlink()
        except FileNotFoundError:
            pass
        print(json.dumps(status(), ensure_ascii=False))
        return 0
    print(f"unknown mode: {mode}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print(f"{type(exc).__name__}: {exc}", file=sys.stderr)
        sys.exit(1)
