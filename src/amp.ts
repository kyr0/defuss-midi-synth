/** The output amp: an ADSR on the whole synthesizer's output, keyed by the notes that sound. The gate opens when the
 *  first key goes down and closes when the last note ends (its key up and no sustain pedal holding it); the attack
 *  rises from the level reached, the release falls from it. A song therefore fades in at its first note and out after
 *  its last, and live playing shapes each phrase.
 *
 *  Why on the output and not per voice: VERIFIED: TinySoundFont, libADLMIDI and the hardware cores take no envelope
 *  override, and FluidSynth applies SoundFont NRPNs (MSB 120) as offsets to each instrument's own envelope
 *  (fluid_synth.c, fluid_synth_set_gen_LOCAL, in the pinned 2.6.3 archive), so one gain stage is the only shape every
 *  engine plays the same way. */
export interface AmpEnvelope {
  /** Seconds from the level at the gate's opening to full level. */
  attack: number;
  /** Seconds from full level to the sustain level. */
  decay: number;
  /** The level, 0 to 1, held while the gate stays open. */
  sustain: number;
  /** Seconds from the level at the gate's closing to silence. */
  release: number;
  /** Bends, -1 to 1: 0 straight, above 0 fast first, below 0 slow first (as defuss-shadcn's ADSR envelope draws them). */
  attackCurve?: number;
  decayCurve?: number;
  releaseCurve?: number;
}
const MAX_TIME = 32;

/** A validated copy; a RangeError names the field out of range. */
export function ampEnvelope(envelope: AmpEnvelope): Required<AmpEnvelope> {
  const field = (key: keyof AmpEnvelope, min: number, max: number, fallback?: number): number => {
    const value = envelope[key] ?? fallback;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new RangeError(`amp ${key} must be a number in [${min}, ${max}]`);
    return value;
  };
  return { attack: field('attack', 0, MAX_TIME), decay: field('decay', 0, MAX_TIME), sustain: field('sustain', 0, 1), release: field('release', 0, MAX_TIME),
    attackCurve: field('attackCurve', -1, 1, 0), decayCurve: field('decayCurve', -1, 1, 0), releaseCurve: field('releaseCurve', -1, 1, 0) };
}

/** The share of a slope covered at t (0 to 1) with a bend: defuss-shadcn envelope's shape(), so the sound follows the
 *  curve on screen. */
export function bend(t: number, curve: number): number {
  const k = curve * 8;
  return Math.abs(k) < 1e-4 ? t : (1 - Math.exp(-k * t)) / (1 - Math.exp(-k));
}

/** Which notes sound, from the messages the engine plays: keys down and notes the sustain pedal (CC 64) holds. */
export class NoteGate {
  private readonly down = new Uint8Array(16 * 128);
  private readonly held = new Uint8Array(16 * 128);
  private readonly pedal = new Uint8Array(16);
  private count = 0;
  get open(): boolean { return this.count > 0; }
  /** Status byte and data bytes of a channel message; MIDI_RESET (0xff) and anything else are ignored by the caller. */
  message(status: number, data1: number, data2: number): void {
    const kind = status & 0xf0, channel = status & 0x0f, key = channel << 7 | (data1 & 0x7f);
    if (kind === 0x90 && data2 > 0) {
      if (!this.down[key] && !this.held[key]) this.count++;
      this.down[key] = 1; this.held[key] = 0;
    } else if (kind === 0x80 || kind === 0x90) {
      if (!this.down[key]) return;
      this.down[key] = 0;
      if (this.pedal[channel]) this.held[key] = 1; else this.count--;
    } else if (kind === 0xb0 && data1 === 64) {
      this.pedal[channel] = data2 >= 64 ? 1 : 0;
      if (!this.pedal[channel]) this.release(channel, this.held);
    } else if (kind === 0xb0 && data1 === 123 && this.pedal[channel]) {
      // All Notes Off under a held pedal: the notes keep sounding until the pedal lifts, as MIDI 1.0 has it.
      for (let key = channel << 7; key < (channel + 1) << 7; key++) if (this.down[key]) { this.down[key] = 0; this.held[key] = 1; }
    } else if (kind === 0xb0 && (data1 === 120 || data1 === 123)) {
      this.release(channel, this.down); this.release(channel, this.held);
    }
  }
  private release(channel: number, notes: Uint8Array): void {
    for (let key = channel << 7; key < (channel + 1) << 7; key++) if (notes[key]) { notes[key] = 0; this.count--; }
  }
  /** Every note ends and every pedal lifts: a reset, a stop, a seek. */
  clear(): void { this.down.fill(0); this.held.fill(0); this.pedal.fill(0); this.count = 0; }
}

type Stage = 'idle' | 'attack' | 'decay' | 'sustain' | 'release';
/** The ADSR's level, advanced frame by frame and multiplied into the output. */
export class AmpStage {
  private stage: Stage;
  /** Frames into the stage: counted, not summed in seconds, so a stage ends on its exact frame. */
  private frames = 0;
  private from = 0;
  private level: number;
  /** The ADSR; a new one keeps the stage and level reached. */
  envelope: Required<AmpEnvelope>;
  /** open: whether notes sound already, so an amp switched on mid-song starts at the sustain level, not a fade-in. */
  constructor(envelope: Required<AmpEnvelope>, private readonly sampleRate: number, private gate = false) {
    this.envelope = envelope;
    this.stage = gate ? 'sustain' : 'idle';
    this.level = gate ? envelope.sustain : 0;
  }
  /** Multiplies frames at..at+n of left and right by the level; open is the gate for these frames. */
  apply(open: boolean, left: Float32Array, right: Float32Array, at: number, n: number): void {
    if (open !== this.gate) {
      this.gate = open;
      this.stage = open ? 'attack' : 'release';
      this.from = this.level; this.frames = 0;
    }
    for (let i = at; i < at + n; i++) {
      const level = this.next();
      left[i]! *= level; right[i]! *= level;
    }
  }
  private next(): number {
    const e = this.envelope, time = this.frames / this.sampleRate;
    if (this.stage === 'attack') {
      if (time < e.attack) { this.frames++; return this.level = this.from + (1 - this.from) * bend(time / e.attack, e.attackCurve); }
      this.stage = 'decay'; this.frames = 0;
      return this.next();
    }
    if (this.stage === 'decay') {
      if (time < e.decay) { this.frames++; return this.level = 1 + (e.sustain - 1) * bend(time / e.decay, e.decayCurve); }
      this.stage = 'sustain';
    }
    if (this.stage === 'sustain') return this.level = e.sustain;
    if (this.stage === 'release') {
      if (time < e.release && this.from > 0) { this.frames++; return this.level = this.from * (1 - bend(time / e.release, e.releaseCurve)); }
      this.stage = 'idle';
    }
    return this.level = 0;
  }
}
