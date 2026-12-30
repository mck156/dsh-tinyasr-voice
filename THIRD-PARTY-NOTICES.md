# Third-party notices

This plugin's own code is licensed under the MIT License (see LICENSE). It depends on or downloads the following third-party software; none of it is bundled in this repository except as installed separately by pip / downloaded at runtime:

- **tinyasr-kit** (Python package, https://github.com/ahmetoner/tinyasr-kit) — MIT License. Installed by the user with `pip install tinyasr-kit`; provides the Python API, prebuilt `tinyasr.dll` for Windows, and model download helper.
- **tinyasr** (Rust/C library and models, https://github.com/dkaraush/tinyasr) — Apache License 2.0. The models are downloaded at runtime from Hugging Face (TelegramMessenger/TinyASR) by tinyasr-kit; this repository does not redistribute them.
- **tinyasr models** — Apache License 2.0 (same upstream repository). Downloaded on first use per language, stored in tinyasr-kit's cache (by default `%USERPROFILE%\.cache\tinyasr`).
- **NumPy** (BSD-3-Clause) and **PyAV** (BSD-3-Clause) — pulled in by `pip install tinyasr-kit`.

You should also read the upstream licenses for details; they take precedence for their respective files and models.
