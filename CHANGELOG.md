# Changelog

## Unreleased

- FluidSynth plays SF3 SoundFonts: `embedded.patch` decodes their Ogg Vorbis samples with stb_vorbis 1.25 (`native/fluidsynth/stb_vorbis.c`). TinySoundFont rejects SF3 with an error instead of playing compressed bytes as PCM.
- The demo's SoundFont row offers the Sound Blaster PCI 128's 2, 4 and 8 MB ECW wavesets as SF3 SoundFonts on FluidSynth (`docs/soundcards/sb128_EAPCI{2,4,8}M.sf3`, 1.6, 2.7 and 4.0 MB). `scripts/ecw-to-sf3.py` converts them through the samples the sb-pci128 core plays and writes those samples as WAV files; `scripts/ecw-sf3-compare.mjs` checks them against the core. The row's heading drops "(SF2)".
- FluidSynth builds with Emscripten 7.0.1; `make wasm-docker` uses `emscripten/emsdk:7.0.1`.
- `setAmpEnvelope(envelope)` on both facades: an ADSR on the whole output, its gate opened by the first key down and closed when the last note ends, pedal included; exports `AmpEnvelope`.
- The demo's FX section gains a Preset list with seven genres, a Low cut and High shelf on the EQ, a Saturator (Tape, Tube, Distortion; Drive, Mix), the Compressor on its transfer curve with Knee, Makeup and live gain reduction, and an Amp module with an Output knob (the master volume). Lookahead peak limiters after the EQ, after the Saturator and at the output (−1 dBFS, exports too) keep every stage from clipping. Reverb is removed from the chain. SF3 files open on FluidSynth.
- The demo opens on the PCI 128's SF2 on FluidSynth instead of its 2 MB ECW waveset on the sb-pci128 core, with new FX defaults: Low cut 30 Hz, Low +3.5 dB, Mid −1.5 dB at 500 Hz, High shelf +0.5 dB; Tape saturation at 3 dB and 85 %; the compressor at −24 dB, 4:1, 6 dB knee, 3 dB makeup, 5 ms attack, 120 ms release, Auto level off; the Amp on; Output at 100 %.

## 0.5.0 (2026-12-01)

The first release since 0.3.0. It also ships the 0.4.0 changes below, which were never released on their own.

- Add the optional FluidSynth 2.6.3 SF2 engine to the browser player, AudioWorklet and offline renderer. The bundled standalone reactor builds from pinned sources with Emscripten 4.0.10.
- `useSoundFont` and `loadSoundFont` accept a target SF2 engine. Offline rendering also supports `useSoundFont` during playback.
- The demo's Sound Card section has a SoundFont row: the Sound Blaster PCI 128's 2 MB SoundFont or the open TimGM6mb, on TinySoundFont or FluidSynth. The PCI 128 SoundFont is no longer a hidden variant of the SoundBlaster 128 card. Each SoundFont has a gain trim per engine in `docs/card-loudness.json`, measured against the SB16 OPL3; the PCI 128 SoundFont on TinySoundFont drops from 3.0 to 0.5 dB.
- The package bundles the instrument data of the five player cards in `dist/assets/profiles/`: the AWE32 and AWE64 EMU8000 ROM and GS banks, the PCI 128's 2, 4 and 8 MB ECW wavesets and its SoundFont, and the Gravis GF1 patches, under their owners' terms ([THIRD_PARTY.md](THIRD_PARTY.md)). The AWE cores still need a local build.
- Removed: the `roland-sc55`, `roland-sc55mk2` and `roland-mt32` profiles, with their cores, ROM lists and tests. `SYNTH_PROFILES` lists seven profiles.

## 0.4.0 (not released)

Never released on its own; 0.5.0 ships these changes without the Roland profiles, which 0.5.0 removes.

- Ten hardware profiles: `soundfont`, `sb16-opl3`, `sb16-cqm`, `awe32`, `awe64`, `sb-pci128`, `gus-gf1`, `roland-sc55`, `roland-sc55mk2` and `roland-mt32`. Options `profile` and `profileSources`, `useProfile(profile, sources?)` on both facades, `info.profile`, and the exports `SYNTH_PROFILES` and `PROFILE_DESCRIPTORS`, whose `availability` and `userAssets` say what the package ships and what the user supplies. `sb16-opl3` is libADLMIDI on one OPL3 chip at the level of `fm`; the legacy `fm` engine stays, beside the profiles.
- Native cores behind one ABI (version 2, `native/profiles/profile_pack.h`), one isolated WebAssembly reactor each, resampled to the output rate by `NativeClock`: Nuked CQM under libADLMIDI, an ECW reconstruction, an UltraMID reconstruction on GUSEMU32's GF1 mixer, SoundCarcass for the SC-55 and SC-55mkII, Munt for the MT-32, and AWE32Emu for the AWE32 and AWE64, built only locally. The package ships every core but AWE in `dist/assets/profiles/`.
- Packs (`.dspack`, DSPK v1) carry a profile's ROMs, wavesets or patches. `scripts/profile-assets.py` makes them and fetches the ECW wavesets and Gravis patches pinned by SHA-256; `scripts/fetch-roms.py` checks ROMs you supply against every hash `scripts/roms/<profile>.json` lists (and an optional SHA-256 overlay) and packs each revision of a profile, with `--set` and `--activate` to choose the default pack. `scripts/build-native-profiles.py` and `scripts/build-vintage-wasm.py` build the cores; `scripts/profile-*-test.mjs` test them with private assets.
- System exclusive messages: a `sysex` event, which `schedule` and `send` take; `sendMidi` passes on each complete SysEx; files play their SysEx (F0, divided F7 continuations, F7 escapes) at their frames. A seek or an engine switch replays them in file order after the reset. Each engine gets the original bytes; up to 16 MiB wait in the queue. `fm-synth.wasm` gains `fm_sysex`, and its FFh reset sends XG System On, so a GM or GS mode set before is undone too.
- `setFmBank`, `loadFmBank` and `fmBank` apply to every loaded FM engine: `fm`, `sb16-opl3` and `sb16-cqm`. `fm` and `sb16-opl3` share one download and compile of `fm-synth.wasm`.
- `MidiParser` drops a SysEx longer than 65,536 bytes whole instead of cutting it, and gains `cancel()`; `isReset` matches GM2 System On too.
- A seek, an engine switch or a bank change replays each channel's final state (its last program, pitch bend, channel pressure and controller values) and every SysEx, reset, bank select, RPN, NRPN, data entry and channel mode message, instead of every earlier message. `status().dropped` and `OfflineSynth.dropped` count the messages an engine's input could not take. A MIDI file may hold at most 65,536 SysEx messages.
- Fixed: a file's reset left its held notes held, so an engine switch struck them again.
- `useProfile(profile, sources)` on a loaded profile loads the new sources in its place; a file plays on.
- Fixed: in the browser a module the loaded profile's core refused stayed cached, so the profile's next pack loaded on it and failed.
- `openProfileStore()` and `createProfileStore(adapter)` keep a profile's pack and module on a defuss-storage adapter: in a browser, the origin private file system.
- The demo's Sound Engine section has a button per engine and the controls each needs below it: the Sound Blaster 16's OPL3/CQM switch, the SoundFont's name, and a list of the devices of the user's files. Packs, ECW wavesets and Roland ROM files (identified by hash, packed in the browser) dropped once become devices named by maker, model and year (`docs/packs.json`, `docs/devices.json`, `scripts/packs-catalog.py`), newest first; a device plays with WAV downloads, a second device of a profile loads in the first one's place, and the files stay in the browser's origin private file system for a later visit, until "Forget this device" or "Forget your files" deletes them. The demo server serves the local AWE builds and `profile-assets/pci128.sf2` to the page on loopback; with that SoundFont the SoundFont button is the "Sound Blaster 128".
- The package holds the profile build scripts and the Munt and Nuked CQM source archives (`vendor/sources/`).

## 0.3.0

- Added a second engine: libADLMIDI 1.6.2 on emulated OPL3 chips (Nuked OPL3 fast), `fm-synth.wasm`, with 79 embedded banks and WOPL loading. Options `engine`, `chips` and `fmBank`; methods `useEngine`, `setFmBank`, `loadFmBank`; `info.kind`, `info.engines` and `info.fm`.
- A block renderer for the OPL3 chip that produces the per-sample chip's output exactly, 1.7 times faster on 1 chip and 4.6 times on 4 chips (Doom's E1M1, `make bench`); `make wasm` checks the equality with a register fuzz and game files.
- Switching engines or FM banks keeps a playing file's position, programs, controllers and held notes.
- `setPlaybackRate` (0.25 to 4) and `rate` in `status()`; `source`, the signal before the output gain.
- `onProgress` reports each download and decompression; the Brotli decoder runs in steps and yields between them. `OfflineSynth.loadMidi` and `play` render files.
- `loadMidi(bytes, { tempo })` scales a file's clock, for files converted at a wrong one (Raptor's 70 Hz music in files with Doom's 140 Hz).
- SoundFonts and WOPL banks load Brotli-compressed, unpacked by defuss-brotli's bundled decoder; TimGM6mb ships as `TimGM6mb.sf2.br` (5.2 MB instead of 6.0). `OfflineSynth.loadSoundFont(source)`. `bun run compress` compresses every soundbank.
- The SoundFont engine plays at -6 dB, so TimGM6mb no longer clips on dense game files; the FM engine's level matches it.
- The demo page has a music player for the 34 albums of game music in `docs/music/index.json` (written by `scripts/index-music.mjs`) built on defuss-shadcn, redesigned as a DOS screen over Matrix rain (pixel fonts, the cover on a CRT tube, pixelated sleeves in crates), with the Bergium visualizer; it labels the engines "Gravis Ultrasound" (FM) and "SoundBlaster 16" (SoundFont), starts on the FM engine with Bergium's Butterchurn rotating through 14 presets, plays Jazz Jackrabbit, Jazz Jackrabbit 2 and The Settlers II on the SoundBlaster 16, and its SoundFont engine plays the OPL-3 FM 128M SoundFont. It has a progress bar, WAV downloads of every track and of what was played on the keys or a Web MIDI keyboard, Web MIDI input, and a list of the FM banks.

## 0.2.0

- Replaced the OPL3 engine (libADLMIDI with Nuked-OPL3) with a General MIDI SoundFont synthesizer: TinySoundFont 0.9 in a standalone 51 KB WebAssembly module.
- Bundled TimGM6mb, a General MIDI SoundFont with 128 programs and 8 drum kits; `soundfont` and `loadSoundFont` take any SF2 file.
- Added `info.presets`, `selectPreset` (any bank and program on any channel), `reset`, `sendMidi` for MIDI byte streams with running status, and the sounding voice count in `status()`.
- MIDI file playback now parses Standard MIDI Files (formats 0 and 1, tempo maps, SMPTE division), RMI and MUS in TypeScript; seeking replays program changes and controllers before the target.
- Renders split at a 64-frame grid, so block sizes that are multiples of 64 give identical PCM.
- Default output gain is 1.
- Removed: `chips`, `bank`, `emulator`, `setBank`, `loadBank` (WOPL), `writeOPL`, `reserveChannels` and the `oplWrite` event.

## 0.1.0

- Initial TypeScript browser and offline APIs for OPL3 MIDI synthesis.
- Built Nuked-OPL3-fast 1.8-fast.3 with libADLMIDI 1.6.2 and a matching reference core.
- Added bounded sample-frame scheduling, raw-register events, MIDI transport, WOPL loading and WAV encoding.
- Added a static browser instrument, source archives, rebuild tooling and verification scripts.
