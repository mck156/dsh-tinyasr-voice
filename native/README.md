# Native workers

This directory contains two Windows x64 workers compiled from C. The Host uses them for all recognition. Python is no longer a recognition fallback; it only handles model inventory, downloads, removals, and locating tinyasr.dll.

- `win32-x64/tinyasr-worker.exe` — from `NativeWorker.c`; an explicit/fixed language only. It loads that one model and does not use `tinylid`.
- `win32-x64/tinyasr-worker-auto.exe` — from `NativeAutoWorker.c`; automatic recognition. It ports the legacy Python worker's energy VAD, language windows, `tinylid_detect` calls, per-language model loading, and segmented text joining to C.

Both workers read a 16 kHz mono PCM16 WAV from stdin, use the `tinyasr.dll` C API (version 10), and print the same JSON shape as the legacy Python worker. They do not use Python, NumPy, or PyAV.

`tinyasr.dll`, VAD, `tinylid.bin`, the paragraph model, and speech models are **not bundled here**. The Host gets their resolved paths from `models_worker.py status` (the DLL comes from the user's installed `tinyasr-kit`) and passes them to the worker. Paths are read from `wmain` on the wide Windows command line and converted to UTF-8 for the C API; `TINYASR_DLL` is read with `GetEnvironmentVariableW`. Chinese and other Unicode paths work.

## Usage

Fixed language:

```text
tinyasr-worker.exe <language> <model.tzf> <silero_vad.onnx> [paragraph.tpar|-] [threads]
```

Automatic recognition:

```text
tinyasr-worker-auto.exe <vad.onnx> <tinylid.bin> <paragraph.tpar|-> <threads> <language> <model.tzf> [<language> <model.tzf> ...]
```

`TINYASR_DLL` may point at `tinyasr.dll`; otherwise Windows searches for the DLL name. In auto mode, `TINYASR_PAD_S`, `TINYASR_LANG_GAP_S`, and `TINYASR_MIN_WINDOW_S` adjust segmentation exactly like the legacy Python worker, and `TINYASR_MAX_MODELS` limits the number of cached language models (the worker's own default is 4). The plugin Host passes `TINYASR_MAX_MODELS=1` by default for lowest memory; setting `nativeAutoModels` to 2–4 keeps more models loaded to reduce reloading during frequent switches.

## Rebuild

The committed x64 binaries were built with Tiny C Compiler 0.9.27 for Windows x64 and the full WinAPI headers from the official TCC `winapi-full-for-0.9.27.zip` package. From the repository root:

```text
build.cmd C:\path\to\tcc
build-auto.cmd C:\path\to\tcc
```

The directory passed to the build scripts must contain `tcc.exe`, `lib/`, and `include/` as laid out by the TCC Windows package. Only the compiler is needed to rebuild; it is not shipped with the plugin. TCC's runtime library has unlimited permission to link compiled code into other programs, so the compiled workers can be distributed under this repository's MIT license. See the TCC license at https://github.com/TinyCC/tinycc/blob/mob/lib/libtcc1.c.

## Measurements

Same audio and sampling method as the prototype, working set peaks in MB, three runs (median):

- Fixed Chinese (5.55 s): about **91.0 MB**, versus about 131.8 MB for the Python worker.
- Auto, Chinese with four downloaded candidates: about **99.3 MB** (cache 4), versus 144.3 MB for Python.
- Auto, `zh+en+yue+ru` (21.8 s): about **100.6 MB** with cache 1 (Python 254.3 MB), **209.1 MB** with cache 4 (Python 254.3 MB).
- Auto, 57.6 s alternating zh/en (12 segments): cache 1 3190 ms, cache 4 1517 ms, Python 1820 ms; text, language sequence, and duration were identical in all cases.
- Auto, single downloaded language: about 91.4 MB, versus 135.3 MB for Python.

See the top-level README for the user-facing behavior and the full cache tradeoff.
