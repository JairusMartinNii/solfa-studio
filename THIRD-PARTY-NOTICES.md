# Third-party attribution

The original UCENTH Vision Intelligence source, license, and notices are preserved under `vendor/ucenth/` as required. The Solfa Studio application does not load or depend on that source. There is no UCENTH integration or endorsement.

The main Solfa Studio runtime uses Node.js built-ins and browser APIs; it does not install the vendored project's dependencies. If the vendor application is installed separately, its dependency licenses and cloud service requirements apply.

Desktop/local-server score recognition runs `homr` as a separate process, installed into the ignored `.venv-homr/` directory by `setup-homr.ps1`. Android embeds the Andromr v1.0 Python OMR pipeline (upstream revision `d8005852211026c5a67f6fededb6d4cede6680d5`), adapted to the Solfa UI and Chaquopy Java interop, with LiteRT and ONNX Runtime inference. The embedded source's AGPL-3.0 license is retained at `vendor/andromr/LICENSE` and included in the APK with Andromr's dependency notices under `assets/licenses/`. The source and dependency attributions are listed in `vendor/andromr/oss_licenses.txt`.

Android model archives are fetched from the upstream Andromr v1.0 release only after the user requests the download; they are SHA-256 verified and are not bundled in the APK. Confirm upstream model and training-data terms before redistributing model files or this build. Review the [homr license FAQ](https://github.com/liebharc/homr/blob/main/LICENSE_FAQ.md). Android builds also use Chaquopy, NumPy, OpenCV, Requests, MusicXML, LiteRT, and ONNX Runtime; consult each project's current license and Chaquopy's distribution terms for the intended use.

homr model weights by the homr contributors, https://github.com/liebharc/homr, licensed under CC BY-SA 4.0. They are bundled in the Windows installer and, unmodified, hosted with the web version, which downloads them when the user asks for the score reader.

The web version's score reader runs the Andromr/homr Python code (AGPL-3.0) in the browser with Pyodide (MPL-2.0, source at https://github.com/pyodide/pyodide), Python (PSF License), NumPy (BSD-3-Clause), OpenCV (Apache-2.0), musicxml (MIT), typing_extensions (PSF License) and ONNX Runtime Web (MIT).

PDF.js is licensed under the Apache License 2.0; the text is in `public/licenses/Apache-2.0.txt`.

Fonts: the app bundles the Latin subsets of **Outfit** (Copyright 2021 The Outfit Project Authors) and **Inter** (Copyright 2016 The Inter Project Authors) as variable WOFF2 files in `public/fonts/`, taken from the Fontsource 5.3.1 packages. Both are licensed under the SIL Open Font License 1.1; the license texts are kept beside the fonts as `public/fonts/OFL-Outfit.txt` and `public/fonts/OFL-Inter.txt`.
