// src/gm.ts
var GM_PROGRAMS = [
  "Acoustic Grand Piano",
  "Bright Acoustic Piano",
  "Electric Grand Piano",
  "Honky-tonk Piano",
  "Electric Piano 1",
  "Electric Piano 2",
  "Harpsichord",
  "Clavi",
  "Celesta",
  "Glockenspiel",
  "Music Box",
  "Vibraphone",
  "Marimba",
  "Xylophone",
  "Tubular Bells",
  "Dulcimer",
  "Drawbar Organ",
  "Percussive Organ",
  "Rock Organ",
  "Church Organ",
  "Reed Organ",
  "Accordion",
  "Harmonica",
  "Tango Accordion",
  "Acoustic Guitar (nylon)",
  "Acoustic Guitar (steel)",
  "Electric Guitar (jazz)",
  "Electric Guitar (clean)",
  "Electric Guitar (muted)",
  "Overdriven Guitar",
  "Distortion Guitar",
  "Guitar Harmonics",
  "Acoustic Bass",
  "Electric Bass (finger)",
  "Electric Bass (pick)",
  "Fretless Bass",
  "Slap Bass 1",
  "Slap Bass 2",
  "Synth Bass 1",
  "Synth Bass 2",
  "Violin",
  "Viola",
  "Cello",
  "Contrabass",
  "Tremolo Strings",
  "Pizzicato Strings",
  "Orchestral Harp",
  "Timpani",
  "String Ensemble 1",
  "String Ensemble 2",
  "SynthStrings 1",
  "SynthStrings 2",
  "Choir Aahs",
  "Voice Oohs",
  "Synth Voice",
  "Orchestra Hit",
  "Trumpet",
  "Trombone",
  "Tuba",
  "Muted Trumpet",
  "French Horn",
  "Brass Section",
  "SynthBrass 1",
  "SynthBrass 2",
  "Soprano Sax",
  "Alto Sax",
  "Tenor Sax",
  "Baritone Sax",
  "Oboe",
  "English Horn",
  "Bassoon",
  "Clarinet",
  "Piccolo",
  "Flute",
  "Recorder",
  "Pan Flute",
  "Blown Bottle",
  "Shakuhachi",
  "Whistle",
  "Ocarina",
  "Lead 1 (square)",
  "Lead 2 (sawtooth)",
  "Lead 3 (calliope)",
  "Lead 4 (chiff)",
  "Lead 5 (charang)",
  "Lead 6 (voice)",
  "Lead 7 (fifths)",
  "Lead 8 (bass + lead)",
  "Pad 1 (new age)",
  "Pad 2 (warm)",
  "Pad 3 (polysynth)",
  "Pad 4 (choir)",
  "Pad 5 (bowed)",
  "Pad 6 (metallic)",
  "Pad 7 (halo)",
  "Pad 8 (sweep)",
  "FX 1 (rain)",
  "FX 2 (soundtrack)",
  "FX 3 (crystal)",
  "FX 4 (atmosphere)",
  "FX 5 (brightness)",
  "FX 6 (goblins)",
  "FX 7 (echoes)",
  "FX 8 (sci-fi)",
  "Sitar",
  "Banjo",
  "Shamisen",
  "Koto",
  "Kalimba",
  "Bag pipe",
  "Fiddle",
  "Shanai",
  "Tinkle Bell",
  "Agogo",
  "Steel Drums",
  "Woodblock",
  "Taiko Drum",
  "Melodic Tom",
  "Synth Drum",
  "Reverse Cymbal",
  "Guitar Fret Noise",
  "Breath Noise",
  "Seashore",
  "Bird Tweet",
  "Telephone Ring",
  "Helicopter",
  "Applause",
  "Gunshot"
];

// src/profile-clock.ts
var NativeClock = class {
  constructor(nativeRate, outputRate) {
    this.nativeRate = nativeRate;
    this.outputRate = outputRate;
    if (!Number.isSafeInteger(nativeRate) || nativeRate < 8e3 || nativeRate > 192e3 || !Number.isSafeInteger(outputRate) || outputRate < 8e3 || outputRate > 192e3) throw new RangeError("Invalid PCM clock");
  }
  phase = 0;
  pl = 0;
  pr = 0;
  cl = 0;
  cr = 0;
  l = new Float32Array(128);
  r = new Float32Array(128);
  render(left, right, offset, frames, pull) {
    if (!Number.isInteger(frames) || frames < 0 || frames > 128 || !Number.isInteger(offset) || offset < 0 || offset + frames > Math.min(left.length, right.length)) throw new RangeError("Invalid render range");
    let remaining = Math.floor((this.phase + frames * this.nativeRate) / this.outputRate);
    let at = 0, count = 0;
    for (let i = 0; i < frames; i++) {
      this.phase += this.nativeRate;
      while (this.phase >= this.outputRate) {
        this.phase -= this.outputRate;
        if (at === count) {
          count = Math.min(128, remaining);
          pull(this.l, this.r, count);
          remaining -= count;
          at = 0;
        }
        this.pl = this.cl;
        this.pr = this.cr;
        this.cl = this.l[at];
        this.cr = this.r[at++];
      }
      const f = this.phase / this.outputRate;
      left[offset + i] = this.pl + (this.cl - this.pl) * f;
      right[offset + i] = this.pr + (this.cr - this.pr) * f;
    }
  }
  reset() {
    this.phase = 0;
    this.pl = this.pr = this.cl = this.cr = 0;
  }
};

// src/profiles.ts
var PROFILE_DESCRIPTORS = Object.freeze({
  soundfont: Object.freeze({ id: 0, label: "General MIDI SoundFont", technology: "TinySoundFont / SF2", availability: "bundled", userAssets: "none", maxVoices: 256 }),
  "sb16-opl3": Object.freeze({ id: 1, label: "Sound Blaster 16 (Yamaha OPL3)", technology: "Single YMF262 / libADLMIDI", availability: "bundled", userAssets: "none", maxVoices: 18 }),
  "sb16-cqm": Object.freeze({ id: 2, label: "Sound Blaster 16 (Creative CQM)", technology: "Nuked CQM / libADLMIDI", availability: "bundled", userAssets: "optional", maxVoices: 18 }),
  awe32: Object.freeze({ id: 3, label: "Sound Blaster AWE32", technology: "EMU8000 / AWE32Emu", availability: "local-build-required", userAssets: "optional", maxVoices: 32 }),
  awe64: Object.freeze({ id: 4, label: "Sound Blaster AWE64 (hardware voices)", technology: "EMU8000 / AWE32Emu", availability: "local-build-required", userAssets: "optional", maxVoices: 32 }),
  "sb-pci128": Object.freeze({ id: 5, label: "Sound Blaster PCI 128", technology: "AudioPCI ECW reconstruction (experimental)", availability: "bundled", userAssets: "optional", maxVoices: 64 }),
  "gus-gf1": Object.freeze({ id: 6, label: "Gravis UltraSound (GF1)", technology: "GUSEMU32 GF1 / PAT driver (experimental)", availability: "bundled", userAssets: "optional", maxVoices: 32 })
});
function isSynthProfile(value) {
  return typeof value === "string" && Object.hasOwn(PROFILE_DESCRIPTORS, value);
}

// src/reactor.ts
function instantiateReactor(module, label = "profile") {
  let memory;
  const data = () => {
    if (!memory) throw new Error(`Native ${label} must be a reactor without a start function`);
    return new DataView(memory.buffer);
  };
  const wasi = {
    proc_exit: (code) => {
      throw new Error(`Native ${label} exited (${code})`);
    },
    environ_sizes_get: (count, size) => {
      const d = data();
      d.setUint32(count, 0, true);
      d.setUint32(size, 0, true);
      return 0;
    },
    environ_get: () => 0,
    fd_close: () => 8,
    // EBADF: no host file descriptors
    fd_seek: () => 70,
    // ESPIPE
    fd_write: (fd, iovs, count, written) => {
      if (fd !== 1 && fd !== 2) return 8;
      const d = data();
      let total = 0;
      if (count < 0 || count > 4096 || iovs < 0 || iovs + 8 * count > d.byteLength || written < 0 || written + 4 > d.byteLength) return 21;
      for (let i = 0; i < count; i++) {
        const p = d.getUint32(iovs + 8 * i, true), n = d.getUint32(iovs + 8 * i + 4, true);
        if (p + n > d.byteLength || total + n > 4294967295) return 21;
        total += n;
      }
      d.setUint32(written, total, true);
      return 0;
    }
  };
  const imports = { env: { emscripten_notify_memory_growth: () => void 0 }, wasi_snapshot_preview1: wasi };
  for (const entry of WebAssembly.Module.imports(module)) {
    const ns = imports[entry.module];
    if (entry.kind !== "function" || !ns || !Object.hasOwn(ns, entry.name)) throw new Error(`Unsupported ${label} import ${entry.module}.${entry.name}`);
  }
  const instance = new WebAssembly.Instance(module, imports);
  if (!(instance.exports.memory instanceof WebAssembly.Memory)) throw new Error(`Native ${label} exports no memory`);
  memory = instance.exports.memory;
  return instance;
}

// src/profile-voices.ts
var MAX_PROFILE_ASSET_BYTES = 128 * 1024 * 1024;
var PROFILE_ABI = 2;
var PROFILE_SYSEX_MAX = 65536;
function dspk(model, records) {
  const size = 16 + records.reduce((n, [, data]) => n + 8 + data.length, 0), out = new Uint8Array(size), v = new DataView(out.buffer);
  out.set([68, 83, 80, 75]);
  v.setUint32(4, 1, true);
  v.setUint32(8, model, true);
  v.setUint32(12, records.length, true);
  let at = 16;
  for (const [role, data] of records) {
    v.setUint32(at, role, true);
    v.setUint32(at + 4, data.length, true);
    out.set(data, at + 8);
    at += 8 + data.length;
  }
  return out;
}
function cqmBankPack(bank) {
  const number = new Uint8Array(4);
  new DataView(number.buffer).setUint32(0, bank, true);
  return dspk(PROFILE_DESCRIPTORS["sb16-cqm"].id, [[33, number]]);
}
function cqmBank(pack) {
  const v = new DataView(pack.buffer, pack.byteOffset, pack.byteLength);
  for (let at = 16; at + 8 <= pack.length; at += 8 + v.getUint32(at + 4, true)) {
    if (v.getUint32(at, true) === 33 && v.getUint32(at + 4, true) === 4 && at + 12 <= pack.length) return v.getUint32(at + 8, true);
  }
  return -1;
}
var REQUIRED = ["profile_abi", "profile_model", "profile_buffer", "profile_init", "profile_rate", "profile_message", "profile_sysex_buffer", "profile_sysex", "profile_render", "profile_voices", "profile_close"];
var NativeProfileVoices = class {
  /** fmBank: the embedded bank an sb16-cqm without a pack of its own plays, as the FM engine's option selects it. */
  constructor(kind, instance, asset, outputRate, fmBank = 0) {
    this.kind = kind;
    const desc = PROFILE_DESCRIPTORS[kind];
    this.name = desc.label;
    const w = instance.exports;
    if (!(w.memory instanceof WebAssembly.Memory) || REQUIRED.some((k) => typeof w[k] !== "function")) throw new Error("Invalid native synth ABI exports");
    this.w = w;
    w._initialize?.();
    if (w.profile_abi() !== PROFILE_ABI || w.profile_model() !== desc.id) throw new Error(`WASM ABI/model mismatch for ${kind}`);
    if (asset.byteLength > MAX_PROFILE_ASSET_BYTES) throw new RangeError("Profile asset too large");
    if (kind === "sb16-cqm") {
      if (!asset.byteLength) asset = cqmBankPack(fmBank);
      this.bank = cqmBank(asset);
    }
    this.asset = kind === "sb16-cqm" ? asset : new Uint8Array(0);
    try {
      this.init(asset);
      this.clock = new NativeClock(w.profile_rate(), outputRate);
      this.voiceLimit = kind === "gus-gf1" ? Math.round(617400 / w.profile_rate()) : desc.maxVoices;
    } catch (e) {
      w.profile_close();
      throw e;
    }
    this.list = GM_PROGRAMS.map((name, program) => ({ bank: 0, program, name }));
    this.list.push({ bank: 128, program: 0, name: "Percussion" });
  }
  name;
  w;
  clock;
  closed = false;
  list;
  voiceLimit;
  view;
  heap;
  /** Messages rejected by the core since initialization. */
  dropped = 0;
  /** sb16-cqm: the embedded bank it plays (banks.ini's number), -1 for a WOPL bank; -1 on the other profiles. */
  bank = -1;
  /** The pack the core runs on, kept to restore it when a bank change fails. */
  asset;
  /** Copies asset into the core and initializes it; an Error names why it failed. */
  init(asset) {
    const w = this.w;
    if (asset.byteLength) {
      const at = w.profile_buffer(asset.byteLength) >>> 0;
      if (!at || at + asset.byteLength > w.memory.buffer.byteLength) throw new Error("Profile allocation failed");
      new Uint8Array(w.memory.buffer, at, asset.byteLength).set(asset);
    }
    if (w.profile_init(asset.byteLength) !== 1) {
      throw new Error(`Invalid/missing assets or initialization failed for ${this.kind}`);
    }
  }
  /** sb16-cqm: starts the core again on pack, at its power-on state; a pack it rejects restores the one before. */
  reload(pack) {
    if (this.closed) throw new Error("Profile is closed");
    if (this.kind !== "sb16-cqm") throw new Error(`The ${this.kind} profile has no FM bank`);
    this.w.profile_close();
    try {
      this.init(pack);
    } catch (error) {
      this.w.profile_close();
      this.init(this.asset);
      throw error;
    }
    this.asset = pack;
    this.bank = cqmBank(pack);
  }
  /** sb16-cqm: plays libADLMIDI's embedded bank (banks.ini's number), as FmVoices.setBank does. */
  setBank(bank) {
    this.reload(cqmBankPack(bank));
  }
  /** sb16-cqm: plays the instruments of a WOPL bank file (role 32); a file the core rejects keeps the bank. */
  loadBank(data) {
    this.reload(dspk(PROFILE_DESCRIPTORS["sb16-cqm"].id, [[32, data]]));
  }
  presets() {
    return this.list.map((p) => ({ ...p }));
  }
  maxVoices() {
    return this.voiceLimit;
  }
  voices() {
    return this.closed ? 0 : this.w.profile_voices();
  }
  // -1: not exposed by the chip API
  message(status, data1, data2) {
    if (this.closed) throw new Error("Profile is closed");
    if (this.w.profile_message(status, data1, data2) !== 1) this.dropped++;
  }
  /** One SysEx message, F0 through F7, of length bytes at offset in bytes; the core applies it or deliberately ignores
   *  it (profile_sysex 1), and resets on the GM, GM2, GS and XG resets itself; 0 (malformed, or no room) counts in
   *  dropped. Allocates nothing once the memory stopped growing. */
  sysex(bytes, offset = 0, length = bytes.length - offset) {
    if (this.closed) throw new Error("Profile is closed");
    if (!Number.isSafeInteger(length) || length < 2 || length > PROFILE_SYSEX_MAX || offset < 0 || offset + length > bytes.length) throw new RangeError("SysEx message length out of range");
    const at = this.w.profile_sysex_buffer() >>> 0;
    if (!this.heap || this.heap.buffer !== this.w.memory.buffer) this.heap = new Uint8Array(this.w.memory.buffer);
    const heap = this.heap;
    if (!at || at + length > heap.length) throw new Error("Native synth returned an invalid SysEx buffer");
    for (let i = 0; i < length; i++) heap[at + i] = bytes[offset + i];
    if (this.w.profile_sysex(length) !== 1) this.dropped++;
  }
  setPreset(channel, bank, program) {
    if (!this.list.some((p) => p.bank === bank && p.program === program) || bank === 128 && channel !== 9) return false;
    if (bank !== 128) {
      this.message(176 | channel, 0, bank);
      this.message(176 | channel, 32, 0);
    }
    this.message(192 | channel, program, 0);
    return true;
  }
  pull = (l, r, n) => {
    const ptr = this.w.profile_render(n) >>> 0, mem = this.w.memory.buffer;
    if (!ptr || ptr % 4 || ptr + n * 8 > mem.byteLength) throw new Error("Native synth returned invalid PCM pointer");
    if (!this.view || this.view.buffer !== mem || this.view.byteOffset !== ptr || this.view.length < n * 2) this.view = new Float32Array(mem, ptr, Math.min(256, (mem.byteLength - ptr) / 4));
    const v = this.view;
    for (let i = 0; i < n; i++) {
      l[i] = v[i];
      r[i] = v[n + i];
    }
  };
  render(left, right, at, n) {
    if (this.closed) throw new Error("Profile is closed");
    this.clock.render(left, right, at, n, this.pull);
  }
  close() {
    if (!this.closed) {
      this.closed = true;
      this.w.profile_close();
    }
  }
};

// src/fm-banks.ts
var FM_BANK_NAMES = Object.freeze([
  "AIL (The Fat Man 2op set, default AIL)",
  "Bisqwit (selection of 4op and 2op)",
  "HMI (Descent, Asterix)",
  "HMI (Descent:: Int) :NON-GM:",
  "HMI (Descent:: Ham) :NON-GM:",
  "HMI (Descent:: Rick) :NON-GM:",
  "HMI (Descent 2) :NON-GM:",
  "HMI (Normality)",
  "HMI (Shattered Steel)",
  "HMI (Theme Park)",
  "HMI (MegaPatch by LoudMouth)",
  "HMI (MegaPatch - Aces of the Deep)",
  "HMI (MegaPatch - Earthsiege)",
  "HMI (Anvil of Dawn)",
  "DMX (Bobby Prince v2)",
  "DMX (Cygnus Studios, default DMX)",
  "DMX (Bobby Prince v1)",
  "AIL (Discworld, Grandest Fleet, etc.)",
  "AIL (Warcraft 2)",
  "AIL (Syndicate) :MT-32:",
  "AIL (Guilty, Orion Conspiracy, TNSFC ::4op)",
  "AIL (Magic Carpet 2) :MT-32:",
  "AIL (Eric Heberling - Nemesis)",
  "AIL (Jagged Alliance) :MT-32:",
  "AIL (When Two Worlds War) :MT-32: :MISS-INS:",
  "AIL (Bards Tale Construction) :MT-32: :MISS-INS:",
  "AIL (Return to Zork) :MT-32:",
  "AIL (Theme Hospital)",
  "AIL (MegaPatch - National Hockey League PA)",
  "AIL (Inherit The Earth) :MT-32:",
  "AIL (Inherit The Earth, file two) :MT-32:",
  "AIL (Little Big Adventure) :4op:",
  "AIL (Heroes of Might and Magic II) :MT-32:",
  "AIL (Eric Heberling - Death Gate)",
  "AIL (FIFA International Soccer)",
  "AIL (Starship Invasion)",
  "AIL (Super Street Fighter 2 :4op:)",
  "AIL (Lords of the Realm) :MISS-INS:",
  "AIL (SimFarm, SimHealth) :4op:",
  "AIL (SimFarm, Settlers, Serf City)",
  "AIL (Caesar 2) :p4op: :MISS-INS:",
  "AIL (Syndicate Wars) :MT-32:",
  "AIL (MegaPatch mod by Probe Ent.)",
  "AIL (Warcraft) :NON-GM:",
  "AIL (Terra Nova Strike Force Centuri) :p4op:",
  "AIL (System Shock) :p4op:",
  "AIL (Eric Heberling - Advanced Civilization)",
  "AIL (Battle Chess 4000) :MT-32:",
  "AIL (Ultimate Soccer Manager :p4op:)",
  "AIL (Air Bucks, Blue And The Gray, etc) :MT-32:",
  "AIL (Ultima Underworld 2) :MT-32:",
  "AIL (FatMan MT32) :MT-32:",
  "AIL (High Seas Trader) :MISS-INS:",
  "AIL (Master of Magic) :4op:",
  "AIL (Master of Magic) :4op: orchestral drums",
  "SB (Action Soccer)",
  "SB (3d Cyberpuck :: melodic only)",
  "SB (Simon the Sorcerer) :MT-32:",
  "WOPL (The Fat Man 2op set; Win9x)",
  "WOPL (The Fat Man 4op set)",
  "OP3 (JungleVision 2op set :: melodic only)",
  "OP3 (Wallace 2op set, Nitemare 3D :: melodic only)",
  "TMB (Duke Nukem 3D)",
  "TMB (Shadow Warrior)",
  "DMX (Scott Host)",
  "SB (Modded GMOPL by Wohlstand)",
  "SB (Jamie O'Connell's bank)",
  "TMB (Apogee Sound System Default bank) :broken drums:",
  "WOPL (4op bank by James Alan Nguyen and Wohlstand)",
  "TMB (MegaPatch - Blood)",
  "TMB (Rise of the Triad)",
  "TMB (Nam)",
  "WOPL (DMXOPL3 bank by Sneakernets)",
  "EA (Cartooners)",
  "WOPL (Apogee IMF 90-ish)",
  "AIL (The Lost Vikings) :NON-GM:",
  "DMX (Strife)",
  "WOPL (MS-AdLib, Windows 3.x)",
  "AIL (Monopoly Deluxe)"
]);

// src/types.ts
var OP = {
  noteOn: 0,
  noteOff: 1,
  controlChange: 2,
  programChange: 3,
  pitchBend: 4,
  channelPressure: 5,
  polyPressure: 6,
  preset: 7,
  reset: 8,
  sysex: 9
};
var OP_COUNT = 10;
var SYSEX_MAX = 65536;
var OPERAND_MAX = 16383;
var MAX_SONG_BYTES = 16 * 1024 * 1024;
var MAX_SOUNDFONT_BYTES = 256 * 1024 * 1024;
var MAX_BANK_BYTES = 8 * 1024 * 1024;
var FM_BANKS = 79;
var MAX_CHIPS = 8;
function integer(value, min, max, label) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${label} must be an integer in [${min}, ${max}]`);
  }
  return value;
}
function finite(value, min, max, label) {
  if (!Number.isFinite(value) || value < min || value > max) throw new RangeError(`Invalid ${label}`);
  return value;
}
function normalizeOptions(options = {}) {
  return {
    sampleRate: integer(options.sampleRate ?? 48e3, 8e3, 192e3, "sampleRate"),
    maxVoices: integer(options.maxVoices ?? 256, 1, 4096, "maxVoices"),
    engine: engineKind(options.engine ?? "soundfont"),
    chips: integer(options.chips ?? 2, 1, MAX_CHIPS, "chips"),
    fmBank: integer(options.fmBank ?? 0, 0, FM_BANKS - 1, "fmBank")
  };
}
function engineKind(kind) {
  if (kind !== "fm" && kind !== "fluidsynth" && !isSynthProfile(kind)) throw new RangeError("Unknown synthesizer engine");
  return kind;
}
function isSysEx(bytes, offset = 0, length = bytes.length - offset) {
  if (!Number.isSafeInteger(length) || length < 2 || length > SYSEX_MAX || bytes[offset] !== 240 || bytes[offset + length - 1] !== 247) return false;
  for (let i = offset + 1; i < offset + length - 1; i++) {
    const b = bytes[i];
    if (!Number.isInteger(b) || b < 0 || b > 127) return false;
  }
  return true;
}
function inputBytes(data, max, label) {
  if (!(data instanceof Uint8Array) && !(data instanceof ArrayBuffer)) throw new TypeError(`${label} must be a Uint8Array or ArrayBuffer`);
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  integer(bytes.byteLength, 1, max, label);
  return bytes;
}

// src/parser.ts
var MIDI_RESET = 255;
function packMessage(status, data1 = 0, data2 = 0) {
  return (status | data1 << 8 | data2 << 16) >>> 0;
}
function dataBytes(status) {
  const kind = status & 240;
  return kind === 192 || kind === 208 ? 1 : 2;
}
var RESETS = [
  [126, -1, 9, 1],
  [126, -1, 9, 3],
  [65, -1, 66, 18, 64, 0, 127, 0, 65],
  [67, -1, 76, 0, 0, 126, 0]
];
function matchesReset(bytes, offset, length) {
  next: for (const known of RESETS) {
    if (known.length !== length) continue;
    for (let i = 0; i < length; i++) if (known[i] >= 0 && known[i] !== bytes[offset + i]) continue next;
    return true;
  }
  return false;
}
function isReset(bytes) {
  return matchesReset(bytes, 0, bytes.length);
}
function isResetMessage(bytes, offset, length) {
  return length >= 2 && bytes[offset] === 240 && bytes[offset + length - 1] === 247 && matchesReset(bytes, offset + 1, length - 2);
}
function masterVolume(bytes, offset, length) {
  if (length !== 8 || bytes[offset] !== 240 || bytes[offset + 1] !== 127 || bytes[offset + 3] !== 4 || bytes[offset + 4] !== 1 || bytes[offset + 7] !== 247) return -1;
  return bytes[offset + 5] | bytes[offset + 6] << 7;
}
var MidiParser = class {
  constructor(message, sysex = () => void 0) {
    this.message = message;
    this.sysex = sysex;
  }
  status = 0;
  data = [0, 0];
  have = 0;
  skip = 0;
  sysexBytes = null;
  /** The system exclusive message in progress has outgrown SYSEX_MAX and is dropped at its end. */
  overflow = false;
  /** Takes byte, which arrived at time. */
  feed(byte, time) {
    if (byte >= 248) {
      this.message(time, byte, 0, 0);
      return;
    }
    if (byte & 128) {
      if (this.sysexBytes) {
        const bytes = this.sysexBytes, whole = !this.overflow;
        this.sysexBytes = null;
        this.overflow = false;
        if (byte === 247) {
          if (whole) this.sysex(time, Uint8Array.from(bytes));
          return;
        }
      }
      this.have = 0;
      this.skip = 0;
      if (byte < 240) {
        this.status = byte;
        return;
      }
      this.status = 0;
      if (byte === 240) {
        this.sysexBytes = [];
        this.overflow = false;
      } else if (byte === 241 || byte === 243) this.skip = 1;
      else if (byte === 242) this.skip = 2;
      return;
    }
    if (this.sysexBytes) {
      if (this.sysexBytes.length < SYSEX_MAX - 2) this.sysexBytes.push(byte);
      else this.overflow = true;
      return;
    }
    if (this.skip) {
      this.skip--;
      return;
    }
    if (!this.status) return;
    this.data[this.have++] = byte;
    const needed = dataBytes(this.status);
    if (this.have === needed) {
      this.have = 0;
      this.message(time, this.status, this.data[0], needed === 2 ? this.data[1] : 0);
    }
  }
  /** Ends a message in progress as another status byte would, without one: a system exclusive message is dropped and
   *  the running status ends. A Standard MIDI File track uses it when a channel event interrupts a divided SysEx. */
  cancel() {
    this.sysexBytes = null;
    this.overflow = false;
    this.status = 0;
    this.have = 0;
    this.skip = 0;
  }
};

// src/midifile.ts
var SYSEX_STATUS = 240;
var MAX_FILE_SYSEX = 65536;
var Reader = class {
  constructor(bytes, at, end, label) {
    this.bytes = bytes;
    this.at = at;
    this.end = end;
    this.label = label;
  }
  need(n) {
    if (this.at + n > this.end) throw new Error(`Truncated ${this.label}`);
  }
  u8() {
    this.need(1);
    return this.bytes[this.at++];
  }
  u16be() {
    this.need(2);
    const v = this.bytes[this.at] << 8 | this.bytes[this.at + 1];
    this.at += 2;
    return v;
  }
  u16le() {
    this.need(2);
    const v = this.bytes[this.at] | this.bytes[this.at + 1] << 8;
    this.at += 2;
    return v;
  }
  u32be() {
    this.need(4);
    const v = (this.bytes[this.at] << 24 | this.bytes[this.at + 1] << 16 | this.bytes[this.at + 2] << 8 | this.bytes[this.at + 3]) >>> 0;
    this.at += 4;
    return v;
  }
  /** A variable-length quantity of at most four bytes (Standard MIDI Files 1.0). */
  vlq() {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const byte = this.u8();
      value = value * 128 + (byte & 127);
      if (!(byte & 128)) return value;
    }
    throw new Error(`Malformed ${this.label}: variable-length quantity over four bytes`);
  }
  text(n) {
    this.need(n);
    let s = "";
    for (let i = 0; i < n; i++) s += String.fromCharCode(this.bytes[this.at + i]);
    this.at += n;
    return s;
  }
};
function metaText(reader, size) {
  const length = Math.min(size, 2048);
  const raw = reader.text(length).split(String.fromCharCode(0))[0];
  reader.at += size - length;
  if (Array.from(raw).some((char) => char.charCodeAt(0) > 127)) {
    const encoded = Array.from(raw, (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
    try {
      return decodeURIComponent(encoded).trim();
    } catch {
    }
  }
  return raw.trim();
}
var ascii = (bytes, at, text2) => text2.split("").every((c, i) => bytes[at + i] === c.charCodeAt(0));
function parseSong(bytes) {
  if (ascii(bytes, 0, "MThd")) return parseSmf(bytes);
  if (ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "RMID")) return parseSmf(rmiData(bytes));
  if (ascii(bytes, 0, "MUS")) return parseMus(bytes);
  throw new Error("Unsupported file format: expected a MIDI (MThd), RMI (RIFF RMID) or MUS header");
}
function rmiData(bytes) {
  const r = new Reader(bytes, 12, bytes.length, "RMI file");
  while (r.at + 8 <= r.end) {
    const id = r.text(4), size = r.u16le() + r.u16le() * 65536;
    r.need(size);
    if (id === "data") return bytes.subarray(r.at, r.at + size);
    r.at += size + (size & 1);
  }
  throw new Error("Malformed RMI file: no data chunk");
}
function parseSmf(bytes) {
  const r = new Reader(bytes, 0, bytes.length, "MIDI header");
  r.at = 4;
  const headerLength = r.u32be();
  if (headerLength < 6) throw new Error("Malformed MIDI header");
  const format = r.u16be(), tracks = r.u16be(), division = r.u16be();
  if (format > 1) throw new Error(`Unsupported MIDI format ${format}: formats 0 and 1 play`);
  if (!tracks) throw new Error("Malformed MIDI header: no tracks");
  let secondsPerTick;
  if (division & 32768) {
    const fps = 256 - (division >> 8), perFrame = division & 255;
    if (![24, 25, 29, 30].includes(fps) || !perFrame) throw new Error("Malformed MIDI header: SMPTE division");
    const rate = (fps === 29 ? 29.97 : fps) * perFrame;
    secondsPerTick = () => 1 / rate;
  } else {
    if (!division) throw new Error("Malformed MIDI header: zero ticks per quarter note");
    secondsPerTick = (tempo2) => tempo2 / 1e6 / division;
  }
  r.at = 8 + headerLength;
  const metadata = { format, trackCount: tracks };
  const entries = [];
  let sysexCount = 0;
  let title = "", endTick = 0, track = 0, order = 0;
  while (track < tracks && r.at + 8 <= bytes.length) {
    const id = r.text(4), length = r.u32be();
    if (id !== "MTrk") {
      r.need(length);
      r.at += length;
      continue;
    }
    const t = new Reader(bytes, r.at, Math.min(bytes.length, r.at + length), "MIDI track");
    r.at = t.end;
    let tick = 0, status = 0;
    const sysex2 = (at, data) => {
      if (++sysexCount > MAX_FILE_SYSEX) throw new RangeError(`MIDI file holds more than ${MAX_FILE_SYSEX} system exclusive messages`);
      entries.push({ tick: at, track, order: order++, tempo: 0, message: isReset(data.subarray(1, data.length - 1)) ? MIDI_RESET : SYSEX_STATUS, data });
    };
    const escape = new MidiParser((at, s, d1, d2) => {
      if (s === 255) entries.push({ tick: at, track, order: order++, tempo: 0, message: MIDI_RESET });
      else if (s < 240) entries.push({ tick: at, track, order: order++, tempo: 0, message: packMessage(s, d1, d2) });
    }, (at, inner) => {
      const data = new Uint8Array(inner.length + 2);
      data[0] = 240;
      data.set(inner, 1);
      data[inner.length + 1] = 247;
      sysex2(at, data);
    });
    let open = null, openTick = 0, overflow = false;
    const close = () => {
      if (open && !overflow) {
        open.push(247);
        sysex2(openTick, Uint8Array.from(open));
      }
      open = null;
      overflow = false;
    };
    const packet = (from, end, escaped) => {
      let i = from;
      for (; open && i < end; i++) {
        const b = t.bytes[i];
        if (b >= 248) {
          if (b === 255) entries.push({ tick, track, order: order++, tempo: 0, message: MIDI_RESET });
          continue;
        }
        if (b === 247) {
          open.push(247);
          if (!overflow) sysex2(tick, Uint8Array.from(open));
          open = null;
          overflow = false;
          i++;
          break;
        }
        if (b & 128) {
          open = null;
          overflow = false;
          break;
        }
        if (open.length < SYSEX_MAX - 1) open.push(b);
        else overflow = true;
      }
      if (open) openTick = tick;
      else if (escaped || i < end) for (; i < end; i++) escape.feed(t.bytes[i], tick);
    };
    while (t.at < t.end) {
      tick += t.vlq();
      let byte = t.u8();
      if (byte === 255) {
        const type = t.u8();
        if (type === 47 && t.at + 2 === t.end && t.bytes[t.at] === 255 && t.bytes[t.at + 1] === 0) break;
        const size = t.vlq();
        t.need(size);
        if (type === 47) {
          t.at += size;
          break;
        }
        if (type === 81 && size === 3) {
          const tempo2 = t.u8() << 16 | t.u8() << 8 | t.u8();
          if (tick === 0 && tempo2) metadata.initialBpm = 6e7 / tempo2;
          if (tempo2) entries.push({ tick, track, order: order++, tempo: tempo2, message: 0 });
        } else if (type === 3 && track === 0 && !title) title = metaText(t, size);
        else if (type === 2 && !metadata.copyright) metadata.copyright = metaText(t, size);
        else if (type === 1 && !metadata.text) metadata.text = metaText(t, size);
        else if (type === 88 && tick === 0 && size === 4) {
          const numerator = t.u8(), exponent = t.u8();
          if (numerator && exponent < 16) metadata.timeSignature = `${numerator}/${2 ** exponent}`;
          t.at += 2;
        } else t.at += size;
        continue;
      }
      if (byte === 240 || byte === 247) {
        const size = t.vlq();
        t.need(size);
        if (byte === 240) {
          close();
          escape.cancel();
          open = [240];
        }
        packet(t.at, t.at + size, !open);
        t.at += size;
        continue;
      }
      if (byte & 128) {
        if (byte >= 240) throw new Error(`Malformed MIDI track: status ${byte.toString(16)}h`);
        status = byte;
        byte = t.u8();
      } else if (!status) throw new Error("Malformed MIDI track: data byte without a status");
      close();
      escape.cancel();
      const data2 = dataBytes(status) === 2 ? t.u8() & 127 : 0;
      entries.push({ tick, track, order: order++, tempo: 0, message: packMessage(status, byte & 127, data2) });
    }
    close();
    endTick = Math.max(endTick, tick);
    track++;
  }
  if (!track) throw new Error("Malformed MIDI file: no MTrk chunk");
  entries.sort((a, b) => a.tick - b.tick || a.track - b.track || a.order - b.order);
  const times = [], messages = [], sysex = /* @__PURE__ */ new Map();
  let tempo = 5e5, lastTick = 0, seconds = 0;
  for (const entry of entries) {
    seconds += (entry.tick - lastTick) * secondsPerTick(tempo);
    lastTick = entry.tick;
    if (entry.tempo) tempo = entry.tempo;
    else {
      if (entry.data) sysex.set(messages.length, entry.data);
      times.push(seconds);
      messages.push(entry.message);
    }
  }
  const duration = seconds + Math.max(0, endTick - lastTick) * secondsPerTick(tempo);
  return { title, duration, metadata, times: Float64Array.from(times), messages: Uint32Array.from(messages), sysex };
}
var MUS_CONTROLLERS = [0, 0, 1, 7, 10, 11, 91, 93, 64, 67];
var MUS_SYSTEM = { 10: 120, 11: 123, 12: 126, 13: 127, 14: 121 };
var MUS_RATE = 140;
function parseMus(bytes) {
  const h = new Reader(bytes, 4, bytes.length, "MUS header");
  const length = h.u16le(), start = h.u16le();
  const r = new Reader(bytes, start, Math.min(bytes.length, start + length), "MUS score");
  const velocity = Array.from({ length: 16 }, () => 127);
  const times = [], messages = [];
  let tick = 0;
  for (; ; ) {
    const event = r.u8(), kind = event >> 4 & 7, mus = event & 15;
    const channel = mus === 15 ? 9 : mus >= 9 ? mus + 1 : mus;
    const push = (status, d1 = 0, d2 = 0) => {
      times.push(tick / MUS_RATE);
      messages.push(packMessage(status | channel, d1, d2));
    };
    if (kind === 6) break;
    switch (kind) {
      case 0:
        push(128, r.u8() & 127);
        break;
      case 1: {
        const note = r.u8();
        if (note & 128) velocity[channel] = r.u8() & 127;
        push(144, note & 127, velocity[channel]);
        break;
      }
      case 2: {
        const bend2 = r.u8() * 64;
        push(224, bend2 & 127, bend2 >> 7);
        break;
      }
      case 3: {
        const mode = MUS_SYSTEM[r.u8()];
        if (mode !== void 0) push(176, mode, 0);
        break;
      }
      case 4: {
        const controller = r.u8(), value = Math.min(127, r.u8());
        if (controller === 0) push(192, value);
        else if (controller < MUS_CONTROLLERS.length) push(176, MUS_CONTROLLERS[controller], value);
        break;
      }
      case 5:
        break;
      default:
        throw new Error(`Malformed MUS score: event type ${kind}`);
    }
    if (event & 128) tick += r.vlq();
  }
  return { title: "", duration: tick / MUS_RATE, times: Float64Array.from(times), messages: Uint32Array.from(messages), sysex: /* @__PURE__ */ new Map() };
}

// src/amp.ts
var MAX_TIME = 32;
function ampEnvelope(envelope) {
  const field = (key, min, max, fallback) => {
    const value = envelope[key] ?? fallback;
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new RangeError(`amp ${key} must be a number in [${min}, ${max}]`);
    return value;
  };
  return {
    attack: field("attack", 0, MAX_TIME),
    decay: field("decay", 0, MAX_TIME),
    sustain: field("sustain", 0, 1),
    release: field("release", 0, MAX_TIME),
    attackCurve: field("attackCurve", -1, 1, 0),
    decayCurve: field("decayCurve", -1, 1, 0),
    releaseCurve: field("releaseCurve", -1, 1, 0)
  };
}
function bend(t, curve) {
  const k = curve * 8;
  return Math.abs(k) < 1e-4 ? t : (1 - Math.exp(-k * t)) / (1 - Math.exp(-k));
}
var NoteGate = class {
  down = new Uint8Array(16 * 128);
  held = new Uint8Array(16 * 128);
  pedal = new Uint8Array(16);
  count = 0;
  get open() {
    return this.count > 0;
  }
  /** Status byte and data bytes of a channel message; MIDI_RESET (0xff) and anything else are ignored by the caller. */
  message(status, data1, data2) {
    const kind = status & 240, channel = status & 15, key = channel << 7 | data1 & 127;
    if (kind === 144 && data2 > 0) {
      if (!this.down[key] && !this.held[key]) this.count++;
      this.down[key] = 1;
      this.held[key] = 0;
    } else if (kind === 128 || kind === 144) {
      if (!this.down[key]) return;
      this.down[key] = 0;
      if (this.pedal[channel]) this.held[key] = 1;
      else this.count--;
    } else if (kind === 176 && data1 === 64) {
      this.pedal[channel] = data2 >= 64 ? 1 : 0;
      if (!this.pedal[channel]) this.release(channel, this.held);
    } else if (kind === 176 && data1 === 123 && this.pedal[channel]) {
      for (let key2 = channel << 7; key2 < channel + 1 << 7; key2++) if (this.down[key2]) {
        this.down[key2] = 0;
        this.held[key2] = 1;
      }
    } else if (kind === 176 && (data1 === 120 || data1 === 123)) {
      this.release(channel, this.down);
      this.release(channel, this.held);
    }
  }
  release(channel, notes) {
    for (let key = channel << 7; key < channel + 1 << 7; key++) if (notes[key]) {
      notes[key] = 0;
      this.count--;
    }
  }
  /** Every note ends and every pedal lifts: a reset, a stop, a seek. */
  clear() {
    this.down.fill(0);
    this.held.fill(0);
    this.pedal.fill(0);
    this.count = 0;
  }
};
var AmpStage = class {
  /** open: whether notes sound already, so an amp switched on mid-song starts at the sustain level, not a fade-in. */
  constructor(envelope, sampleRate2, gate = false) {
    this.sampleRate = sampleRate2;
    this.gate = gate;
    this.envelope = envelope;
    this.stage = gate ? "sustain" : "idle";
    this.level = gate ? envelope.sustain : 0;
  }
  stage;
  /** Frames into the stage: counted, not summed in seconds, so a stage ends on its exact frame. */
  frames = 0;
  from = 0;
  level;
  /** The ADSR; a new one keeps the stage and level reached. */
  envelope;
  /** Multiplies frames at..at+n of left and right by the level; open is the gate for these frames. */
  apply(open, left, right, at, n) {
    if (open !== this.gate) {
      this.gate = open;
      this.stage = open ? "attack" : "release";
      this.from = this.level;
      this.frames = 0;
    }
    for (let i = at; i < at + n; i++) {
      const level = this.next();
      left[i] *= level;
      right[i] *= level;
    }
  }
  next() {
    const e = this.envelope, time = this.frames / this.sampleRate;
    if (this.stage === "attack") {
      if (time < e.attack) {
        this.frames++;
        return this.level = this.from + (1 - this.from) * bend(time / e.attack, e.attackCurve);
      }
      this.stage = "decay";
      this.frames = 0;
      return this.next();
    }
    if (this.stage === "decay") {
      if (time < e.decay) {
        this.frames++;
        return this.level = 1 + (e.sustain - 1) * bend(time / e.decay, e.decayCurve);
      }
      this.stage = "sustain";
    }
    if (this.stage === "sustain") return this.level = e.sustain;
    if (this.stage === "release") {
      if (time < e.release && this.from > 0) {
        this.frames++;
        return this.level = this.from * (1 - bend(time / e.release, e.releaseCurve));
      }
      this.stage = "idle";
    }
    return this.level = 0;
  }
};

// src/voices.ts
var SYNTH_IMPORTS = { env: { emscripten_notify_memory_growth: () => void 0 } };
var RENDER_BLOCK = 128;
var SOUNDFONT_ENGINE = "TinySoundFont 0.9";
var FM_ENGINE = "libADLMIDI 1.6.2, Nuked OPL3";
var DRUMS = 9;
var PlanarOutput = class {
  constructor(memory, out) {
    this.memory = memory;
    this.out = out;
    this.view = new Float32Array(memory.buffer, out, RENDER_BLOCK * 2);
  }
  view;
  copy(left, right, at, n, gain) {
    if (this.view.buffer !== this.memory.buffer) this.view = new Float32Array(this.memory.buffer, this.out, RENDER_BLOCK * 2);
    const view = this.view;
    for (let i = 0; i < n; i++) {
      left[at + i] = view[i] * gain;
      right[at + i] = view[n + i] * gain;
    }
  }
};
function text(memory, at, max) {
  const heap = new Uint8Array(memory.buffer);
  let value = "";
  for (let p = at; heap[p] && value.length < max; p++) value += String.fromCharCode(heap[p]);
  return value;
}
var HeapWriter = class {
  constructor(memory) {
    this.memory = memory;
    this.heap = new Uint8Array(memory.buffer);
  }
  heap;
  write(at, bytes, offset, length) {
    if (this.heap.buffer !== this.memory.buffer) this.heap = new Uint8Array(this.memory.buffer);
    if (!at || at + length > this.heap.length) throw new Error("The synthesizer returned an invalid SysEx buffer");
    const heap = this.heap;
    for (let i = 0; i < length; i++) heap[at + i] = bytes[offset + i];
  }
};
function soundFontVersion(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const id = (at) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.byteLength < 12 || id(0) !== "RIFF" || id(8) !== "sfbk") return 0;
  for (let at = 12; at + 8 <= bytes.byteLength; at += 8 + view.getUint32(at + 4, true) + (view.getUint32(at + 4, true) & 1)) {
    if (id(at) !== "LIST" || at + 12 > bytes.byteLength || id(at + 8) !== "INFO") continue;
    const end = Math.min(bytes.byteLength, at + 8 + view.getUint32(at + 4, true));
    for (let sub = at + 12; sub + 8 <= end; sub += 8 + view.getUint32(sub + 4, true) + (view.getUint32(sub + 4, true) & 1)) {
      if (id(sub) === "ifil" && sub + 10 <= end) return view.getUint16(sub + 8, true);
    }
  }
  return 0;
}
var Sf2Voices = class {
  /** sf3: whether the engine decodes SF3's Ogg Vorbis samples. A base parameter, because the constructor loads the
   *  first SoundFont before a subclass's fields exist. */
  constructor(instance, soundfont, options, gainDb, sf3 = false) {
    this.options = options;
    this.gainDb = gainDb;
    this.sf3 = sf3;
    this.wasm = instance.exports;
    this.wasm._initialize?.();
    this.output = new PlanarOutput(this.wasm.memory, this.wasm.synth_render(0));
    this.load(soundfont);
  }
  wasm;
  output;
  list = [];
  /** Replaces the SoundFont; a rejected one leaves the loaded SoundFont in place (synth_load parses it first). */
  load(data) {
    const w = this.wasm, bytes = inputBytes(data, MAX_SOUNDFONT_BYTES, "SoundFont length");
    if (!this.sf3 && soundFontVersion(bytes) === 3) throw new Error("SF3 SoundFonts play on FluidSynth only");
    const at = w.synth_buffer(bytes.byteLength);
    if (!at) throw new Error("SoundFont buffer allocation failed");
    new Uint8Array(w.memory.buffer, at, bytes.byteLength).set(bytes);
    if (!w.synth_load(at, bytes.byteLength, this.options.sampleRate, this.gainDb, this.options.maxVoices)) throw new Error("Invalid SoundFont: not an SF2 file, or out of memory");
    const presets = [];
    for (let i = 0, count = w.synth_preset_count(); i < count; i++) {
      presets.push({ bank: w.synth_preset_bank(i), program: w.synth_preset_program(i), name: text(w.memory, w.synth_preset_name(i), 20).trim() });
    }
    this.list = presets.sort((a, b) => a.bank - b.bank || a.program - b.program);
  }
  presets() {
    return this.list.map((p) => ({ ...p }));
  }
  maxVoices() {
    return this.options.maxVoices;
  }
  setPreset(channel, bank, program) {
    return this.wasm.synth_set_preset(channel, bank, program) === 1;
  }
  voices() {
    return this.wasm.synth_voices();
  }
};
var SoundFontVoices = class extends Sf2Voices {
  kind = "soundfont";
  name = SOUNDFONT_ENGINE;
  master = 1;
  constructor(instance, font, options) {
    super(instance, font, options, SOUNDFONT_GAIN_DB);
  }
  message(status, data1, data2) {
    if (status === MIDI_RESET) this.master = 1;
    this.wasm.synth_message(status, data1, data2);
  }
  /** TinySoundFont has no SysEx: the resets act as FFh, and GM Master Volume (F0 7F <device> 04 01 <lsb> <msb> F7)
   *  scales the output at once, on the curve that TinySoundFont gives channel volume (tsf.h: the cube of the 14-bit
   *  level over 16383), so master volume v sounds as channel volume v would. Other messages are ignored. */
  sysex(bytes, offset, length) {
    if (isResetMessage(bytes, offset, length)) {
      this.message(MIDI_RESET, 0, 0);
      return;
    }
    const level = masterVolume(bytes, offset, length);
    if (level >= 0) this.master = (level / 16383) ** 3;
  }
  render(left, right, at, n) {
    if (!this.wasm.synth_voices()) {
      left.fill(0, at, at + n);
      right.fill(0, at, at + n);
      return;
    }
    this.wasm.synth_render(n);
    this.output.copy(left, right, at, n, this.master);
  }
  close() {
  }
};
var FluidSynthVoices = class extends Sf2Voices {
  kind = "fluidsynth";
  name = "FluidSynth 2.6.3";
  heap;
  sysexAt;
  master = 1;
  constructor(instance, font, options) {
    if (options.sampleRate > 96e3) throw new RangeError("FluidSynth supports sample rates from 8000 to 96000 Hz");
    super(instance, font, options, -14, true);
    this.heap = new HeapWriter(this.wasm.memory);
    this.sysexAt = this.wasm.synth_sysex_buffer() >>> 0;
  }
  message(status, data1, data2) {
    if (status === MIDI_RESET) this.master = 1;
    this.wasm.synth_message(status, data1, data2);
  }
  sysex(bytes, offset, length) {
    const level = masterVolume(bytes, offset, length);
    if (level >= 0) {
      this.master = level / 16383;
      return;
    }
    this.heap.write(this.sysexAt, bytes, offset, length);
    this.wasm.synth_sysex(length);
    if (isResetMessage(bytes, offset, length)) this.message(MIDI_RESET, 0, 0);
  }
  render(left, right, at, n) {
    this.wasm.synth_render(n);
    this.output.copy(left, right, at, n, this.master);
  }
  silence() {
    this.wasm.synth_silence();
  }
  close() {
    this.wasm.synth_close();
  }
};
var SOUNDFONT_GAIN_DB = -6;
var FM_GAIN = 2.5;
var FmVoices = class {
  kind;
  name;
  wasm;
  output;
  heap;
  sysexAt;
  names = [];
  current;
  constructor(instance, options, kind = "fm") {
    this.kind = kind;
    this.name = kind === "sb16-opl3" ? "Sound Blaster 16 (Yamaha OPL3)" : FM_ENGINE;
    this.wasm = instance.exports;
    this.wasm._initialize?.();
    if (!this.wasm.fm_init(options.sampleRate, kind === "sb16-opl3" ? 1 : options.chips, options.fmBank)) throw new Error("The FM synthesizer rejected its settings");
    this.output = new PlanarOutput(this.wasm.memory, this.wasm.fm_render(0));
    this.heap = new HeapWriter(this.wasm.memory);
    this.sysexAt = this.wasm.fm_sysex_buffer() >>> 0;
    for (let i = 0, count = this.wasm.fm_bank_count(); i < count; i++) this.names.push(text(this.wasm.memory, this.wasm.fm_bank_name(i), 120));
    this.current = options.fmBank;
  }
  info() {
    return { banks: [...this.names], bank: this.current, chips: this.wasm.fm_chips() };
  }
  /** Selects embedded bank (banks.ini's number); every voice ends. */
  setBank(bank) {
    integer(bank, 0, this.names.length - 1, "FM bank");
    if (!this.wasm.fm_set_bank(bank)) throw new Error(`The FM synthesizer rejected bank ${bank}`);
    this.current = bank;
  }
  /** Replaces the instruments with a WOPL bank file; a rejected file keeps the instruments. Every voice ends. */
  loadBank(data) {
    const w = this.wasm, bytes = inputBytes(data, MAX_BANK_BYTES, "bank length");
    const at = w.fm_buffer(bytes.byteLength);
    if (!at) throw new Error("Bank buffer allocation failed");
    new Uint8Array(w.memory.buffer, at, bytes.byteLength).set(bytes);
    if (!w.fm_load_bank(at, bytes.byteLength)) throw new Error("Invalid FM bank: not a WOPL file");
    this.current = -1;
  }
  /** The General MIDI programs on bank 0 and the percussion of channel 10 as bank 128. */
  presets() {
    return [...GM_PROGRAMS.map((name, program) => ({ bank: 0, program, name })), { bank: 128, program: 0, name: "Percussion" }];
  }
  maxVoices() {
    return this.wasm.fm_chips() * 18;
  }
  /** VERIFIED: FFh's libADLMIDI reset (adl_rt_resetState, adlmidi_midiplay.cpp) resets the controllers but keeps each channel's bank and program, so
   *  the General MIDI state's bank 0, program 1 follows it here. */
  message(status, data1, data2) {
    this.wasm.fm_message(status, data1, data2);
    if (status !== MIDI_RESET) return;
    for (let channel = 0; channel < 16; channel++) {
      this.wasm.fm_message(176 | channel, 0, 0);
      this.wasm.fm_message(176 | channel, 32, 0);
      this.wasm.fm_message(192 | channel, 0, 0);
    }
  }
  /** libADLMIDI's realTime_SysEx receives the message (fm.cpp fm_sysex): GM System On and Off, the GS reset and its
   *  rhythm part assignment, XG System On, GM Master Volume. A reset first resets as FFh does, since libADLMIDI's own
   *  keeps the voices sounding and each channel's bank and program. */
  sysex(bytes, offset, length) {
    if (isResetMessage(bytes, offset, length)) this.message(MIDI_RESET, 0, 0);
    this.heap.write(this.sysexAt, bytes, offset, length);
    if (!this.wasm.fm_sysex(length)) throw new Error("The FM synthesizer rejected a SysEx message");
  }
  /** Bank 128 is the percussion, which plays on channel 10 only; other banks go out as bank select and program. */
  setPreset(channel, bank, program) {
    if (bank === 128) {
      if (channel !== DRUMS) return false;
      this.wasm.fm_message(192 | channel, program, 0);
      return true;
    }
    if (bank !== 0) return false;
    this.wasm.fm_message(176 | channel, 0, 0);
    this.wasm.fm_message(176 | channel, 32, 0);
    this.wasm.fm_message(192 | channel, program, 0);
    return true;
  }
  render(left, right, at, n) {
    this.wasm.fm_render(n);
    this.output.copy(left, right, at, n, FM_GAIN);
  }
  voices() {
    return this.wasm.fm_voices();
  }
  close() {
    this.wasm.fm_message(MIDI_RESET & 255, 0, 0);
  }
};

// src/engine.ts
var CHANNELS = 16;
var Engine = class _Engine {
  options;
  maxFrames = RENDER_BLOCK;
  active;
  loaded = /* @__PURE__ */ new Map();
  get fm() {
    if (this.active instanceof FmVoices) return this.active;
    const v = this.loaded.get("fm") ?? this.loaded.get("sb16-opl3");
    return v instanceof FmVoices ? v : null;
  }
  /** The loaded engines on libADLMIDI's banks: 'fm', 'sb16-opl3' and the 'sb16-cqm' profile, which setFmBank and
   *  loadFmBank keep on one bank. */
  fmFamily() {
    const out = [];
    for (const v of this.loaded.values()) if (v instanceof FmVoices || v instanceof NativeProfileVoices && v.kind === "sb16-cqm") out.push(v);
    return out;
  }
  /** The embedded bank the FM engines play (an engine loaded later starts on it), options.fmBank before one is loaded
   *  or while they play a WOPL file. */
  fmBank() {
    for (const v of this.fmFamily()) {
      const bank = v instanceof FmVoices ? v.info().bank : v.bank;
      if (bank >= 0) return bank;
    }
    return this.options.fmBank;
  }
  song = null;
  songFrames = new Float64Array(0);
  endFrame = 0;
  index = 0;
  /** The file's position in its own frames; it advances rate frames per output frame. */
  position = 0;
  rate = 1;
  state = "idle";
  loop = false;
  /** The velocity of each note the file holds now (channel * 128 + note), so a new engine strikes it again. */
  held = new Uint8Array(CHANNELS * 128);
  /** The notes that sound, for the output amp's gate; null amp: the output passes unchanged. */
  gate = new NoteGate();
  amp = null;
  /** Starts with voices, made from options by SoundFontVoices or FmVoices. */
  constructor(voices, options = {}) {
    this.options = normalizeOptions({ ...options, engine: voices.kind });
    this.active = voices;
    try {
      this.active.message(MIDI_RESET, 0, 0);
      this.attach(voices);
    } catch (error) {
      voices.close();
      throw error;
    }
  }
  /** An engine with TinySoundFont on instance (midi-synth.wasm) and the SoundFont 2 file soundfont. */
  static withSoundFont(instance, soundfont, options = {}) {
    return new _Engine(new SoundFontVoices(instance, soundfont, normalizeOptions(options)), options);
  }
  /** An engine with libADLMIDI on instance (fm-synth.wasm), options.chips chips and embedded bank options.fmBank. */
  static withFm(instance, options = {}) {
    return new _Engine(new FmVoices(instance, normalizeOptions(options), options.engine === "sb16-opl3" ? "sb16-opl3" : "fm"), options);
  }
  attach(voices) {
    this.loaded.set(voices.kind, voices);
  }
  ensure() {
    if (!this.active) throw new Error("Synth is disposed");
    return this.active;
  }
  info() {
    const v = this.ensure();
    const engines = [...this.loaded.keys()].sort((a, b) => (a === "soundfont" ? -2 : a === "fm" ? -1 : 0) - (b === "soundfont" ? -2 : b === "fm" ? -1 : 0));
    const fm = v instanceof NativeProfileVoices && v.kind === "sb16-cqm" ? { banks: [...FM_BANK_NAMES], bank: v.bank, chips: 1 } : this.fm?.info();
    return { engine: v.name, kind: v.kind, ...v.kind === "fm" || v.kind === "fluidsynth" ? {} : { profile: v.kind }, engines, sampleRate: this.options.sampleRate, maxVoices: v.maxVoices(), presets: v.presets(), ...fm ? { fm } : {} };
  }
  /** The engines loaded so far. */
  has(kind) {
    return this.loaded.has(kind);
  }
  /** Adds the other engine, made by SoundFontVoices or FmVoices with this engine's options. With replace, voices take
   *  the place of the loaded engine of their kind (a native profile on new sources): when that one plays, a file plays
   *  on through voices with its state replayed, as after use(). Replacing in place, rather than unloading the engine
   *  and loading it anew, keeps the file's clock, the held notes and the other loaded engines, so the swap sounds like
   *  a program change. VERIFIED: tests/profiles.test.ts "a new pack for a loaded one takes its place" (position kept,
   *  the file's program replayed into the new engine). */
  add(voices, replace = false) {
    let old;
    try {
      this.ensure();
      old = this.loaded.get(voices.kind);
      if (old && !replace) throw new Error(`The ${voices.kind} engine is already loaded`);
      voices.message(MIDI_RESET, 0, 0);
    } catch (error) {
      voices.close();
      throw error;
    }
    this.attach(voices);
    if (!old) return;
    if (this.active === old) {
      const held = this.held.slice();
      this.silence();
      this.held.set(held);
      this.active = voices;
      this.restore();
    }
    old.close();
  }
  /** Makes kind's engine play. The voices of the other one end; a loaded file keeps its position and plays on, with
   *  its controllers and programs up to the position replayed into the new engine and its held notes struck again. */
  use(kind) {
    const current = this.ensure(), next = this.loaded.get(engineKind(kind));
    if (!next) throw new Error(`The ${kind} engine is not loaded`);
    if (next === current) return;
    const held = this.held.slice();
    this.silence();
    this.held.set(held);
    this.active = next;
    this.restore();
  }
  /** Replaces kind's SoundFont; a rejected one leaves the loaded SoundFont in place. When kind plays, file playback
   *  stops: TinySoundFont stops first, as before, while FluidSynth stops only after a successful load, because its
   *  bridge installs a new font only on success and a rejected file then leaves the song playing. */
  loadSoundFont(data, kind = "soundfont") {
    this.ensure();
    const voices = this.loaded.get(kind);
    if (!(voices instanceof SoundFontVoices || voices instanceof FluidSynthVoices)) throw new Error(`The ${kind} engine is not loaded`);
    const playing = this.active === voices;
    if (playing && kind === "soundfont") this.stop();
    voices.load(data);
    if (playing && kind === "fluidsynth") this.stop();
  }
  /** Selects the embedded bank (banks.ini's number) of every loaded FM engine: 'fm', 'sb16-opl3' and the 'sb16-cqm'
   *  profile (a new pack for its core); a file keeps playing with its state replayed. */
  setFmBank(bank) {
    integer(bank, 0, FM_BANKS - 1, "FM bank");
    this.changeFmBank((v) => v.setBank(bank));
  }
  /** Replaces the instruments of every loaded FM engine with a WOPL bank file; a rejected file keeps the bank. */
  loadFmBank(data) {
    this.changeFmBank((v) => v.loadBank(data));
  }
  /** Applies a bank change to every loaded FM engine, the CQM first: its core may reject the bank, and goes first so a
   *  rejection leaves every engine on the bank it had. The CQM changes banks by restarting its core, which a rejection
   *  restarts on the pack it had, at power-on state: when it plays, the file's state is replayed then as after a change. */
  changeFmBank(apply) {
    const active = this.ensure(), family = this.fmFamily();
    if (!family.length) throw new Error("The fm engine is not loaded");
    try {
      for (const v of [...family].sort((a, b) => +(a instanceof FmVoices) - +(b instanceof FmVoices))) apply(v);
    } catch (error) {
      if (active instanceof NativeProfileVoices && active.kind === "sb16-cqm") this.restore();
      throw error;
    }
    if (family.includes(active)) this.restore();
  }
  /** The SoundFont engine's voices sounding now, releasing ones included; on the FM engine the chip channels that
   *  notes hold (fm.cpp's fm_voices). VERIFIED: an FM note's release still sounds after note off while this is 0. */
  voices() {
    return this.ensure().voices();
  }
  /** MIDI and SysEx messages the active native profile could not accept since it loaded. */
  dropped() {
    const v = this.ensure();
    return v instanceof NativeProfileVoices ? v.dropped : 0;
  }
  hasPreset(bank, program) {
    return this.ensure().presets().some((p) => p.bank === bank && p.program === program);
  }
  /** Parses a MIDI, RMI or MUS file and positions it at its start. Stops the previous file; a rejected file leaves
   *  none loaded. Every channel returns to its General MIDI state. */
  loadMidi(data, options = {}) {
    const bytes = inputBytes(data, MAX_SONG_BYTES, "file length");
    const tempo = finite(options.tempo ?? 1, 0.25, 4, "tempo");
    this.stop();
    this.song = null;
    const parsed = parseSong(bytes), rate = this.options.sampleRate;
    const song = tempo === 1 ? parsed : { ...parsed, times: parsed.times.map((time) => time / tempo), duration: parsed.duration / tempo };
    this.songFrames = song.times.map((time) => Math.round(time * rate));
    this.endFrame = Math.round(song.duration * rate);
    this.song = song;
    this.index = 0;
    this.position = 0;
    this.message(MIDI_RESET);
    return song.metadata ? { ...this.playbackInfo(), metadata: song.metadata } : this.playbackInfo();
  }
  requireSong() {
    this.ensure();
    if (!this.song) throw new Error("Load a MIDI file first");
    return this.song;
  }
  play(loop = false) {
    this.requireSong();
    this.loop = loop;
    if (this.state === "ended") this.seek(0);
    this.state = "playing";
  }
  /** Freezes file playback and the synthesizer; render emits silence until play. */
  pause() {
    this.ensure();
    if (this.state === "playing") this.state = "paused";
  }
  /** Ends every sound at once and rewinds a loaded file to its start, in the General MIDI state. */
  stop() {
    this.ensure();
    this.silence();
    if (this.song) {
      this.index = 0;
      this.position = 0;
      this.message(MIDI_RESET);
    }
    this.state = "idle";
  }
  /** Ends every sound at once; queued and file events still follow. */
  panic() {
    this.ensure();
    this.silence();
  }
  /** Sets the output amp's ADSR (amp.ts), or null for none. A change keeps the amp's level and stage, so a tweak does
   *  not fade a playing song in again; switched on while notes sound, it starts at the sustain level. */
  setAmp(envelope) {
    this.ensure();
    if (!envelope) {
      this.amp = null;
      return;
    }
    const checked = ampEnvelope(envelope);
    if (this.amp) this.amp.envelope = checked;
    else this.amp = new AmpStage(checked, this.options.sampleRate, this.gate.open);
  }
  /** Moves the file to seconds: resets the channels and applies every non-note message before that time. */
  seek(seconds) {
    const song = this.requireSong();
    finite(seconds, 0, song.duration, "seek position");
    this.silence();
    const target = Math.round(seconds * this.options.sampleRate);
    let i = 0;
    while (i < song.messages.length && this.songFrames[i] < target) i++;
    this.chase(i);
    this.index = i;
    this.position = target;
    if (this.state === "ended") this.state = "idle";
  }
  /** Sets the file's playback rate, 0.25 to 4: 2 plays it twice as fast at the same pitch. */
  setRate(rate) {
    this.ensure();
    this.rate = finite(rate, 0.25, 4, "playback rate");
  }
  /** The General MIDI state, then the file's state before message index count in file order, so a new engine or bank
   *  continues the file as it stood: every system exclusive message and reset, and of each channel's program, pitch
   *  bend, channel pressure and controller value the last one. A message that a later one of its kind replaces leaves
   *  nothing behind. Bank select,
   *  RPN, NRPN, data entry and the channel mode messages act on what comes after them: all of those go. */
  chase(count) {
    this.message(MIDI_RESET);
    const song = this.song;
    if (!song) return;
    const keep = chaseMask(song.messages, count);
    for (let i = 0; i < count; i++) if (keep[i]) this.apply(song, i);
  }
  /** Plays message index of song: a channel message, a reset, or a system exclusive message, which reaches the active
   *  engine as it is (each engine resets on the GM, GM2, GS and XG resets itself). */
  apply(song, index) {
    const data = (song.messages[index] & 240) === 240 ? song.sysex.get(index) : void 0;
    if (data) {
      this.ensure().sysex(data, 0, data.length);
      return;
    }
    const packed = song.messages[index];
    this.message(packed);
    if (packed === MIDI_RESET) this.gate.clear();
    else this.gate.message(packed & 255, packed >>> 8 & 255, packed >>> 16 & 255);
  }
  /** Continues a loaded file on the active engine: its state up to the position, then the notes it holds. */
  restore() {
    this.chase(this.song ? this.index : 0);
    for (let i = 0; i < this.held.length; i++) if (this.held[i]) {
      this.ensure().message(144 | i >> 7, i & 127, this.held[i]);
      this.gate.message(144 | i >> 7, i & 127, this.held[i]);
    }
  }
  /** Plays file message index and keeps note on and off in held; a reset ends every held note. */
  play1(song, index) {
    const message = song.messages[index], kind = message & 240, key = (message & 15) << 7 | message >>> 8 & 127, velocity = message >>> 16 & 127;
    if (kind === 144) this.held[key] = velocity;
    else if (kind === 128) this.held[key] = 0;
    else if (kind === 176 && ((message >>> 8 & 127) === 123 || (message >>> 8 & 127) === 120)) this.held.fill(0, key & ~127, (key & ~127) + 128);
    else if (message === MIDI_RESET) this.held.fill(0);
    this.apply(song, index);
  }
  playbackInfo() {
    this.ensure();
    const song = this.song, rate = this.options.sampleRate;
    return { title: song?.title ?? "", duration: song?.duration ?? 0, position: song ? Math.min(song.duration, this.position / rate) : 0, ended: this.state === "ended", rate: this.rate };
  }
  /** Plays one packed message (status, data 1 << 8, data 2 << 16) or MIDI_RESET at once. */
  message(packed) {
    this.ensure().message(packed & 255, packed >>> 8 & 255, packed >>> 16 & 255);
  }
  /** Plays the system exclusive message of length bytes at offset in bytes (F0 through F7, validated by the caller) on
   *  the active engine at once; the scheduler passes its payload store, so nothing is allocated. */
  sysex(bytes, offset, length) {
    this.ensure().sysex(bytes, offset, length);
  }
  /** Called by the validated scheduler with scalar operands, avoiding event objects. */
  dispatch(op, a, b, c) {
    const v = this.ensure();
    switch (op) {
      case OP.noteOn:
        v.message(144 | a, b, c);
        this.gate.message(144 | a, b, c);
        break;
      case OP.noteOff:
        v.message(128 | a, b, 0);
        this.gate.message(128 | a, b, 0);
        break;
      case OP.controlChange:
        v.message(176 | a, b, c);
        this.gate.message(176 | a, b, c);
        break;
      case OP.programChange:
        v.message(192 | a, b, 0);
        break;
      case OP.pitchBend:
        v.message(224 | a, b & 127, b >> 7);
        break;
      case OP.channelPressure:
        v.message(208 | a, b, 0);
        break;
      case OP.polyPressure:
        v.message(160 | a, b, c);
        break;
      case OP.preset:
        v.setPreset(a, b, c);
        break;
      case OP.reset:
        v.message(MIDI_RESET, 0, 0);
        this.gate.clear();
        break;
      default:
        throw new RangeError("Unknown event operation");
    }
  }
  controlAll(controller) {
    const v = this.ensure();
    for (let channel = 0; channel < CHANNELS; channel++) {
      v.message(176 | channel, 64, 0);
      v.message(176 | channel, controller, 0);
    }
  }
  /** Sustain off and All Sound Off (120) on every channel: voices end at once. FluidSynth also drops its reverb and
   *  chorus tails, which outlive All Sound Off. */
  silence() {
    this.controlAll(120);
    if (this.active instanceof FluidSynthVoices) this.active.silence();
    this.held.fill(0);
    this.gate.clear();
  }
  /** Sustain off and All Notes Off (123) on every channel: voices release. */
  notesOff() {
    this.controlAll(123);
    this.held.fill(0);
    this.gate.clear();
  }
  /** The file reached its end: start again when looping, else end with the notes released. */
  finish() {
    if (this.loop && this.endFrame > 0) {
      this.notesOff();
      this.index = 0;
      this.position = 0;
    } else {
      this.state = "ended";
      this.notesOff();
    }
  }
  /** Writes frames (at most maxFrames) of planar Float32 PCM into left and right from offset, playing the file's
   *  messages at their frames: a message at file frame f plays at the first output frame where the file position,
   *  advancing rate frames per output frame, has reached f. */
  render(left, right, offset, frames) {
    const v = this.ensure();
    integer(frames, 0, this.maxFrames, "render frames");
    integer(offset, 0, Math.min(left.length, right.length) - frames, "render offset");
    if (this.state === "paused") {
      left.fill(0, offset, offset + frames);
      right.fill(0, offset, offset + frames);
      return;
    }
    let done = 0;
    while (done < frames) {
      let n = frames - done;
      if (this.state === "playing") {
        const song = this.song;
        while (this.index < song.messages.length && this.songFrames[this.index] <= this.position) this.play1(song, this.index++);
        if (this.index >= song.messages.length && this.position >= this.endFrame) {
          this.finish();
          continue;
        }
        const next = this.index < song.messages.length ? this.songFrames[this.index] : this.endFrame;
        n = Math.min(n, Math.ceil((next - this.position) / this.rate));
      }
      v.render(left, right, offset + done, n);
      this.amp?.apply(this.gate.open, left, right, offset + done, n);
      if (this.state === "playing") this.position += n * this.rate;
      done += n;
    }
  }
  close() {
    for (const voice of this.loaded.values()) voice.close();
    this.loaded.clear();
    this.active = null;
    this.song = null;
  }
};
var CHASE_ALL = /* @__PURE__ */ new Set([0, 6, 32, 38, 96, 97, 98, 99, 100, 101, 120, 121, 122, 123, 124, 125, 126, 127]);
function chaseMask(messages, count) {
  const keep = new Uint8Array(count), seen = new Uint8Array(16 * 131);
  for (let i = count - 1; i >= 0; i--) {
    const m = messages[i], kind = m & 240, slot = (m & 15) * 131;
    if (kind === 128 || kind === 144 || kind === 160) continue;
    const key = kind === 176 ? CHASE_ALL.has(m >>> 8 & 127) ? -1 : slot + (m >>> 8 & 127) : kind === 192 ? slot + 128 : kind === 224 ? slot + 129 : kind === 208 ? slot + 130 : -1;
    if (key >= 0) {
      if (seen[key]) continue;
      seen[key] = 1;
    }
    keep[i] = 1;
  }
  return keep;
}

// src/queue.ts
var MAX_QUEUED_SYSEX_BYTES = 16 * 1024 * 1024;
var EventQueue = class {
  constructor(capacity = 8192) {
    this.capacity = capacity;
    integer(capacity, 1, 1048576, "queue capacity");
    this.frames = new Float64Array(capacity);
    this.order = new Float64Array(capacity);
    this.ops = new Int32Array(capacity * 4);
  }
  frames;
  order;
  ops;
  serial = 0;
  size = 0;
  /** The bytes of the queued SysEx messages; sysex events index it (offset, length) until they are taken. */
  payload = new Uint8Array(0);
  payloadEnd = 0;
  payloadLive = 0;
  get nextFrame() {
    return this.size ? this.frames[0] : Infinity;
  }
  /** The SysEx bytes that queued events hold. */
  get sysexBytes() {
    return this.payloadLive;
  }
  clear() {
    this.size = 0;
    this.serial = 0;
    this.payloadEnd = 0;
    this.payloadLive = 0;
  }
  /** Preflight the entire batch so rejection never leaves half a score scheduled. A sysex event ([frame, OP.sysex,
   *  index, 0, 0]) takes its message, F0 through F7, from payloads[index]. */
  pushBatch(events, payloads = []) {
    if (events.length > this.capacity - this.size) throw new RangeError("Event queue full");
    if (this.serial + events.length > Number.MAX_SAFE_INTEGER) throw new RangeError("Event sequence exhausted");
    if (!Array.isArray(payloads)) throw new TypeError("Invalid SysEx payloads");
    let bytes = 0;
    for (const event of events) {
      if (!Array.isArray(event) || event.length !== 5) throw new TypeError("Invalid packed event");
      integer(event[0], 0, Number.MAX_SAFE_INTEGER, "frame");
      integer(event[1], 0, OP_COUNT - 1, "operation");
      if (event[1] === OP.sysex) {
        const data = payloads[integer(event[2], 0, payloads.length - 1, "SysEx payload index")];
        if (!(data instanceof Uint8Array) || !isSysEx(data)) throw new RangeError("Invalid SysEx payload");
        integer(event[3], 0, 0, "operand");
        integer(event[4], 0, 0, "operand");
        bytes += data.length;
      } else for (let j = 2; j < 5; j++) integer(event[j], 0, OPERAND_MAX, "operand");
    }
    if (bytes > MAX_QUEUED_SYSEX_BYTES - this.payloadLive) throw new RangeError("SysEx queue full");
    if (bytes > this.payload.length - this.payloadEnd) this.reserve(bytes);
    for (const e of events) {
      let i = this.size++;
      this.frames[i] = e[0];
      this.order[i] = this.serial++;
      if (e[1] === OP.sysex) {
        const data = payloads[e[2]];
        this.payload.set(data, this.payloadEnd);
        this.ops[i * 4] = OP.sysex;
        this.ops[i * 4 + 1] = this.payloadEnd;
        this.ops[i * 4 + 2] = data.length;
        this.ops[i * 4 + 3] = 0;
        this.payloadEnd += data.length;
        this.payloadLive += data.length;
      } else for (let j = 0; j < 4; j++) this.ops[i * 4 + j] = e[j + 1];
      while (i > 0) {
        const p = i - 1 >>> 1;
        if (!this.before(i, p)) break;
        this.swap(i, p);
        i = p;
      }
    }
  }
  /** Moves the live SysEx messages to the front of a store with room for bytes more after them: the current store when
   *  it is large enough, else one twice as large or as large as needed. */
  reserve(bytes) {
    const need = this.payloadLive + bytes;
    const target = need <= this.payload.length ? this.payload : new Uint8Array(Math.min(MAX_QUEUED_SYSEX_BYTES, Math.max(need, this.payload.length * 2, 65536)));
    const held = [];
    for (let i = 0; i < this.size; i++) if (this.ops[i * 4] === OP.sysex) held.push(i);
    held.sort((a, b) => this.ops[a * 4 + 1] - this.ops[b * 4 + 1]);
    let at = 0;
    for (const i of held) {
      const from = this.ops[i * 4 + 1], length = this.ops[i * 4 + 2];
      if (target === this.payload) target.copyWithin(at, from, from + length);
      else target.set(this.payload.subarray(from, from + length), at);
      this.ops[i * 4 + 1] = at;
      at += length;
    }
    this.payload = target;
    this.payloadEnd = at;
  }
  /** Write into caller-owned scratch, never allocate while popping. A sysex event's message stays in payload at the
   *  offset and length of target[1] and target[2] until the next pushBatch or clear. */
  pop(target) {
    if (!this.size) throw new RangeError("Empty event queue");
    for (let j = 0; j < 4; j++) target[j] = this.ops[j];
    if (this.ops[0] === OP.sysex && (this.payloadLive -= this.ops[2]) === 0) this.payloadEnd = 0;
    this.size--;
    if (!this.size) return;
    this.frames[0] = this.frames[this.size];
    this.order[0] = this.order[this.size];
    for (let j = 0; j < 4; j++) this.ops[j] = this.ops[this.size * 4 + j];
    let i = 0;
    while (i * 2 + 1 < this.size) {
      let c = i * 2 + 1;
      if (c + 1 < this.size && this.before(c + 1, c)) c++;
      if (!this.before(c, i)) break;
      this.swap(c, i);
      i = c;
    }
  }
  before(a, b) {
    return this.frames[a] < this.frames[b] || this.frames[a] === this.frames[b] && this.order[a] < this.order[b];
  }
  swap(a, b) {
    let t = this.frames[a];
    this.frames[a] = this.frames[b];
    this.frames[b] = t;
    t = this.order[a];
    this.order[a] = this.order[b];
    this.order[b] = t;
    for (let j = 0; j < 4; j++) {
      t = this.ops[a * 4 + j];
      this.ops[a * 4 + j] = this.ops[b * 4 + j];
      this.ops[b * 4 + j] = t;
    }
  }
};

// src/session.ts
var RENDER_GRID = 64;
var RenderSession = class {
  constructor(engine, capacity = 8192) {
    this.engine = engine;
    this.queue = new EventQueue(capacity);
  }
  queue;
  scratch = new Int32Array(4);
  frame = 0;
  lateEvents = 0;
  /** Adds a batch atomically; sysex events take their messages from payloads (packEvent). */
  schedule(events, payloads) {
    this.queue.pushBatch(events, payloads);
  }
  loadSoundFont(bytes, kind = "soundfont") {
    if (kind === "soundfont") this.clear();
    this.engine.loadSoundFont(bytes, kind);
    if (kind === "fluidsynth") this.clear();
  }
  clear() {
    this.queue.clear();
  }
  stats() {
    return { frame: this.frame, queuedEvents: this.queue.size, lateEvents: this.lateEvents };
  }
  process(left, right, startFrame = this.frame) {
    integer(startFrame, this.frame, Number.MAX_SAFE_INTEGER - left.length, "start frame");
    if (left.length !== right.length) throw new RangeError("Stereo buffers must have equal length");
    this.frame = startFrame;
    let offset = 0;
    while (offset < left.length) {
      while (this.queue.nextFrame <= this.frame) {
        if (this.queue.nextFrame < this.frame) this.lateEvents++;
        this.queue.pop(this.scratch);
        if (this.scratch[0] === OP.sysex) this.engine.sysex(this.queue.payload, this.scratch[1], this.scratch[2]);
        else this.engine.dispatch(this.scratch[0], this.scratch[1], this.scratch[2], this.scratch[3]);
      }
      const frames = Math.min(left.length - offset, this.engine.maxFrames, this.queue.nextFrame - this.frame, RENDER_GRID - this.frame % RENDER_GRID);
      this.engine.render(left, right, offset, frames);
      offset += frames;
      this.frame += frames;
    }
  }
};

// src/worklet.ts
var MidiProcessor = class extends AudioWorkletProcessor {
  session;
  settings;
  closed = false;
  /** The modules compiled so far, by moduleKey: a later engine on one of them comes without bytes. VERIFIED:
   *  scripts/e2e.mjs plays fm and sb16-opl3 in the browser with one fm-synth.wasm request. */
  modules = /* @__PURE__ */ new Map();
  constructor(options) {
    super();
    this.port.onmessage = (event) => this.command(event.data);
    const config = options.processorOptions;
    this.settings = normalizeOptions({ ...config.settings, sampleRate });
    try {
      const engine = new Engine(this.voices(config.part), this.settings);
      this.session = new RenderSession(engine, config.capacity);
      this.port.postMessage({ type: "ready", info: engine.info() });
    } catch (error) {
      this.fail(error);
    }
  }
  /** The engine's voices. Native cores initialize in profile_init, so voices
   *  are made only here, in the constructor and in addEngine's message, never in process(): a render quantum never
   *  holds a boot, though a long boot still delays the quanta after the message. */
  voices(part, module = part.module ?? this.modules.get(part.key)) {
    if (!module) throw new Error("The engine part has no module");
    const voices = this.build(part, module);
    this.modules.set(part.key, module);
    return voices;
  }
  build(part, module) {
    const fmBank = this.session?.engine.fmBank() ?? this.settings.fmBank;
    if ("assets" in part) return new NativeProfileVoices(part.kind, instantiateReactor(module), new Uint8Array(part.assets), this.settings.sampleRate, fmBank);
    if (part.kind === "fluidsynth") {
      if (!part.soundfont) throw new Error("FluidSynth needs a SoundFont");
      return new FluidSynthVoices(instantiateReactor(module, part.kind), new Uint8Array(part.soundfont), this.settings);
    }
    const instance = new WebAssembly.Instance(module, SYNTH_IMPORTS);
    if (part.kind === "fm" || part.kind === "sb16-opl3") return new FmVoices(instance, { ...this.settings, fmBank }, part.kind);
    if (!part.soundfont) throw new Error("The soundfont engine needs a SoundFont");
    return new SoundFontVoices(instance, new Uint8Array(part.soundfont), this.settings);
  }
  fail(error) {
    this.port.postMessage({ type: "fatal", error: error instanceof Error ? error.message : String(error) });
    this.closed = true;
    this.session?.engine.close();
  }
  command(request) {
    try {
      if (request.method === "dispose") {
        this.closed = true;
        this.session?.engine.close();
        this.port.postMessage({ id: request.id, result: null });
        return;
      }
      if (this.closed || !this.session) throw new Error("Processor is not ready");
      if (request.method === "addEngine") {
        void this.addEngine(request);
        return;
      }
      const s = this.session, e = s.engine, a = request.args;
      let result = null;
      switch (request.method) {
        case "schedule":
          s.schedule(a[0], a[1] ?? []);
          break;
        case "clear":
          s.clear();
          break;
        case "panic":
          s.clear();
          e.panic();
          break;
        case "useEngine":
          s.clear();
          e.use(a[0]);
          result = e.info();
          break;
        case "loadSoundFont":
          s.loadSoundFont(a[0], a[1]);
          result = e.info();
          break;
        case "setFmBank":
          e.setFmBank(a[0]);
          result = e.info();
          break;
        case "setAmp":
          e.setAmp(a[0]);
          break;
        case "loadFmBank":
          e.loadFmBank(a[0]);
          result = e.info();
          break;
        case "loadMidi":
          s.clear();
          result = e.loadMidi(a[0], a[1]);
          break;
        case "play":
          e.play(a[0]);
          break;
        case "pause":
          e.pause();
          break;
        case "stop":
          s.clear();
          e.stop();
          break;
        case "seek":
          s.clear();
          e.seek(a[0]);
          break;
        case "rate":
          e.setRate(a[0]);
          break;
        case "status":
          result = { ...s.stats(), ...e.playbackInfo(), voices: e.voices(), dropped: e.dropped() };
          break;
        default:
          throw new Error(`Unknown command: ${request.method}`);
      }
      this.port.postMessage({ id: request.id, result });
    } catch (error) {
      this.port.postMessage({ id: request.id, error: error instanceof Error ? error.message : String(error) });
    }
  }
  /** Compiles the bytes of a later engine without blocking the audio thread, then adds the engine; the reply waits
   *  for both, and the synthesizer sends no other engine command meanwhile. */
  async addEngine(request) {
    try {
      const part = request.args[0];
      const module = part.module ?? (part.wasm ? await WebAssembly.compile(part.wasm) : this.modules.get(part.key));
      if (this.closed || !this.session) throw new Error("Processor is not ready");
      const engine = this.session.engine;
      engine.add(this.voices(part, module), request.args[1] === true);
      this.port.postMessage({ id: request.id, result: engine.info() });
    } catch (error) {
      this.port.postMessage({ id: request.id, error: error instanceof Error ? error.message : String(error) });
    }
  }
  process(_inputs, outputs) {
    if (this.closed) return false;
    const out = outputs[0];
    if (!out || out.length < 2 || !this.session) return true;
    try {
      this.session.process(out[0], out[1], Math.max(currentFrame, this.session.frame));
    } catch (error) {
      out[0].fill(0);
      out[1].fill(0);
      this.fail(error);
      return false;
    }
    return true;
  }
};
registerProcessor("defuss-midi-synth", MidiProcessor);
//# sourceMappingURL=worklet.js.map
