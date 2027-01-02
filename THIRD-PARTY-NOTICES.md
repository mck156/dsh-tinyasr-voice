# Third-party notices

This plugin's own code is licensed under the MIT License (see LICENSE). This includes the bundled native worker sources (`native/NativeWorker.c`, `native/NativeAutoWorker.c`), their prebuilt Windows x64 executables, and the model-management helper (`models_worker.py`).

## Bundled in this repository

- **TinyASR 0.2.0** (Rust/C library, https://github.com/dkaraush/tinyasr) — Apache License 2.0. The bundled `native/win32-x64/tinyasr.dll` implements C API version 11 and was built from upstream commit `1aeee83863b9fd795a8b994965d379735dfdab67` for 0.8.0 with Rust 1.101.0 MSVC and static CRT (`-C target-feature=+crt-static`); build provenance is recorded in `native/tinyasr-build.json`. A copy of the upstream license is at [native/LICENSE-tinyasr.txt](native/LICENSE-tinyasr.txt). The DLL contains portions of the Rust standard library; consult the Rust toolchain and TinyASR distributions for their notices.
- **Tiny C Compiler (TCC) 0.9.27** (https://bellard.org/tcc/, LGPL-2.1) — used only at build time to compile the bundled workers; the compiler itself is not included. The compiled workers may link TCC's runtime library, whose license gives unlimited permission to link the compiled code into other programs and distribute the combination without restriction from that file (https://github.com/TinyCC/tinycc/blob/mob/lib/libtcc1.c).

## Downloaded at runtime (not bundled)

- **TinyASR models** — Apache License 2.0 (same upstream project). Downloaded only from this plugin's explicit model download button, from Hugging Face `TelegramMessenger/TinyASR` at the revision pinned in `models_manifest.json`, with size and SHA-256 verification. Models are stored in the user's model cache (by default `%USERPROFILE%\.cache\tinyasr`).

You should also read the upstream licenses for details; they take precedence for their respective files and models.
