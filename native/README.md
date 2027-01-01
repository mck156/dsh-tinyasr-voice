# Native fixed-language worker

`win32-x64/tinyasr-worker.exe` is compiled from `NativeWorker.c` and used by `../index.js` on Windows x64 for an explicit language. Auto detection, other platforms, and the runtime fallback still use `../stt_worker.py`.

- Reads a 16 kHz mono PCM16 WAV from stdin, calls the `tinyasr.dll` C API (version 10), and prints the same JSON shape as the Python worker.
- `tinyasr.dll`, VAD, paragraph model, and speech models are **not bundled here**. The Host gets their resolved paths from `models_worker.py status` (the DLL comes from the user's installed `tinyasr-kit`) and passes them to the worker.
- Paths are read from the wide Windows command line and converted to UTF-8 for the TinyASR C API; `TINYASR_DLL` is read with `GetEnvironmentVariableW`. Paths containing Chinese characters or spaces work.
- The worker does not use Python, NumPy, or PyAV.

Usage:

```text
tinyasr-worker.exe <language> <model.tzf> <silero_vad.onnx> [paragraph.tpar|-] [threads]
```

`TINYASR_DLL` may point at `tinyasr.dll`; otherwise Windows searches for the DLL name. Exit code 0 means stdout contains one JSON line; errors go to stderr with a non-zero exit code.

## Rebuild

The committed x64 binary was built with Tiny C Compiler 0.9.27 for Windows x64 and the full WinAPI headers from the official TCC `winapi-full-for-0.9.27.zip` package. From the repository root:

```text
build.cmd C:\path\to\tcc
```

The directory passed to `build.cmd` must contain `tcc.exe`, `lib/`, and `include/` as laid out by the TCC Windows package. Only the compiler is needed to rebuild; it is not shipped with the plugin. TCC's runtime library has an unlimited permission to link compiled code into other programs, so the compiled worker can be distributed under this repository's MIT license. See the TCC license at https://github.com/TinyCC/tinycc/blob/mob/lib/libtcc1.c.

Measured peak working set (same audio and sampling method as the prototype): Chinese 5.55 s about **90.9 MB**, English 2.23 s about **72.9 MB**, versus about 131.9 MB and 114.6 MB for the Python worker. See the top-level README for details.
