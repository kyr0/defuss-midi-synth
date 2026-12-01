# Episodes

<!-- Newest last. The gate appends FAIL|DONE|FINDING; past 100 entries it trims only its own oldest DONE|FAIL|learned
FINDING (git keeps them). Leads (LESSON, FINDING learn=none) stay until wrap settles them; doctor fails above 30.
Agents append `<UTC ISO> s=<session> LESSON <VAE-DIALECT>` only for a falsified HYPOTHESIS, a dead end, or a root cause.
Session start injects the 3 newest open entries: LESSON, FINDING learn=none, FAIL without a later DONE.
Wrap: EVERY lead becomes a test | .vae/VERIFY.py rule | one MEMORY line with BC, then delete; OR delete BC evidence. -->

2026-11-16T22:06:33Z s=defuss-m FAIL package
2026-11-16T22:10:03Z s=defuss-m DONE fp=2947d342c278 cov=100.0% paths=AGENTS.md,ARCH.md,CHANGELOG.md,Makefile(+36)
2026-11-16T22:10:03Z s=defuss-m FINDING scripts/patch-fast.py:reference core adapter learn=test: Compare matching upstream cores before attributing output differences to the optimized DSP.
2026-11-16T22:10:03Z s=defuss-m FINDING docs/app.js:file onchange learn=test: UI transport state must match the native loader after rejection.
2026-11-16T22:10:03Z s=defuss-m FINDING README.md:panic API row learn=none: This is a documentation scope correction supported by the command dispatch; no implementation change.
2026-11-23T16:40:00Z s=defuss-m FINDING src/worklet.ts:process learn=none: Chrome once passed a currentFrame below the session's frame (1 of 9 runs; a counter saw none in 3); the worklet clamps to the session's frame. HYPOTHESIS until a repeat with the counter.
2026-11-23T16:40:00Z s=defuss-m FINDING src/session.ts:RENDER_GRID learn=test: TinySoundFont steps envelopes per <=64-frame block from each call's start; renders split at the 64-frame grid keep PCM block-size invariant.
2026-11-23T16:40:00Z s=defuss-m FINDING tests/core.test.ts:file messages learn=test: measure pitch before a file's end; SF2's default ~1 ms release cuts the tone at the end-of-file note off.
2026-11-24T01:36:25Z s=5ed957d1 FAIL prose,tests.unit,coverage
2026-11-24T01:37:17Z s=5ed957d1 FAIL tests.e2e.1,coverage
2026-11-24T02:32:16Z s=5ed957d1 DONE fp=1dcb559db911 cov=96.8% paths=AGENTS.md,ARCH.md,CHANGELOG.md,Makefile(+119)
2026-11-24T02:32:16Z s=5ed957d1 FINDING src/voices.ts:FmVoices.message learn=test: tests/fm.test.ts 'an FM reset returns every channel to bank 0, program 1': fails on the old code, passes now
2026-11-24T02:32:16Z s=5ed957d1 FINDING src/offline.ts:useEngine,loadSoundFont,loadMidi learn=test: tests/load-options.test.ts 'OfflineSynth clears scheduled events where the browser does': fails on the old code, passes now
2026-11-24T02:32:16Z s=5ed957d1 FINDING src/offline.ts:render learn=test: tests/load-options.test.ts renders 10,000,064 frames: fails on the old code, passes now
2026-11-24T02:32:16Z s=5ed957d1 FINDING src/parser.ts:MidiStream.events learn=test: tests/core.test.ts MidiStream test: a rejected call leaves no events and keeps running status; fails on the old code
2026-11-24T02:32:16Z s=5ed957d1 FINDING src/midifile.ts:parseMus delay learn=test: tests/core.test.ts parser test: a five-byte MUS delay is malformed; fails on the old code
2026-11-24T02:32:16Z s=5ed957d1 FINDING src/offline.ts:useEngine; src/synth.ts:useEngine learn=test: tests/load-options.test.ts: Promise.all of two useEngine('fm') resolves both; fails on the old code
2026-11-24T02:32:16Z s=5ed957d1 FINDING src/offline.ts:loadSoundFont; src/synth.ts:loadSoundFont; README.md:76 learn=test: tests/load-options.test.ts: rejects with no onProgress event; fails on the old code
2026-11-24T02:32:16Z s=5ed957d1 FINDING src/assets.ts:unpack learn=test: tests/load-options.test.ts: TimGM6mb.sf2.br at a 1 MiB limit rejects with RangeError; fails on the old code
2026-11-24T02:32:16Z s=5ed957d1 FINDING src/synth.ts:dispose learn=none: A regression test needs a failing AudioWorklet in Chromium; e2e has no failure injection, and a stubbed node would be a mock.
2026-11-24T02:32:16Z s=5ed957d1 FINDING src/engine.ts:voices doc learn=test: tests/fm.test.ts percussion test asserts the release tail and 0 voices after note off
2026-11-24T02:34:01Z s=5ed957d1 DONE fp=e8a2020d2713 cov=96.8% paths=ARCH.md,CHANGELOG.md,Makefile,README.md(+12)
2026-11-24T02:49:28Z s=5ed957d1 DONE fp=2abd95bbdbfd cov=96.8% paths=README.md,THIRD_PARTY.md,docs/ARCH.md,docs/app.js(+2)
2026-11-24T03:01:37Z s=5ed957d1 DONE fp=20face035a98 cov=96.8% paths=docs/ARCH.md,docs/synth/assets-DQy7EZWb.d.ts,docs/synth/gm-CtLpIGC8.js,docs/synth/index.d.ts(+4)
2026-11-24T03:01:37Z s=5ed957d1 FINDING .gitignore:docs/synth/ (live site https://midi-synth.defuss.org/) learn=verifier: .vae/VERIFY.py pages.synth-tracked rejects a .gitignore line that ignores docs/synth
2026-11-24T04:02:30Z s=5ed957d1 FAIL tests.e2e.1
2026-11-24T04:05:45Z s=5ed957d1 DONE fp=a62e3e10aa55 cov=96.8% paths=README.md,VALIDATION.md,docs/ARCH.md,docs/music/index.json(+5)
2026-11-25T00:11:47Z s=5ed957d1 DONE fp=b39b4648ff0e cov=96.8% paths=CHANGELOG.md,README.md,THIRD_PARTY.md,VALIDATION.md(+6)
2026-11-25T00:21:48Z s=5ed957d1 FAIL prose,lint,tests.unit,tests.e2e.1,pages.synth-tracked
2026-11-25T00:23:36Z s=5ed957d1 FAIL tests.unit,tests.e2e.1
2026-11-25T01:14:11Z s=5ed957d1 FAIL env.example
2026-11-25T02:12:43Z s=5ed957d1 FAIL tests.e2e.1
2026-11-25T02:23:24Z s=5ed957d1 DONE fp=f32b383395fe cov=98.0% paths=ARCH.md,CHANGELOG.md,HARDWARE_PROFILES.md,README.md(+91)
2026-11-25T02:23:24Z s=5ed957d1 FINDING src/engine.ts:changeFmBank learn=test: regression test compares PCM with a same-bank change and with program 0
2026-11-25T02:23:24Z s=5ed957d1 FINDING src/profiles.ts:withProfileSources learn=test: a missing module given at creation must fail the later load
2026-11-25T02:23:24Z s=5ed957d1 FINDING src/offline.ts:EngineLoader.voices learn=test: parity with the worklet, which reads the bank when it adds the engine
2026-11-25T02:23:24Z s=5ed957d1 FINDING src/engine.ts:chase learn=test: the SC-55 onset delay itself needs ROMs; falsifier: seek JazzJackrabbit_MainTheme_XG.mid on roland-sc55 and compare dropped and the next onset with straight pla
2026-11-25T02:23:24Z s=5ed957d1 FINDING src/midifile.ts:MAX_FILE_SYSEX learn=test: bounds parse memory to about 13 MB
2026-11-25T02:23:24Z s=5ed957d1 FINDING src/engine.ts:info (sb16-cqm) learn=test: drift between the table and the FM module fails the test
2026-11-25T02:23:24Z s=5ed957d1 FINDING tests/profiles.test.ts learn=none: test hygiene
2026-11-25T02:25:45Z s=5ed957d1 DONE fp=43e75ffd9185 cov=98.0% paths=ARCH.md,CHANGELOG.md,HARDWARE_PROFILES.md,README.md(+89)
2026-11-25T03:22:29Z s=5ed957d1 FAIL lint,tests.no-mocks
2026-11-25T03:31:35Z s=5ed957d1 FAIL env.example
2026-11-25T04:29:27Z s=5ed957d1 FAIL prose,gitignore
2026-11-25T05:09:56Z s=5ed957d1 DONE fp=be2f86b97221 cov=98.0% paths=ARCH.md,CHANGELOG.md,HARDWARE_PROFILES.md,Makefile(+45)
2026-11-25T05:09:56Z s=5ed957d1 FINDING docs/player.js:playEngine learn=test: The e2e never clicked the button of the engine already playing; the new step drives exactly that path in a real browser.
2026-11-25T05:09:56Z s=5ed957d1 FINDING src/worklet.ts:voices learn=test: A reload sends no module, so a cache poisoned by a refused module only shows on the following reload; the e2e API block now runs that sequence in the worklet.
2026-11-25T05:09:56Z s=5ed957d1 FINDING docs/profile-files.js:devicesIn add(); docs/packs.json; scripts/packs-catalog.py learn=test: A default pack's name stays fixed while its content follows --activate; binding catalog entries to the file hash is now unit-tested.
2026-11-25T05:09:56Z s=5ed957d1 FINDING docs/player.js:choose/chooseDevice/playDevice learn=test: Concurrent choices of one profile hit the library's loading guard; the e2e now makes two quick same-profile choices and checks what plays and what is stored.
2026-11-25T05:09:56Z s=5ed957d1 FINDING src/profile-store.ts:WRITE_CHUNK; tests/profile-store.test.ts learn=none: A stale comment and test name, no behavior; the claim is now labelled by its evidence.
2026-11-25T05:13:41Z s=5ed957d1 DONE fp=a562fca09167 cov=98.0% paths=ARCH.md,CHANGELOG.md,HARDWARE_PROFILES.md,Makefile(+43)
2026-11-25T05:21:54Z s=5ed957d1 DONE fp=60d880e5400f cov=98.0% paths=CHANGELOG.md,README.md,VALIDATION.md,docs/ARCH.md(+5)
2026-11-25T05:57:34Z s=5ed957d1 DONE fp=efa76ee91a87 cov=98.0% paths=THIRD_PARTY.md,docs/ARCH.md,docs/app.js,docs/fm_banks/ibk_files/ibk/IBK.H(+2)
2026-12-01T07:19:40Z s=19f66ca8 DONE fp=d62055c56b7b cov=98.4% paths=ARCH.md,CHANGELOG.md,Makefile,README.md(+50)
2026-12-01T07:41:12Z s=19f66ca8 DONE fp=d83d96677f0e cov=98.4% paths=ARCH.md,CHANGELOG.md,Makefile,README.md(+50)
2026-12-01T07:43:42Z s=19f66ca8 DONE fp=0e3fceca44e1 cov=98.4% paths=ARCH.md,CHANGELOG.md,Makefile,README.md(+48)
2026-12-01T08:22:57Z s=19f66ca8 DONE fp=a04b8b0f13ca cov=98.5% paths=ARCH.md,CHANGELOG.md,Makefile,README.md(+60)
2026-12-01T08:22:57Z s=19f66ca8 FINDING src/amp.ts:NoteGate.message learn=test: tests/amp.test.ts asserts the gate stays open after CC 123 under a held pedal and closes on CC 120.
2026-12-01T08:22:57Z s=19f66ca8 FINDING src/synth.ts:MidiSynth.setAmpEnvelope learn=none: MidiSynth needs a browser AudioWorklet; the e2e awaits the call inside try, which cannot tell a throw from a rejection, and a probe-only check would pin no furt
2026-12-01T09:17:22Z s=19f66ca8 DONE fp=39bb51b61d34 cov=98.5% paths=ARCH.md,CHANGELOG.md,Makefile,README.md(+68)
2026-12-01T09:17:22Z s=19f66ca8 FINDING scripts/ecw-to-sf3.py:Font.write (INFO strings) learn=test: tests/ecw-sf3.test.ts loads all three committed SF3s on FluidSynth.
2026-12-01T09:17:22Z s=19f66ca8 FINDING scripts/ecw-to-sf3.py:fitted_volume learn=test: tests/ecw-sf3.test.ts bounds each case's level against the core within 6 dB of the median, program 124 included; the full comparison is scripts/ecw-sf3-compare.
2026-12-01T09:17:22Z s=19f66ca8 FINDING docs/app.js:showVolume learn=test: scripts/fx-e2e.mjs mutes, checks the knob at 0, unmutes and checks it is back at 75 %.
2026-12-01T10:27:11Z s=19f66ca8 DONE fp=23b59947c4a9 cov=98.5% paths=ARCH.md,CHANGELOG.md,Makefile,README.md(+68)
2026-12-01T10:27:11Z s=19f66ca8 FINDING README.md:47 (baseTrimDb example) learn=none: A wording slip in one sentence; no rule kind can tell a stale 'default' claim from a true one.
