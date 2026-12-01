# Validation

## FluidSynth 0.5.0 integration, 2026-12-01

Base repository commit `e38c98638081a876e78994fbf1b72a7e13b8da2d`. Upstream FluidSynth 2.6.3 and GCEM 1.18.0 are pinned in `upstream.lock.json`. Emscripten 4.0.10 produced `fluidsynth.wasm` (285,344 bytes, SHA-256 `81fe0a17c1afae289ef89709e131b263a2699ced56e7fc2d5b54b4dfddddec36`). Independent builds from the checkout and from the bundled source archives produced identical binaries.

| Check | Observed result |
| --- | --- |
| Native vs. WASM | `bash scripts/build-fluidsynth.sh --parity` rendered 54,079 stereo frames at 48 kHz from TimGM6mb, including pitch bend, channel-10 percussion and release. Maximum absolute sample error 7.45 × 10⁻⁹, RMS error 5.32 × 10⁻¹⁰, reference peak 0.07166. |
| Chromium worklet vs. Node offline | A synthetic SF2, a note starting at frame 13, pitch bend and note-off produced identical left and right Float32 arrays across 8,192 stereo frames at 48 kHz. |
| SF2 lifecycle | 136 TimGM6mb presets and three synthetic presets. Changing only sample PCM at the same offsets changed pitch in the target instance. An independent instance retained its original pitch. Repeating successful and failed loads did not grow linear memory beyond the measured warm size. |
| Timing and MIDI | A frame-13 note took effect on the next 64-frame synthesis boundary. Irregular caller partitions produced identical PCM. Sustain, RPN pitch-bend range, GM master mute/unmute, GM/GM2/GS/XG reset and a kit on channel index 3 passed. In the synthetic bank a subsequent program change to 0 kept the kit on channel 3. CC0=0 followed by program 0 restored the melodic patch. |
| Effects and rates | CC120 left a measurable reverb tail with zero active voices. Transport panic silenced it. Endpoints of 8 and 96 kHz rendered audio. A request at 192 kHz was rejected. |
| Render throughput | Intel Xeon Platinum 8573C, Linux x64, Node 24.22.3. Five warmed runs of five seconds each, stereo 48 kHz and 128-frame calls, looped SF2 with reverb and chorus sends. Median speed was 25.6× real time at 32 sustained voices, 9.6× at 128 and 6.7× at 256. `node --experimental-transform-types scripts/bench-fluidsynth.mjs` repeats the measurement. These medians characterize offline throughput. |

The release checks used Node 24.22.1, Bun 1.4.3 and Chromium 141.0.7390.37. The TypeScript and lint checks passed. All 142 Node tests and all 19 Python unit tests passed. The linked AWE32/AWE64 modules came from this checkout's `docs/soundcards/` and were supplied at `profile-assets/local-builds/` to exercise the optional tests. Shared-source coverage was 98.39% of lines. Clean Node and Bun consumers imported the packed tarball and rendered PCM. The Chromium suite passed with an empty browser error list and measured RMS 0.02967 from the live FluidSynth AudioWorklet. The Linux runner had no ALSA sequencer, so the real Web MIDI permission check exercised the granted-but-unavailable device state. Physical MIDI hardware was outside this run.

## SF3, Emscripten 7.0.1, the output amp and the FX section, 2026-12-01

VERIFIED: on macOS arm64 with Node 24.22.1, Bun 1.4.3 and Playwright's Chromium.

| Check | Observed result |
| --- | --- |
| FluidSynth build | `scripts/build-fluidsynth.sh --parity` in `emscripten/emsdk:7.0.1` produced `fluidsynth.wasm` (320,383 bytes, SHA-256 `97267c3e878253f16acb11475aa226340a1b66882ebeb72d9680a7b087d49358`) with its import and export check passing. Against the native reference: 54,079 stereo frames, maximum absolute error 7.45 × 10⁻⁹, RMS error 5.31 × 10⁻¹⁰. |
| SF3 | `tests/sines.sf3` (`scripts/make-sf3-fixture.py`, libsndfile 1.2.2's Vorbis encoder) played its two looped sines at 480.00 and 959.99 Hz on FluidSynth, within 1 dB of the SF2 fixture's level. TinySoundFont rejected it with "SF3 SoundFonts play on FluidSynth only" and kept its SoundFont. In Chromium an opened SF3 played on FluidSynth, and choosing TinySoundFont showed the same error. |
| Output amp | `tests/amp.test.ts`: the attack and release ramps matched the un-amped render times the linear level to 10⁻⁶, the output was exactly 0 after the release, a held sustain pedal kept the gate open, a new envelope kept the level, and `null` left the output unchanged. In Chromium's worklet a held note at sustain 0 measured RMS below 10⁻⁶ and sounded again at `null`. A WAV export with a one-second attack measured less than half the RMS from 0.2 to 0.3 s. |
| FX | Before audio starts, the Chromium suite read the human's defaults of 2026-12-01 from the page: the PCI 128's SF2 on FluidSynth, every FX value of the Default preset, the Amp on and Output at 100 %. It applied the Hard Rock / Metal preset to every control and its readouts, showed Custom after a change and Default again after choosing it. Tape added a third harmonic and no second, Distortion a larger third, Tube a second. A 1 kHz low cut lowered a 100 Hz tone by more than 30 dB. 12 dB of makeup raised a compressed tone by 12 dB. With the saturator and low cut off the tone passed bit for bit. A 12 dB EQ boost of a −2 dBFS tone peaked at no more than full scale, as did the Tube saturator at 24 dB of drive. 12 dB of makeup peaked at −1 dBFS on the live chain; a Doom export at full distortion peaked within 1 % of −1 dBFS and not above. The Output knob, the keyboard slider and the player volume followed each other, and unmuting restored 75 %. `tests/peak-limiter.test.ts`: below the ceiling the limiter passed samples bit for bit; overload ramped the gain by at most 1/64 of the drop per frame and recovered to 99 % within 0.4 s. |
| ECW as SF3 | `scripts/ecw-to-sf3.py` converted EAPCI2M/4M/8M.ECW to SF3s of 1,627,292, 2,692,830 and 4,007,968 bytes (222, 320 and 409 samples; 251, 350 and 354 presets); two runs wrote identical bytes. `scripts/ecw-sf3-compare.mjs` rendered 431 cases per waveset (128 programs at keys 48, 60 and 72, drum kit 0 keys 35 to 81) on FluidSynth and on the sb-pci128 core: pitch within 4.4 cents (2 MB) and 2.3 cents (4 and 8 MB) where the spectra correlated; level difference from the median within −0.8 and +2.0 dB from the 5th to 95th percentile, −4.0 to +5.9 dB at the extremes (hi-hats and cymbals louder on FluidSynth); envelope course 1.2 dB median, 2.5 dB at the 90th percentile. Trims of 11.5, 12.4 and 12.4 dB brought each to within 0.03 LU of the reference card. In Chromium, choosing the 2 MB SF3 moved the row from TinySoundFont to FluidSynth, disabled TinySoundFont and played; an SF2 enabled it again. |
| Suites | `make test`: 155 Node tests and 19 Python tests passed. `make e2e` passed with no browser errors. |

## FluidSynth on main and the demo's SoundFont row, 2026-12-01

VERIFIED: the FluidSynth sources, module and archives above were copied onto main at `e38c986`, which is the 0.5.0 tree's base. `scripts/integrity.mjs` verified 81 pinned vendor files. The tests ran on macOS arm64 with Node 24.22.1, Bun 1.4.3 and Playwright's Chromium.

| Check | Observed result |
| --- | --- |
| Gate | `make verify` (lint, test, coverage, e2e) passed under the defuss-vae gate. Shared-source line coverage was 98.39%. |
| SoundFont row in Chromium | `make e2e` played the PCI 128 SoundFont and TimGM6mb on FluidSynth and on TinySoundFont. Each switch showed its engine label, applied its trim, kept a track sounding and pressed no card. The PCI 128 SoundFont downloaded once, and later choices read it from the origin private file system. With the compressor off, a FluidSynth WAV download with TimGM6mb matched an independent Node render of the same track byte for byte. |
| Levels | `scripts/measure-card-levels.mjs` (Warcraft II's first track, 20 s, 48 kHz) measured FluidSynth 10.5 to 12.5 LU below TinySoundFont on the same SoundFont. With the trims in `docs/card-loudness.json`, the four SoundFont and engine pairs played within 0.05 LU of the SB16 OPL3 reference. |

## 0.4.0 (not released)

VERIFIED: this tree was tested on 2026-11-25 on macOS arm64 (Apple M5 Max) with Node 24.22.1, Bun 1.4.3 and Playwright's Chromium 141.0.7390.37. The profile rows come from the unit runs of the same day, on the same machine, recorded in `../defuss-midi-synth.wt/<unit>/tmp/unit-report.md`; the private assets they used (wavesets, patches) are not in this tree. These results describe this environment and these inputs.

| Check | Observed result |
| --- | --- |
| Tests | `make test`: 157 node tests passed, none failed or skipped, and 19 Python tests of `scripts/fetch-roms.py` passed (2026-11-25); real WASM, no mock DSP. They include every profile core on its real module and the AWE tests on the local build in `profile-assets/local-builds/`. |
| Lint and declarations | `make lint`: Oxlint reported zero warnings or errors, TypeScript strict checking passed, and `scripts/integrity.mjs` verified 83 pinned vendor files. |
| Coverage | `make coverage`: V8 reported 98.05% lines and 90.97% branches across the 18 shared modules (2026-11-25), the seven profile modules among them (`profiles`, `profile-assets`, `profile-clock`, `profile-presets`, `profile-store`, `profile-voices`, `fm-banks`). This excludes the browser facade, the worklet and the C code. |
| Browser | Chromium played all five sound cards and their variants. The gallery requested no banks or cores on page load. A second page switched between all variants with downloads of the 14 cached files blocked. The gallery showed all five covers in one row at 1280 and 768 pixels, and rows of three and two at 390 pixels. |
| Gallery base gains | `node scripts/measure-card-levels.mjs` measures the first 20 seconds of the Warcraft II intro in stereo at 48 kHz with FM bank 18. It reports integrated LUFS and true peak for each configured base trim, using SB16 OPL3 as the reference. The browser test checks the selected variant trim during playback and in a downloaded WAV. |
| Compressor Auto level | FFmpeg measured integrated loudness on 20-second stereo WAV exports across all nine gallery variants using the current trims. The first 20 seconds of Warcraft II's "Human 3" spanned 3.39 LU with the compressor bypassed and 0.20 LU with the compressor at −18 dB and 2:1 and Auto level on, the default at the time. The intro spanned 3.20 LU bypassed and 0.15 LU enabled. See `output/leveler-verification.json`. |
| Gravis stereo | Nine patches in the gallery's 1 MiB bank were measured at MIDI pan 0, 64 and 127. At center, piano, guitar, trumpet, flute and kick had equal left and right RMS levels. Strings were 9.12 dB louder on the left and violin was 3.50 dB louder on the right. At 0:20–0:40 on Warcraft II's "Human 3", the left channel was 1.71 dB louder. See `output/gus-channel-balance.json`. |
| Package consumption | The installed tarball renders in Node and Bun on the five player cards, including both SB16 chips and all three PCI ECW variants. AWE uses separately supplied cores. |
| Module identity | The SHA-256 of every profile module in `vendor/runtime/profiles/` and `profile-assets/local-builds/` equals the build its unit tested. |
| `sb16-cqm` | 9 tests. 295,531 bytes, one import; A4 at 439.24 Hz against 439.22 Hz on the OPL3; a quadratic sine (third harmonic -28.6 dB); 18 voices; resets restore the power-on state bit for bit at the raw ABI; nothing allocated during 5,000 render blocks. Render 73.6 to 74.6 µs per 128 native frames; Doom's E1M1 at 48 kHz 27 to 34 times real time. |
| `awe32`, `awe64` | Built locally, 296,501 bytes each, reproducible. 13 tests; TimGM6mb in DRAM: all 128 programs and the drum kit audible in the Win95, DOS and SDK driver families; output silent for exactly 980 frames; render invariant to block partition, a mutation of the Win95 glide window caught. Init 22.5 to 23.7 ms with the 6 MB SF2; render 0.091 to 0.134 ms median, 1.06 to 1.34 ms p99 per 128 frames. |
| `sb-pci128` | `scripts/profile-ecw-test.mjs`, 29 of 29 on EMAC's EAPCI2M, 4M and 8M: tables and every reachable note's voices agree with ecw2sfz r3 (230,528 notes on 8M); every melodic program sounds; tuning median 0.0 cents on 8M (range -6.9 to +7.9); native and WASM PCM identical over 541,542 samples; 9,000 mutated files clean under ASan and UBSan. Render 19.5 µs median, 35.1 µs p99 at 64 voices. |
| `gus-gf1` | 8 tests on synthetic patches. `scripts/profile-gf1-test.mjs`, 17 of 17 on the 85 mapped Gravis patches and all 190 of the full set: tuning within 10 cents, bend +201.7 and -200.3 cents, the SDK rate table for 14 to 32 voices, native and WASM PCM identical over 66,000 frames, 100,000 mutated patches clean under ASan and UBSan. Render 12.0 µs median, 26.5 µs p99 at 32 voices. |
| Seek replay | The replay of a seek to mid-file over the 1,062 library files that parse (a probe of `chaseMask`, counting the bytes of the messages it keeps): median 72 bytes, 90th percentile 212, maximum 5,215. Replaying every non-note message would send a median of 189 bytes and up to 47,164, 19 files above 16 KiB. The most SysEx messages in one library file is 40. |
| SysEx and the host | `fm-synth.wasm` with `fm_sysex` renders 86,400,000 frames identical to the 0.3.0 module; `NativeClock` consumes exactly floor(frames times native over output rate) after 2^21 frames at 19,293 to 66,206 Hz; SysEx and notes at odd frames give the same PCM in blocks of 7, 61, 128, 1 and 300 frames as in one render, on the ECW and GF1 cores. |

Reproduce with `make verify`; the profile scripts need your own assets and state their commands in their headers ([HARDWARE_PROFILES.md](HARDWARE_PROFILES.md#packs)).

### Throughput, 2026-11-25

VERIFIED: `make bench` on the Apple M5 Max under Node 24.22.1, at a load average of about 10 from other processes. Creating an offline synthesizer with the bundled SoundFont, its Brotli decompression included, took 50.8 ms (median of five); the 0.3.0 tables give the load (5.3 ms) and TimGM6mb's decompression (61 ms) separately. Sustained notes on 16 channels with TimGM6mb at 48 kHz in 128-frame calls, five warmed runs of 10 s of audio:

| Notes | Sounding voices | Median for 10 s | Mean time per 128 frames | Faster than real time |
| ---: | ---: | ---: | ---: | ---: |
| 8 | 16 | 28.2 ms | 7.5 microseconds | 355x |
| 32 | 51 | 83.4 ms | 22.2 microseconds | 120x |
| 128 | 210 | 352.3 ms | 94.0 microseconds | 28x |

The FM engine played Doom's E1M1 with bank 16, five warmed runs of 30 s of audio:

| Chips | Median for 30 s | Mean time per 128 frames | Faster than real time | Module, block renderer | Module, per-sample chip |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 240.8 ms | 21.4 microseconds | 125x | 18.8 microseconds | 33.9 microseconds |
| 4 | 389.0 ms | 34.6 microseconds | 77x | 28.6 microseconds | 119.4 microseconds |

A 128-frame quantum at 48 kHz lasts 2,667 microseconds. These are Node WASM throughput measurements, not browser deadline, mobile or worst-case latency evidence.

### Scope, 0.4.0


UNKNOWN: whether any profile sounds like its hardware. No recording of a real card or module was compared, so the ECW and GF1 driver curves, the CQM's level and polarity, and the Roland timing stay reconstructions or emulator output ([HARDWARE_PROFILES.md](HARDWARE_PROFILES.md#fidelity-limits)).


UNKNOWN: Safari and Firefox behavior, physical MIDI-device input, and the cost inside an AudioWorklet of the work some cores do on the audio thread: the AWE and CQM resets, the GF1 patch uploads. `make wasm` and `make wasm-docker` were not rerun for this pass; the SysEx unit ran `make wasm` for the new `fm-synth.wasm`.

## 0.3.0

VERIFIED: the release was built and tested on macOS arm64 (Apple M5 Max) with Node 24.22.1, Bun 1.4.3, Homebrew's emcc 7.0.0-git and Playwright's Chromium 141.0.7390.37. These results describe this environment and the included test inputs.

| Check | Observed result |
| --- | --- |
| Native build | `make wasm` built `midi-synth.wasm` (51,409 bytes) and `fm-synth.wasm` (329,678 bytes); each imports only `env.emscripten_notify_memory_growth`. A second build gave identical bytes. |
| OPL3 block renderer | Equal to the per-sample chip: 4,000 fuzz rounds of register writes (4,502,943 samples) and 6,912,000 frames of six game files through both modules (`make wasm`). |
| Locked installation | `bun install --frozen-lockfile` succeeded. |
| Lint and declarations | Oxlint reported zero warnings or errors; TypeScript strict checking passed. |
| Tests | 36 passed, none failed or skipped; real WASM, no mock DSP. |
| Pitch and General MIDI | A written two-sine SoundFont plays 480 Hz at its original key and 960 Hz an octave up, through program 1, on channel 10 and through a bank 128 preset on channel 3. Pitch bend spans two semitones, and RPN 0 widens it to an octave. On the FM engine a flute's A4 sounds at 440 Hz within 1% and A3 an octave below, in banks 0, 16 and 72. |
| Banks and presets | 136 SoundFont presets. The FM engine names the 79 banks of `banks.ini` in order, lists 128 programs and the percussion, rejects bank 79 and a WOPL file that is none, loads libADLMIDI's test bank, and plays percussion on channel 10 only. |
| Engine switch and rate | A playing file keeps its position across switches and sounds on the new engine; at rate 2 a 0.5 s file ends after 0.25 s, at 0.5 the clock runs at half speed. |
| Block invariance | Identical PCM (SHA-256) for one 240,000-frame render and for blocks of 64 to 4096 frames, on both engines. At blocks of 1, 31, 127 and 257 frames, onsets stay at their frames. |
| Files | SMF formats 0 and 1 with tempo maps, SMPTE division, GM resets in files, RMI and MUS give the specified times. Seeking replays program changes before the target. Malformed, truncated and format 2 files are rejected. |
| Music index | The original 35 albums and 1,016 tracks precede the archive's 276 albums and 6,475 tracks. Each archive folder appears once. Durations match the parsed files, referenced covers exist, and FM bank names match `banks.ini`. |
| Coverage | V8 reported 97.02% lines and 87.70% branches across assets, brotli, engine, gm, midifile, offline, parser, queue, session, types and voices. This excludes the browser facade, the worklet and the C code; the browser-only XMLHttpRequest download runs in the e2e test. |
| Brotli | Every compressed bank decompresses to its source's bytes (TimGM6mb 61 ms, the 135 MB SoundFont 1.46 s under Node.js); compressed and plain SoundFonts and WOPL banks give identical presets and PCM; bytes that are neither keep the loaded SoundFont. The stepwise decoder gives defuss-brotli's bytes, reports its progress to the end and rejects truncated input and output beyond its limit; `onProgress` heard the SoundFont's download, then its decompression. |
| Package consumption | The installed tarball renders in Node and Bun on the five player cards, including both SB16 chips and all three PCI ECW variants. AWE uses separately supplied cores. |
| Browser | Real WASM in an AudioWorklet: analyzer RMS 0.044 for a piano note, 0.022 for a crash cymbal of the TR 808 kit on channel 4 and 0.050 for an FM note; zero page, console, failed-request or HTTP errors. |
| Browser interactions | The player: Warcraft II first and selected, all editions in one list, the bank list (79 banks, a picked bank held for the album's next track), the CQM variant following Jazz Jackrabbit 2's FM bank and the selected SoundFont playing across albums during manual selection and automatic advance, with one download of the SoundFont, a track's WAV download (8.7 s for Doom's 6.7 s intro), the progress bar's download and decompression of the SoundFont at 50 MB/s, album list, play and pause, automatic next track, speed 2x (2.2 to 3.8 s of position in 1.5 s), skip by 10 s, seeking, previous and next, volume and mute tied to the output slider, the excluded track absent, the selected FM engine with each game's bank, both Raptor editions at their encoded tempos (1:34 for Wave Music 1), the progress bar moving while focused with its fill at the position, the 104 MB Brotli-compressed OPL-3 FM 128M SoundFont (129 presets, 1.6 s from a local server in a probe) and back to FM, and the visualizer, Bergium from the start on the first of its 14 presets: it drew 30 more frames, stepped to the next preset, and turned off. The options read "No Visuals", "Bergium", "Gravis Ultrasound" and "SoundBlaster 16". The instrument: keyboard and pointer notes, bank and preset selection, velocity, demo, stop, panic, MIDI, RMI and MUS files in the player, a Brotli-compressed WOPL file and the return to the game's bank, a Brotli-compressed SF2 file, a rejected SF2 keeping the loaded one, a stub Web MIDI keyboard lighting its key and moving the scope, the recording's WAV downloads on both engines, starting over, the scope flat while only the player sounds, and malformed-file recovery. |
| Source node | With the output gain at 0, `source` still carried the note (RMS 0.032) while `output` was silent. |
| Lifecycle and errors | Queue overflow, a missing preset, an FM bank out of range, a percussion preset outside channel 10, a playback rate out of range, repeated disposal, caller-context preservation and owned-context closure passed. |
| Layout | The Matrix rain and the cover on its CRT shader drew (defuss-shadcn's `data-ready`), the rain sped up with the music, the sleeves carry their years, the text is set in VT323, and the footer has no API notes. A full-page desktop screenshot, the 390 px phone layout per section (player, crates, synth) and the visualizer were captured; the phone document has no horizontal overflow. |

Reproduce with `make verify` and `make wasm`; their reports, renders and screenshots go to `output/`.

### Throughput, 0.3.0

VERIFIED: on the Apple M5 Max under Node 24.22.1 (`make bench`), loading the bundled SoundFont took 5.3 ms (median of five). Sustained notes on 16 channels with TimGM6mb were rendered at 48 kHz in 128-frame calls, five warmed runs of ten seconds of audio each:

| Notes | Sounding voices | Median for 10 s | Mean time per 128 frames | Faster than real time |
| ---: | ---: | ---: | ---: | ---: |
| 8 | 16 | 28.3 ms | 7.6 microseconds | 353x |
| 32 | 51 | 86.3 ms | 23.0 microseconds | 116x |
| 128 | 210 | 360.5 ms | 96.1 microseconds | 28x |

The FM engine played Doom's At Doom's Gate (E1M1) with bank 16, five warmed runs of 30 s of audio. The last two columns time the module alone, the block renderer against the per-sample chip it replaced:

| Chips | Median for 30 s | Mean time per 128 frames | Faster than real time | Module, block renderer | Module, per-sample chip |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 255.8 ms | 22.7 microseconds | 117x | 20.9 microseconds | 36.4 microseconds |
| 4 | 417.7 ms | 37.1 microseconds | 72x | 32.1 microseconds | 148.0 microseconds |

A 128-frame quantum at 48 kHz lasts 2,667 microseconds. These are Node WASM throughput measurements, not browser deadline, mobile or worst-case latency evidence. Run `make bench` on the target hardware for a relevant local measurement.

### Scope, 0.3.0

UNKNOWN: Safari and Firefox behavior, physical MIDI-device input, and `make wasm-docker` (not run for this release). `fm-synth.wasm` uses WebAssembly SIMD, which browsers have supported since Chrome 91, Firefox 89 and Safari 16.4. TinySoundFont implements neither reverb, chorus, SoundFont modulators nor aftertouch, so files that rely on them sound drier than on a full GS or XG synthesizer. SoundFont and file parsing run on the worklet thread and can interrupt audio; load them between playback operations.

HYPOTHESIS: in one of nine Chromium runs, the worklet received a `currentFrame` below the frames it had already rendered, and the instance stopped. The worklet now passes the later of the two frames. A probe that counted such quanta found none in three later runs, and seven runs since the change passed; a repeat with that probe in place would confirm or refute the cause.
