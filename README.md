# Solfa Studio

A local brass-practice app. Open a photo or PDF of a brass part, transcribe it with Homr or import MusicXML, review and correct the proposal, learn note names and movable solfa, then practice with adjustable-tempo synthesized playback.

## Start

Requires Node.js 22 or later. Local score transcription uses Homr after its one-time setup.

```powershell
cd 'path\to\Solfa Studio'
npm.cmd start
```

Open http://localhost:3100. Alternatively, run `start-local.ps1` from this folder. Stop with Ctrl+C. The server binds only to this computer. The Qoder deployment has been deleted; keep development local until the app is ready to host again.

The local development server permits framing by VS Code webviews and localhost previews, so the Mobile Preview extension can display the responsive interface. Production mode keeps framing disabled.

Run `npm.cmd run setup:homr` once to create an ignored `.venv-homr` environment and download Homr model files. Transcription runs on this device with no cloud fallback. Do not publish `.env` or expose this prototype publicly.

## Preview on a phone over Wi-Fi

Connect the phone and computer to the same private Wi-Fi network. In PowerShell, find the computer's Wi-Fi IPv4 address with `ipconfig`, then start the dev server on that private address:

```powershell
$env:HOST = '172.20.10.6' # Replace with the Wi-Fi IPv4 address shown by ipconfig
$env:PORT = '3101'
npm.cmd run dev
```

Open `http://172.20.10.6:3101` on the phone, replacing the address if it differs. This binds only to the specified private LAN address; the default server mode remains local to the computer. Stop the dev server with Ctrl+C when you finish.

## Windows app

`npm.cmd run build:desktop` builds `dist-desktop\Solfa-Studio-Setup-<version>.exe`, a per-user installer for 64-bit Windows that needs nothing else installed. It wraps the same server and `public/` files in an Electron window (`desktop/main.mjs`) and bundles homr, its models and a private copy of Python. Run `npm.cmd run setup:homr` first. Like the Android app, it must be rebuilt to pick up changes. The installer is unsigned, so Windows SmartScreen warns on first run. Work files go to `.desktop-build/`; both folders are ignored by Git. Third-party licenses are listed in `desktop/LICENSES.txt`.

## Android APK

The Capacitor APK includes Andromr's Python OMR pipeline, Chaquopy, LiteRT, and ONNX Runtime. Android builds require Android SDK, JDK 21, and CPython 3.10. On Windows, install Python 3.10 for the Python launcher (`py install 3.10`), then build from the project root:

```powershell
.\android\gradlew.bat -p android :app:assembleDebug
```

If Python 3.10 is installed outside the launcher, set `SOLFA_PYTHON_310` to its `python.exe` path before building. Every Android build first mirrors `public/` into the APK (`syncWebAssets` in `android/app/build.gradle`), so the APK runs exactly the same web app as the desktop server. Android builds need JDK 21: if the default `java` is newer, set `JAVA_HOME` to a JDK 21 before building. The APK requests microphone access the first time the Tuner starts listening.

The debug APK is written to `android\app\build\outputs\apk\debug\app-debug.apk`. It supports Android API 24+ on ARMv7, ARM64 and x86_64 devices using 4 KB memory pages. Devices using 16 KB pages are detected and told that transcription is unavailable: the current OpenCV Android wheel includes native libraries which are not 16 KB aligned. Do not treat this build as ready for those devices or Play distribution.

On first use, tap **Download** on the **Get the score reader** card at the top to fetch the three required model archives (about 61 MB total); the app shows byte-based progress and SHA-256 checks each archive before extraction. Model files are stored in the app's private data directory. After that one-time download, photo and PDF transcription runs fully on-device without a server or cloud fallback. PDF pages are rendered locally, analyzed one at a time, and joined into a MusicXML proposal. Review and correct every proposal before playback.

The Android launcher uses the Solfa Studio icon. Source or UI changes are not pushed to an installed APK: rebuild and install a new APK to apply them. Updating over the existing app with the same signing key preserves downloaded models; uninstalling the app removes them.

The embedded Andromr v1.0 source (upstream revision `d8005852211026c5a67f6fededb6d4cede6680d5`) is AGPL-3.0 licensed; its license is retained in `vendor\andromr\LICENSE` and included in the APK at `assets\licenses\ANDROMR-AGPL-3.0.txt`. The model weights are downloaded from the upstream Andromr release and are not bundled in the APK. Review upstream source, model, and training-data terms before redistributing this build. The separate desktop Homr setup and its model files remain local as described below.

## What works

- Start with an empty workspace and open your own brass part
- Editable scientific pitch notation and quarter-note durations
- Fixed-do and movable-do solfa; minor uses do-based minor
- Chromatic syllables that distinguish sharp and flat spellings
- Hand-rolled staff engraving with key and time signatures, a switchable treble/bass/alto clef, beat-grouped beams, stem direction by pitch, ledger lines, rest glyphs, barlines, measure numbers, explicit accidentals and note selection
- Bar numbers follow the source score: each imported note keeps the bar it was written in, so a misread rhythm leaves that one bar too long or short (and flagged) instead of shifting every later bar. Repeats, dynamics and playback use the same numbers. In the note editor, `|` marks a barline
- MusicXML import with automatic instrument-part selection, repeat and ending detection, dynamic-marking import, and key/clef/meter change warnings
- Dynamic markings such as `p`, `mp`, `mf`, and `f` shown on the staff, editable in the Dynamic markings panel, and used as approximate playback levels
- Local Homr transcription from prepared photo/PDF pages on desktop or Android, with a complete MusicXML download and a review gate; no cloud fallback
- Score titles: on desktop the text above the first staff is read and the largest lettering that is not an instrument name, credit or tempo mark is used (`lib/homr_runner.py` and `pickTitle` in `public/music.js`). PDFs with real text use that text on desktop and Android. The Android reader has no text recognition, so photos there fall back to a meaningful file name or a generic title. The title can always be changed under Score settings
- A single-voice practice preview; multi-voice or otherwise unsupported MusicXML remains downloadable in full instead of being silently discarded, and multiple-measure rests are expanded in the preview
- MusicXML export and a CSV practice sheet with solfa, measure/beat, concert pitch and instrument-specific valve or slide references; note auditions work before review, while full-melody playback still needs one fresh confirmation after checking the notes
- Brass fingering chart card: a three-valve display for trumpet, E♭ horn and horn parts, a seven-position slide bar for trombone and tuba, a partial badge, a one-click reference pitch, and the full harmonic series as tappable chips
- Fingering trainer (the **Fingering** tab): pick a brass instrument and a written key, choose major or natural minor over one or two octaves, and step through the scale with solfa, the staff, valve or slide positions, and synthesized reference tones. It shows standard harmonic-series fingerings only; alternate positions, triggers and 4th valves are not shown. Keys that need double accidentals or fall outside the instrument's practical range are disabled
- Tuner (the **Tuner** tab): listens through the microphone and shows the written note for the chosen instrument, its movable-do solfa in a chosen key, the concert pitch and frequency, how many cents sharp or flat it is, and the valve or slide fingering for brass. Held notes are listed under Recent notes. Detection runs on the device (YIN pitch detection) for one note at a time; nothing is recorded or sent. The microphone needs a secure page: it works at http://localhost and in the Android app, but not on Wi-Fi previews over plain http://
- Instruments: brass and woodwinds only. Euphonium, baritone, trombone and tubas come in treble-clef (brass band, transposing) and bass-clef (concert pitch) versions, so fingerings follow the clef the part is written in; a score's clef picks the version automatically. Fingering charts cover brass valves, trombone slide positions, saxophone keys (one written-pitch chart for soprano, alto, tenor and baritone), and flute/piccolo/alto flute and B♭/A/bass clarinet basic fingerings from the Woodwind Fingering Guide (wfg.woodwind.org). Oboe and bassoon show "fingering chart not added yet" rather than an invented fingering
- A splash animation (`public/splash.mp4`, a silent, cropped encode of the logo video) plays once per session (each cold start of the Android app) and fades into the app; tap to skip. It is skipped when the system asks for reduced motion
- Typography: Outfit for headings and display numbers, Inter for body text and controls; both are bundled in `public/fonts/` (SIL OFL 1.1) so the desktop, offline and Android versions look the same
- Synthesized brass-like reference playback, rests, stop, and tempo changes that retime playback live

The reference sound is synthesized and is not an acoustic brass sample or a fingering simulator. The instrument selector shows the selected written part pitch and its concert pitch; playback follows the written notes from the image. Staff display is a lightweight engraver, not a full notation engine. It engraves and plays ties (same pitch only), eighth/quarter/half-note triplets (typed as `C4:1/3`, ties as `~`), a pickup bar (needs bar numbers from the source), standard repeats with first/second endings, and one D.C./D.S. instruction (al Fine or al Coda, with segno, Fine, To Coda and Coda marks). After a D.C./D.S. jump, repeats play once with the second ending. Not supported: other tuplets (quintuplets, sextuplets, nested), grace notes, multiple voices, chord voicings, more than one jump per score, and source-image overlays. Key changes in the UI change solfa interpretation, not the pitches. Notes in the editor must contain all applicable accidentals explicitly.

## Local score transcription with homr

Run `npm.cmd run setup:homr` from the project folder once. The script creates `.venv-homr`, installs the pinned `homr==0.7.0` package, and downloads homr's model files (about 134 MB). It requires Python 3.12 and an internet connection for setup. The setup folder is ignored by Git. If homr is installed elsewhere, set its absolute executable path with `HOMR_COMMAND` in `.env`.

Restart Solfa Studio after setup. Choose a JPEG, PNG or PDF, then click **Transcribe locally with homr**. Photo enhancement and PDF page rendering happen in the browser; PDF pages are passed to homr one at a time, then their MusicXML measures are joined in order. The uploaded original stays unchanged. Transcription runs locally after the initial model download and does not fall back to a cloud provider. Each result is a proposal and still requires review before playback. **Download complete MusicXML** preserves the score reader's full MusicXML output, including chords and multiple voices, even when the practice preview cannot represent it. The practice preview supports one voice on one staff; multiple-measure rests are expanded into full-measure rests. homr can misread notes, rhythms, titles and repeat endings; check its output against the original. Repeat signs and first/second endings are imported automatically when the score reader emits standard MusicXML repeat markers. MusicXML dynamics are also imported and displayed when present, but neither the desktop homr nor Android Andromr image-transcription model currently recognizes dynamics. Playback loudness is approximate, not an instrument-specific performance model.

homr is run as a separate process and is licensed under AGPL-3.0. Its maintainers also document unresolved questions about some training-data rights. Review [the homr license FAQ](https://github.com/liebharc/homr/blob/main/LICENSE_FAQ.md) before distributing a build or offering it as a network service. This prototype is intended to run locally.

### Supported first slice

JPEG/PNG images and PDFs up to 5 MB. The image viewer checks 16 MP. The practice editor supports up to 128 notes/rests and meters 2/4, 3/4, 4/4 or 6/8. Homr can misread low-quality, handwritten or dense scores; every result remains a proposal. The staff view is a lightweight engraver and isn’t a full notation engine.

## Web version (iPhone)

`npm.cmd run build:web` writes the static site to `dist-web/`. It is the same `public/` folder, marked `data-host="web"`: its score reader runs in the browser (`public/webreader.js` downloads `omr-web/worker.js`, Pyodide, ONNX Runtime and the homr models from `reader/`, checks their hashes against `reader.json` and keeps them in the `solfa-reader` cache; scores never leave the phone). Run `npm.cmd run setup:omr-web` once before building. The service worker adds the isolation headers that let the reader use several processor cores. It is published as the `gh-pages` branch (if a push fails with HTTP 401, add `-c http.postBuffer=524288000`) of the public repository and served by GitHub Pages at https://jairusmartinnii.github.io/solfa-studio/. Only these static files are hosted; never host `server.mjs`. Addresses inside `public/` must stay relative, because the site lives under `/solfa-studio/`.

## Releasing an update

Both installed apps check the GitHub repository named in `public/updates.js` (`REPO`) when they start online. Nothing is downloaded until the user asks. Windows downloads and installs inside the app. Android downloads the APK inside Solfa Studio, then opens Android's installer for the user to approve. The first Android update may ask the user to allow installs from Solfa Studio in system settings; Android still requires confirmation for each update. The web version updates itself.

1. Once only: run `npm.cmd run setup:android-key` and back up the `.solfa-studio-signing` folder it creates in your user folder. Every Android update must be signed with this key. An app installed from a debug APK must be uninstalled once before a release APK will install.
2. Raise `version` in `package.json`, as three numbers such as `0.3.0`. Windows and Android both use it.
3. Set `JAVA_HOME` to JDK 21 and run `npm.cmd run release`. The four files appear in `dist-release\<version>\`.
4. Commit, then run `npm.cmd run public-copy`. It refreshes the clean copy in `..\solfa-studio-public`, without this project's history or the private files listed in the script. Push that folder to the public repository, never this one.
5. Create a GitHub release tagged `v<version>` with all four files attached. Do not rename them. Mark it as the latest release, not a pre-release.

## Licence

Copyright (C) 2026 Okantey Martin Jairus. Solfa Studio's own code is licensed under the GNU Affero General Public License, version 3 only (`LICENSE`). The Solfa Studio name, logo, app icon and opening animation are not covered by that licence; any rights held in them are reserved. The logo and opening animation were made with AI tools. Third-party software keeps its own licence (`THIRD-PARTY-NOTICES.md`).

The user-facing terms are the **Terms & licences** dialog in `public/index.html`, opened from the open screen and from Help. Update its date whenever the wording changes.

## UCENTH source

The supplied UCENTH source and license remain preserved under `vendor/ucenth/` as required by the project instructions. The app does not load, install, serve, or depend on UCENTH.

## Architecture

- `server.mjs`: local HTTP server, static allowlist, host/origin checks, local Homr subprocess.
- `public/music.js`: pitch, solfa, melody validation and rhythm helpers.
- `public/engraving.js`: SVG staff engraving (key/time signatures, beams, ledger lines, barlines).
- `public/app.js`: image review, local PDF page preparation, editor, practice display and Web Audio playback. Detects whether local Homr is configured, and registers the service worker.
- `android/app/src/main/python/`: Android Chaquopy entry point and Andromr OMR pipeline; `android/app/src/main/java/com/solfa/studio/`: Capacitor bridge and LiteRT/ONNX inference.
- `public/index.html`, `public/style.css`: responsive workspace.
- `web/get/`: the download page at `/get/` on the hosted site. `npm.cmd run build:web` fills in the version from `package.json`.
- `public/manifest.webmanifest`, `public/sw.js`, `public/icon-1024.png`: PWA install metadata, offline shell cache and app icon.
- Optional read-only WebMCP tool: `read_current_melody`.

Uploads and scores live only in memory; refreshing keeps edits via local session restore but loses images. No database, account system, persistent projects, source-note bounding boxes or conversational tutor yet. Nothing here is safe to expose publicly as a production multi-user service without additional work.

## Checks

```powershell
npm.cmd test
npm.cmd run check
```

Checks cover the local server boundary, pitch and solfa behavior, and engraving. They are engineering checks, not music-reading accuracy benchmarks.

## Next milestones

1. Validate Homr output against manually checked brass parts across clefs and transpositions.
2. Add source-note bounding boxes and measure-based tutoring.
