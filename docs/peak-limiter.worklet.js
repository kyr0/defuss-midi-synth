// The FX chain's peak limiters (peak-limiter.js) in the audio thread: stereo in, stereo out, processorOptions
// { ceiling, lookahead, release }.
import { PeakLimiter } from './peak-limiter.js';

class PeakLimiterProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.limiter = new PeakLimiter({ ...options.processorOptions, sampleRate });
    this.silence = new Float32Array(128);
  }
  process(inputs, outputs) {
    const input = inputs[0], [left, right] = outputs[0];
    if (this.silence.length < left.length) this.silence = new Float32Array(left.length);
    // No input (nothing connected yet): limit silence, so the delay line drains.
    const inLeft = input[0] ?? this.silence, inRight = input[1] ?? inLeft;
    this.limiter.process(inLeft, inRight, left, right, left.length);
    return true;
  }
}
registerProcessor('peak-limiter', PeakLimiterProcessor);
