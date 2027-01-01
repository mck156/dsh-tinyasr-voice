# Third-party notices

This plugin's own code is licensed under the MIT License (see LICENSE). This includes the bundled native worker sources (`native/NativeWorker.c`, `native/NativeAutoWorker.c`) and their prebuilt Windows x64 executables (`native/win32-x64/tinyasr-worker.exe`, `native/win32-x64/tinyasr-worker-auto.exe`).

The plugin depends on or downloads the following third-party software. None of it is bundled in this repository; it is installed separately by pip or downloaded at runtime:

- **tinyasr-kit** (Python package, https://github.com/ahmetoner/tinyasr-kit) — MIT License. Installed by the user with `pip install tinyasr-kit`; provides the Python API, prebuilt `tinyasr.dll` for Windows, and model download helper. Both native workers load that same installed `tinyasr.dll`.
- **tinyasr** (Rust/C library and models, https://github.com/dkaraush/tinyasr) — Apache License 2.0. The models are downloaded at runtime from Hugging Face (TelegramMessenger/TinyASR) by tinyasr-kit; this repository does not redistribute them.
- **tinyasr models** — Apache License 2.0 (same upstream repository). Downloaded on first use per language, stored in tinyasr-kit's cache (by default `%USERPROFILE%\.cache\tinyasr`).
- **NumPy** (BSD-3-Clause) and **PyAV** (BSD-3-Clause) — pulled in by `pip install tinyasr-kit`.
- **Tiny C Compiler (TCC) 0.9.27** (https://bellard.org/tcc/, LGPL-2.1) — used only at build time to compile the bundled worker; the compiler itself is not included. The compiled worker may link TCC's runtime library, whose license gives unlimited permission to link the compiled code into other programs and distribute the combination without restriction from that file (https://github.com/TinyCC/tinycc/blob/mob/lib/libtcc1.c).

You should also read the upstream licenses for details; they take precedence for their respective files and models.
