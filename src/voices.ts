import { GM_PROGRAMS } from './gm.ts';
import { isResetMessage, masterVolume, MIDI_RESET } from './parser.ts';
import { inputBytes, integer, MAX_BANK_BYTES, MAX_SOUNDFONT_BYTES, type EngineKind, type EngineOptions, type FmInfo, type Preset } from './types.ts';

/** The one import of both modules: the notice that their memory grew, which needs no answer, since a backend makes
 *  a new view whenever the memory's buffer changed. */
export const SYNTH_IMPORTS: WebAssembly.Imports = { env: { emscripten_notify_memory_growth: () => undefined } };
/** The most frames one native render call writes (native/synth.c SYNTH_BLOCK, native/fm.cpp FM_BLOCK). */
export const RENDER_BLOCK = 128;
export const SOUNDFONT_ENGINE = 'TinySoundFont 0.9';
export const FM_ENGINE = 'libADLMIDI 1.6.2, Nuked OPL3';
const DRUMS = 9;

/** A synthesizer the engine drives: complete MIDI channel messages in, planar Float32 PCM out. */
export interface Voices {
  readonly kind: EngineKind;
  readonly name: string;
  presets(): Preset[];
  /** The voices it can sound at once. */
  maxVoices(): number;
  /** Plays one channel message, or resets every channel to its General MIDI state for status FFh. */
  message(status: number, data1: number, data2: number): void;
  /** Applies the system exclusive message of length bytes at offset in bytes (F0 through F7, validated by the caller)
   *  as the synthesizer understands it: the GM, GM2, GS and XG resets reset it, as FFh does, and what it does not know
   *  it ignores. Allocates nothing. */
  sysex(bytes: Uint8Array, offset: number, length: number): void;
  /** Selects bank and program on channel; false when the synthesizer has no such preset there. */
  setPreset(channel: number, bank: number, program: number): boolean;
  /** Writes n (at most RENDER_BLOCK) frames into left and right from at. */
  render(left: Float32Array, right: Float32Array, at: number, n: number): void;
  /** The voices sounding now. */
  voices(): number;
  close(): void;
}

/** Copies n planar frames (left block, then right block) from the module's memory at out into left and right. The
 *  view is made anew only when the memory grew, so a render quantum allocates nothing. */
class PlanarOutput {
  private view: Float32Array;
  constructor(private readonly memory: WebAssembly.Memory, private readonly out: number) {
    this.view = new Float32Array(memory.buffer, out, RENDER_BLOCK * 2);
  }
  copy(left: Float32Array, right: Float32Array, at: number, n: number, gain: number): void {
    if (this.view.buffer !== this.memory.buffer) this.view = new Float32Array(this.memory.buffer, this.out, RENDER_BLOCK * 2);
    const view = this.view;
    for (let i = 0; i < n; i++) { left[at + i] = view[i]! * gain; right[at + i] = view[n + i]! * gain; }
  }
}

function text(memory: WebAssembly.Memory, at: number, max: number): string {
  const heap = new Uint8Array(memory.buffer);
  let value = '';
  for (let p = at; heap[p] && value.length < max; p++) value += String.fromCharCode(heap[p]!);
  return value;
}

/** Copies length bytes at offset in bytes into the module's memory at at, without making a view per call. */
class HeapWriter {
  private heap: Uint8Array;
  constructor(private readonly memory: WebAssembly.Memory) { this.heap = new Uint8Array(memory.buffer); }
  write(at: number, bytes: Uint8Array, offset: number, length: number): void {
    if (this.heap.buffer !== this.memory.buffer) this.heap = new Uint8Array(this.memory.buffer);
    if (!at || at + length > this.heap.length) throw new Error('The synthesizer returned an invalid SysEx buffer');
    const heap = this.heap;
    for (let i = 0; i < length; i++) heap[at + i] = bytes[offset + i]!;
  }
}

/** The exports of midi-synth.wasm (native/synth.c). */
export interface SoundFontExports {
  memory: WebAssembly.Memory;
  _initialize?(): void;
  synth_buffer(bytes: number): number;
  synth_load(data: number, bytes: number, rate: number, gainDb: number, maxVoices: number): number;
  synth_message(status: number, data1: number, data2: number): void;
  synth_set_preset(channel: number, bank: number, program: number): number;
  synth_render(frames: number): number;
  synth_voices(): number;
  synth_preset_count(): number;
  synth_preset_bank(index: number): number;
  synth_preset_program(index: number): number;
  synth_preset_name(index: number): number;
}

/** The major version of a SoundFont's ifil chunk (2 for SF2, 3 for SF3, whose samples are Ogg Vorbis streams), or 0
 *  when the bytes hold no RIFF sfbk INFO list with an ifil chunk. */
export function soundFontVersion(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const id = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.byteLength < 12 || id(0) !== 'RIFF' || id(8) !== 'sfbk') return 0;
  for (let at = 12; at + 8 <= bytes.byteLength; at += 8 + view.getUint32(at + 4, true) + (view.getUint32(at + 4, true) & 1)) {
    if (id(at) !== 'LIST' || at + 12 > bytes.byteLength || id(at + 8) !== 'INFO') continue;
    const end = Math.min(bytes.byteLength, at + 8 + view.getUint32(at + 4, true));
    for (let sub = at + 12; sub + 8 <= end; sub += 8 + view.getUint32(sub + 4, true) + (view.getUint32(sub + 4, true) & 1)) {
      if (id(sub) === 'ifil' && sub + 10 <= end) return view.getUint16(sub + 8, true);
    }
  }
  return 0;
}

/** Common SF2 loader and planar ABI. Each engine supplies its own MIDI and rendering semantics. */
abstract class Sf2Voices<T extends SoundFontExports> {
  protected readonly wasm: T;
  protected readonly output: PlanarOutput;
  private list: Preset[] = [];
  /** sf3: whether the engine decodes SF3's Ogg Vorbis samples. A base parameter, because the constructor loads the
   *  first SoundFont before a subclass's fields exist. */
  constructor(instance: WebAssembly.Instance, soundfont: Uint8Array, private readonly options: Required<EngineOptions>, private readonly gainDb: number,
    private readonly sf3 = false) {
    this.wasm = instance.exports as unknown as T;
    this.wasm._initialize?.();
    this.output = new PlanarOutput(this.wasm.memory, this.wasm.synth_render(0));
    this.load(soundfont);
  }
  /** Replaces the SoundFont; a rejected one leaves the loaded SoundFont in place (synth_load parses it first). */
  load(data: Uint8Array): void {
    const w = this.wasm, bytes = inputBytes(data, MAX_SOUNDFONT_BYTES, 'SoundFont length');
    // VERIFIED: TinySoundFont built without stb_vorbis (native/tsf.h) would read SF3's compressed bytes as PCM.
    if (!this.sf3 && soundFontVersion(bytes) === 3) throw new Error('SF3 SoundFonts play on FluidSynth only');
    const at = w.synth_buffer(bytes.byteLength);
    if (!at) throw new Error('SoundFont buffer allocation failed');
    new Uint8Array(w.memory.buffer, at, bytes.byteLength).set(bytes);
    if (!w.synth_load(at, bytes.byteLength, this.options.sampleRate, this.gainDb, this.options.maxVoices)) throw new Error('Invalid SoundFont: not an SF2 file, or out of memory');
    const presets: Preset[] = [];
    for (let i = 0, count = w.synth_preset_count(); i < count; i++) {
      presets.push({ bank: w.synth_preset_bank(i), program: w.synth_preset_program(i), name: text(w.memory, w.synth_preset_name(i), 20).trim() });
    }
    this.list = presets.sort((a, b) => a.bank - b.bank || a.program - b.program);
  }
  presets(): Preset[] { return this.list.map(p => ({ ...p })); }
  maxVoices(): number { return this.options.maxVoices; }
  setPreset(channel: number, bank: number, program: number): boolean { return this.wasm.synth_set_preset(channel, bank, program) === 1; }
  voices(): number { return this.wasm.synth_voices(); }
}

/** TinySoundFont with one SoundFont 2 file. */
export class SoundFontVoices extends Sf2Voices<SoundFontExports> implements Voices {
  readonly kind = 'soundfont';
  readonly name = SOUNDFONT_ENGINE;
  private master = 1;
  constructor(instance: WebAssembly.Instance, font: Uint8Array, options: Required<EngineOptions>) {
    super(instance, font, options, SOUNDFONT_GAIN_DB);
  }
  message(status: number, data1: number, data2: number): void {
    if (status === MIDI_RESET) this.master = 1;
    this.wasm.synth_message(status, data1, data2);
  }
  /** TinySoundFont has no SysEx: the resets act as FFh, and GM Master Volume (F0 7F <device> 04 01 <lsb> <msb> F7)
   *  scales the output at once, on the curve that TinySoundFont gives channel volume (tsf.h: the cube of the 14-bit
   *  level over 16383), so master volume v sounds as channel volume v would. Other messages are ignored. */
  sysex(bytes: Uint8Array, offset: number, length: number): void {
    if (isResetMessage(bytes, offset, length)) { this.message(MIDI_RESET, 0, 0); return; }
    const level = masterVolume(bytes, offset, length);
    if (level >= 0) this.master = (level / 16383) ** 3;
  }
  render(left: Float32Array, right: Float32Array, at: number, n: number): void {
    // TinySoundFont renders nothing while no voice sounds; zeros are cheaper than the call.
    if (!this.wasm.synth_voices()) { left.fill(0, at, at + n); right.fill(0, at, at + n); return; }
    this.wasm.synth_render(n);
    this.output.copy(left, right, at, n, this.master);
  }
  close(): void { /* the instance is released with the engine */ }
}

/** The exports of fluidsynth.wasm (native/fluidsynth/bridge.c): the SF2 ABI plus SysEx, a hard silence and release. */
export interface FluidSynthExports extends SoundFontExports {
  synth_sysex_buffer(): number;
  synth_sysex(length: number): number;
  synth_silence(): void;
  synth_close(): void;
  synth_block_size(): number;
}

/** FluidSynth 2.6.3 with one SoundFont 2 file, in its own reactor instance (src/reactor.ts). VERIFIED: -14 dB is
 *  FluidSynth's own default synth.gain of 0.2 (src/synth/fluid_synth.c of the pinned 2.6.3 archive), which leaves its
 *  reverb and chorus headroom; matching TinySoundFont's -6 dB instead would change FluidSynth's upstream balance. The
 *  demo evens the levels per engine with card-loudness.json trims. VERIFIED: GM Master Volume is a linear output gain
 *  here, because the pinned fluid_synth_sysex handles only MIDI tuning, GM/GM2 System On, GS DT1 and XG messages. */
export class FluidSynthVoices extends Sf2Voices<FluidSynthExports> implements Voices {
  readonly kind = 'fluidsynth';
  readonly name = 'FluidSynth 2.6.3';
  private readonly heap: HeapWriter;
  private readonly sysexAt: number;
  private master = 1;
  constructor(instance: WebAssembly.Instance, font: Uint8Array, options: Required<EngineOptions>) {
    if (options.sampleRate > 96000) throw new RangeError('FluidSynth supports sample rates from 8000 to 96000 Hz');
    super(instance, font, options, -14, true);
    this.heap = new HeapWriter(this.wasm.memory);
    this.sysexAt = this.wasm.synth_sysex_buffer() >>> 0;
  }
  message(status: number, data1: number, data2: number): void {
    if (status === MIDI_RESET) this.master = 1;
    this.wasm.synth_message(status, data1, data2);
  }
  sysex(bytes: Uint8Array, offset: number, length: number): void {
    const level = masterVolume(bytes, offset, length);
    if (level >= 0) { this.master = level / 16383; return; }
    this.heap.write(this.sysexAt, bytes, offset, length);
    this.wasm.synth_sysex(length);
    // Keep the bank-selection mode set by GM/GS/XG, and apply the host's hard reset.
    if (isResetMessage(bytes, offset, length)) this.message(MIDI_RESET, 0, 0);
  }
  render(left: Float32Array, right: Float32Array, at: number, n: number): void {
    this.wasm.synth_render(n); // Chorus and reverb can continue after the last voice.
    this.output.copy(left, right, at, n, this.master);
  }
  silence(): void { this.wasm.synth_silence(); }
  close(): void { this.wasm.synth_close(); }
}

/** The exports of fm-synth.wasm (native/fm.cpp). */
export interface FmExports {
  memory: WebAssembly.Memory;
  _initialize?(): void;
  fm_init(rate: number, chips: number, bank: number): number;
  fm_set_bank(bank: number): number;
  fm_buffer(bytes: number): number;
  fm_load_bank(data: number, bytes: number): number;
  fm_message(status: number, data1: number, data2: number): void;
  fm_sysex_buffer(): number;
  fm_sysex(bytes: number): number;
  fm_render(frames: number): number;
  fm_voices(): number;
  fm_chips(): number;
  fm_bank_count(): number;
  fm_bank_name(index: number): number;
}

/** The output levels of both engines. At 0 dB, TinySoundFont with TimGM6mb peaked above full scale on 6 of 8 game
 *  files of docs/music (up to 2.16 on Warcraft II's Human 1, 30 s each); at -6 dB the highest peak was 1.08. The FM
 *  gain makes the median RMS ratio of the two engines over the same files about 1 (FM peaks up to 0.94). */
export const SOUNDFONT_GAIN_DB = -6;
export const FM_GAIN = 2.5;

/** libADLMIDI on emulated OPL3 chips, with an embedded bank or a loaded WOPL bank file: 'fm' on options.chips chips,
 *  the 'sb16-opl3' profile on the one chip of a Sound Blaster 16 (18 voices). Both play at FM_GAIN, so a song keeps
 *  its level when it switches between them and the SoundFont engine. */
export class FmVoices implements Voices {
  readonly kind: 'fm' | 'sb16-opl3';
  readonly name: string;
  private readonly wasm: FmExports;
  private readonly output: PlanarOutput;
  private readonly heap: HeapWriter;
  private readonly sysexAt: number;
  private readonly names: string[] = [];
  private current: number;
  constructor(instance: WebAssembly.Instance, options: Required<EngineOptions>, kind: 'fm' | 'sb16-opl3' = 'fm') {
    this.kind = kind;
    this.name = kind === 'sb16-opl3' ? 'Sound Blaster 16 (Yamaha OPL3)' : FM_ENGINE;
    this.wasm = instance.exports as unknown as FmExports;
    this.wasm._initialize?.();
    if (!this.wasm.fm_init(options.sampleRate, kind === 'sb16-opl3' ? 1 : options.chips, options.fmBank)) throw new Error('The FM synthesizer rejected its settings');
    this.output = new PlanarOutput(this.wasm.memory, this.wasm.fm_render(0));
    this.heap = new HeapWriter(this.wasm.memory);
    this.sysexAt = this.wasm.fm_sysex_buffer() >>> 0;
    for (let i = 0, count = this.wasm.fm_bank_count(); i < count; i++) this.names.push(text(this.wasm.memory, this.wasm.fm_bank_name(i), 120));
    this.current = options.fmBank;
  }
  info(): FmInfo { return { banks: [...this.names], bank: this.current, chips: this.wasm.fm_chips() }; }
  /** Selects embedded bank (banks.ini's number); every voice ends. */
  setBank(bank: number): void {
    integer(bank, 0, this.names.length - 1, 'FM bank');
    if (!this.wasm.fm_set_bank(bank)) throw new Error(`The FM synthesizer rejected bank ${bank}`);
    this.current = bank;
  }
  /** Replaces the instruments with a WOPL bank file; a rejected file keeps the instruments. Every voice ends. */
  loadBank(data: Uint8Array): void {
    const w = this.wasm, bytes = inputBytes(data, MAX_BANK_BYTES, 'bank length');
    const at = w.fm_buffer(bytes.byteLength);
    if (!at) throw new Error('Bank buffer allocation failed');
    new Uint8Array(w.memory.buffer, at, bytes.byteLength).set(bytes);
    if (!w.fm_load_bank(at, bytes.byteLength)) throw new Error('Invalid FM bank: not a WOPL file');
    this.current = -1;
  }
  /** The General MIDI programs on bank 0 and the percussion of channel 10 as bank 128. */
  presets(): Preset[] {
    return [...GM_PROGRAMS.map((name, program) => ({ bank: 0, program, name })), { bank: 128, program: 0, name: 'Percussion' }];
  }
  maxVoices(): number { return this.wasm.fm_chips() * 18; }
  /** VERIFIED: FFh's libADLMIDI reset (adl_rt_resetState, adlmidi_midiplay.cpp) resets the controllers but keeps each channel's bank and program, so
   *  the General MIDI state's bank 0, program 1 follows it here. */
  message(status: number, data1: number, data2: number): void {
    this.wasm.fm_message(status, data1, data2);
    if (status !== MIDI_RESET) return;
    for (let channel = 0; channel < 16; channel++) {
      this.wasm.fm_message(0xb0 | channel, 0, 0);
      this.wasm.fm_message(0xb0 | channel, 32, 0);
      this.wasm.fm_message(0xc0 | channel, 0, 0);
    }
  }
  /** libADLMIDI's realTime_SysEx receives the message (fm.cpp fm_sysex): GM System On and Off, the GS reset and its
   *  rhythm part assignment, XG System On, GM Master Volume. A reset first resets as FFh does, since libADLMIDI's own
   *  keeps the voices sounding and each channel's bank and program. */
  sysex(bytes: Uint8Array, offset: number, length: number): void {
    if (isResetMessage(bytes, offset, length)) this.message(MIDI_RESET, 0, 0);
    this.heap.write(this.sysexAt, bytes, offset, length);
    if (!this.wasm.fm_sysex(length)) throw new Error('The FM synthesizer rejected a SysEx message');
  }
  /** Bank 128 is the percussion, which plays on channel 10 only; other banks go out as bank select and program. */
  setPreset(channel: number, bank: number, program: number): boolean {
    if (bank === 128) {
      if (channel !== DRUMS) return false;
      this.wasm.fm_message(0xc0 | channel, program, 0);
      return true;
    }
    if (bank !== 0) return false;
    this.wasm.fm_message(0xb0 | channel, 0, 0);
    this.wasm.fm_message(0xb0 | channel, 32, 0);
    this.wasm.fm_message(0xc0 | channel, program, 0);
    return true;
  }
  render(left: Float32Array, right: Float32Array, at: number, n: number): void {
    this.wasm.fm_render(n);
    this.output.copy(left, right, at, n, FM_GAIN);
  }
  voices(): number { return this.wasm.fm_voices(); }
  close(): void { this.wasm.fm_message(MIDI_RESET & 0xff, 0, 0); }
}
