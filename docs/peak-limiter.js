// A stereo-linked lookahead peak limiter: no output sample exceeds the ceiling. The same code runs in the FX chain's
// AudioWorklet (peak-limiter.worklet.js) and on WAV exports (render.js), so both limit alike.
//
// How it holds the ceiling: each input frame needs the gain ceiling / peak (1 when below). The gain applied to a frame
// that leaves the delay line size - 1 frames after it entered is the average, over the last size frames, of the
// minimum need over the size frames before each. Every term of that average covers the delayed frame, so the gain
// never exceeds its need, and the averaging ramps the gain down over the lookahead instead of stepping it. The release
// then lets the gain rise back exponentially, never above that average. A queue of falling needs finds each window's
// minimum and a running sum the average, so a frame costs the same at any lookahead.

/** −1 dBFS: the chain's final ceiling, a margin for the peaks between samples that a DAC reconstructs. */
export const OUTPUT_CEILING = 10 ** (-1 / 20);
/** Frames of lookahead: 1.3 ms at 48 kHz, enough to ramp the gain down without a click. */
export const LOOKAHEAD = 64;

export class PeakLimiter {
  /** ceiling: the highest sample magnitude; lookahead: frames (the latency is lookahead - 1); release: seconds. */
  constructor({ ceiling = 1, lookahead = LOOKAHEAD, release = .08, sampleRate = 48000 } = {}) {
    this.ceiling = ceiling;
    this.size = lookahead;
    this.left = new Float32Array(lookahead);
    this.right = new Float32Array(lookahead);
    // The window minimum's candidates, a ring from head: frame numbers with rising needs.
    this.queueFrame = new Float64Array(lookahead);
    this.queueNeed = new Float64Array(lookahead);
    this.head = 0;
    this.count = 0;
    this.minima = new Float64Array(lookahead).fill(1);
    this.sum = lookahead;
    this.rise = 1 - Math.exp(-1 / (release * sampleRate));
    this.gain = 1;
    this.frame = 0;
  }
  /** Frames between an input frame and its output. */
  get latency() { return this.size - 1; }
  /** Limits n frames of inLeft/inRight into outLeft/outRight; outputs lag inputs by latency frames. */
  process(inLeft, inRight, outLeft, outRight, n) {
    const { size, ceiling, queueFrame, queueNeed, minima } = this;
    for (let i = 0; i < n; i++) {
      const l = inLeft[i], r = inRight[i], frame = this.frame, slot = frame % size;
      const peak = Math.max(Math.abs(l), Math.abs(r)), need = peak > ceiling ? ceiling / peak : 1;
      if (this.count && queueFrame[this.head] <= frame - size) { this.head = (this.head + 1) % size; this.count--; }
      while (this.count && queueNeed[(this.head + this.count - 1) % size] >= need) this.count--;
      const tail = (this.head + this.count) % size;
      queueFrame[tail] = frame; queueNeed[tail] = need; this.count++;
      const minimum = queueNeed[this.head];
      this.sum += minimum - minima[slot];
      minima[slot] = minimum;
      // Once per lap of the ring the sum restarts exactly, so rounding cannot build up.
      if (slot === size - 1) { this.sum = 0; for (let k = 0; k < size; k++) this.sum += minima[k]; }
      this.gain = Math.min(this.sum / size, this.gain + (1 - this.gain) * this.rise);
      this.left[slot] = l; this.right[slot] = r;
      const out = (frame + 1) % size;
      // The clamp only removes rounding: the gain alone keeps the delayed frame within the ceiling.
      outLeft[i] = Math.max(-ceiling, Math.min(ceiling, this.left[out] * this.gain));
      outRight[i] = Math.max(-ceiling, Math.min(ceiling, this.right[out] * this.gain));
      this.frame++;
    }
  }
}

/** Limits whole channels in place, without latency: the first latency outputs are dropped and the input is flushed
 *  with silence at its end. */
export function limitChannels(left, right, options) {
  const limiter = new PeakLimiter(options), lag = limiter.latency, block = 4096;
  const inL = new Float32Array(block), inR = new Float32Array(block), outL = new Float32Array(block), outR = new Float32Array(block);
  for (let at = 0; at < left.length + lag; at += block) {
    const n = Math.min(block, left.length + lag - at);
    for (let i = 0; i < n; i++) { inL[i] = left[at + i] ?? 0; inR[i] = right[at + i] ?? 0; }
    limiter.process(inL, inR, outL, outR, n);
    // Output i belongs to frame at + i - lag, which this loop has already read.
    for (let i = 0; i < n; i++) {
      const to = at + i - lag;
      if (to >= 0) { left[to] = outL[i]; right[to] = outR[i]; }
    }
  }
}
