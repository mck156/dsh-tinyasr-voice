# Native workers

This directory contains two Windows x64 workers compiled from C and the bundled TinyASR runtime DLL. The Host uses the workers for all recognition. Python is no longer a recognition fallback; it only runs the model-management helper for inventory, downloads, and removals.

- `win32-x64/tinyasr-worker.exe` — from `NativeWorker.c`; an explicit/fixed language only. It loads that one model and does not use `tinylid`.
- `win32-x64/tinyasr-worker-auto.exe` — from `NativeAutoWorker.c`; automatic recognition. It ports the legacy Python worker's energy VAD, language windows, `tinylid_detect` calls, per-language model loading, and segmented text joining to C.
- `win32-x64/tinyasr.dll` — TinyASR 0.2.0 with C API version 11, built from official upstream commit `1aeee83863b9fd795a8b994965d379735dfdab67` for 0.8.0 and used unchanged in 0.9.0.
- `LICENSE-tinyasr.txt` — the upstream Apache License 2.0 text for the bundled DLL and models.

Both workers read a 16 kHz mono PCM16 WAV from stdin, use the `tinyasr.dll` C API (version 11), and print the same JSON shape as the legacy Python worker. They do not use Python, NumPy, or PyAV.

`tinyasr.dll` is now bundled here. VAD, `tinylid.bin`, the paragraph model, and the speech models are **not bundled**; the Host gets their resolved paths from `models_worker.py status` and the speech models are downloaded from the pinned manifest when the user asks. Paths are read from `wmain` on the wide Windows command line and converted to UTF-8 for the C API; `TINYASR_DLL` is read with `GetEnvironmentVariableW`. Chinese and other Unicode paths work.

## Personal vocabulary context

The Host can pass the user's local personal vocabulary as UTF-8 environment text:

- `TINYASR_CONTEXT_TITLE`
- `TINYASR_CONTEXT_DESCRIPTION`

Each worker reads both after loading the DLL. If either is nonempty, it calls `tinyasr_file_set_context(file, title_or_null, description_or_null, NULL, 0.0f)` after `tinyasr_file_new` and before pushing audio, and creates the file with beam 4 instead of beam 1. The fixed worker does this once; the auto worker stores the values and applies them to every per-language `transcribe_span`. With no context (both variables unset or empty), both workers keep the previous greedy/beam 1 behavior. `TINYASR_DEBUG=1` prints a `context=on|off beam=...` line for both workers.
## Usage

Fixed language:

```text
tinyasr-worker.exe <language> <model.tzf> <silero_vad.onnx> [paragraph.tpar|-] [threads]
```

Automatic recognition:

```text
tinyasr-worker-auto.exe <vad.onnx> <tinylid.bin> <paragraph.tpar|-> <threads> <language> <model.tzf> [<language> <model.tzf> ...]
```

`TINYASR_DLL` can point at `tinyasr.dll`; the Host sets it to the bundled file. In auto mode, `TINYASR_PAD_S`, `TINYASR_LANG_GAP_S`, and `TINYASR_MIN_WINDOW_S` adjust segmentation exactly like the legacy Python worker, and `TINYASR_MAX_MODELS` limits the number of cached language models (the worker's own default is 4). The plugin Host passes `TINYASR_MAX_MODELS=1` by default for lowest memory; setting `nativeAutoModels` to 2–4 keeps more models loaded to reduce reloading during frequent switches. The personal-vocabulary context variables above are optional and read as UTF-8; the Host sets them, but manual use is also supported. `TINYASR_DEBUG=1` writes the context/beam line plus per-window language-identification diagnostics (auto worker) to stderr.

## Bundled TinyASR DLL

The bundled DLL was built from https://github.com/dkaraush/tinyasr at commit `1aeee83863b9fd795a8b994965d379735dfdab67` using Rust 1.101.0 `x86_64-pc-windows-msvc` with `RUSTFLAGS=-C target-feature=+crt-static`:

```text
cargo rustc --release --lib --features c-api --crate-type cdylib
```

The upstream crate has no third-party Rust dependencies. The DLL (built for 0.8.0 and used unchanged in 0.9.0) is 1,565,184 bytes (SHA-256 `bfb6377e7ed5861d73b8eae1d6693c5aa4a99084ed17d8197ea6674a2df65e4a`), imports only Windows system DLLs (KERNEL32, ntdll, api-ms-win-core-synch-l1-2-0), and reports API version 11. Build provenance is recorded in `tinyasr-build.json`; the workflow run is https://github.com/mck156/dsh-tinyasr-voice/actions/runs/53321984436. For future versions, rebuild with MSVC, verify `tinyasr_version()`, and update the hash and provenance.

## Rebuild workers

The committed x64 worker binaries were built with Tiny C Compiler 0.9.27 for Windows x64 and the full WinAPI headers from the official TCC `winapi-full-for-0.9.27.zip` package. From the repository root:

```text
build.cmd C:\path\to\tcc
build-auto.cmd C:\path\to\tcc
```

The directory passed to the build scripts must contain `tcc.exe`, `lib/`, and `include/` as laid out by the TCC Windows package. Only the compiler is needed to rebuild the workers; it is not shipped with the plugin. TCC's runtime library has unlimited permission to link compiled code into other programs, so the compiled workers can be distributed under this repository's MIT license. See the TCC license at https://github.com/TinyCC/tinycc/blob/mob/lib/libtcc1.c.

## Measurements

The following numbers are from the 0.1.0 / API 10 period and compare the C workers with the legacy Python worker. They have not been re-measured with the TinyASR 0.2.0 API 11 DLL.

- Fixed Chinese (5.55 s): about **91.0 MB**, versus about 131.8 MB for the Python worker.
- Auto, Chinese with four downloaded candidates: about **99.3 MB** (cache 4), versus 144.3 MB for Python.
- Auto, `zh+en+yue+ru` (21.8 s): about **100.6 MB** with cache 1 (Python 254.3 MB), **209.1 MB** with cache 4 (Python 254.3 MB).
- Auto, 57.6 s alternating zh/en (12 segments): cache 1 3190 ms, cache 4 1517 ms, Python 1820 ms; text, language sequence, and duration were identical in all cases.
- Auto, single downloaded language: about 91.4 MB, versus 135.3 MB for Python.

See the top-level README for the user-facing behavior and the full cache tradeoff.
