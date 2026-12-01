import assert from 'node:assert/strict';
import test from 'node:test';
// @ts-expect-error: the demo's plain JavaScript module carries no types.
import { limitChannels, OUTPUT_CEILING, PeakLimiter } from '../docs/peak-limiter.js';

const SIZE = 64, LAG = SIZE - 1;

/** A repeatable signal: quiet noise with loud bursts up to peak, stereo with independent channels. */
function bursts(frames: number, peak: number) {
  const left = new Float32Array(frames), right = new Float32Array(frames);
  let seed = 7;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 31 - 1; };
  for (let i = 0; i < frames; i++) {
    const loud = Math.floor(i / 3000) % 3 === 1 ? peak : 0.5;
    left[i] = random() * loud; right[i] = random() * loud * 0.7;
  }
  return { left, right };
}

function run(limiter: { process: (...args: unknown[]) => void }, left: Float32Array, right: Float32Array) {
  const outL = new Float32Array(left.length), outR = new Float32Array(left.length);
  limiter.process(left, right, outL, outR, left.length);
  return { outL, outR };
}

test('below the ceiling the limiter passes every sample unchanged, latency frames late', () => {
  const { left, right } = bursts(20000, 0.5);
  const { outL, outR } = run(new PeakLimiter({ ceiling: 0.9 }), left, right);
  for (let i = LAG; i < left.length; i++) { assert.equal(outL[i], left[i - LAG]); assert.equal(outR[i], right[i - LAG]); }
});

test('no output sample exceeds the ceiling, and the gain falls no lower than the delayed frame needs', () => {
  const { left, right } = bursts(48000, 8);
  const limiter = new PeakLimiter({ ceiling: OUTPUT_CEILING });
  // Blocks of the AudioWorklet's 128 frames give the same result as one call.
  const outL = new Float32Array(left.length), outR = new Float32Array(left.length);
  for (let at = 0; at < left.length; at += 128) limiter.process(left.subarray(at), right.subarray(at), outL.subarray(at), outR.subarray(at), 128);
  assert.deepEqual({ outL, outR }, run(new PeakLimiter({ ceiling: OUTPUT_CEILING }), left, right));
  let loudest = 0;
  for (let i = 0; i < left.length; i++) loudest = Math.max(loudest, Math.abs(outL[i]!), Math.abs(outR[i]!));
  assert.ok(loudest <= OUTPUT_CEILING, `peak ${loudest}`);
  assert.ok(loudest > OUTPUT_CEILING * 0.99, 'the bursts reach the ceiling');
});

test('a step into overload ramps the gain down over the lookahead and the release brings it back', () => {
  // Constant levels show the gain directly: 0.5 (no limiting), then 4 (needs 0.25), then 0.5 again.
  const frames = 36000, left = new Float32Array(frames).fill(0.5);
  left.fill(4, 4000, 8000);
  const { outL } = run(new PeakLimiter({ ceiling: 1, release: 0.08 }), left, left);
  const gain = (i: number) => outL[i + LAG]! / left[i]!;
  for (let i = 3000; i < 7000; i++) {
    assert.ok(gain(i) >= gain(i + 1) - 1e-12, `the gain only falls into the burst at ${i}`);
    assert.ok(gain(i) - gain(i + 1) <= 0.75 / SIZE + 1e-9, `no step at ${i}`);
  }
  assert.equal(gain(3999 - SIZE), 1, 'untouched before the lookahead');
  assert.ok(Math.abs(gain(4000) - 0.25) < 1e-6 && Math.abs(gain(7999) - 0.25) < 1e-6);
  // Five release time constants (0.4 s) after the window clears, the gain is back within 1 % of unity.
  assert.ok(gain(8000 + 2 * SIZE + 19200) > 0.99);
  assert.ok(gain(8000) < 0.5, 'the release is gradual');
});

test('limitChannels limits whole channels in place without latency', () => {
  const { left, right } = bursts(30000, 6);
  const ref = run(new PeakLimiter({ ceiling: OUTPUT_CEILING }), left, right);
  const l = left.slice(), r = right.slice();
  limitChannels(l, r, { ceiling: OUTPUT_CEILING });
  for (let i = 0; i < left.length - LAG; i++) { assert.equal(l[i], ref.outL[i + LAG]); assert.equal(r[i], ref.outR[i + LAG]); }
  assert.ok([...l, ...r].every(x => Math.abs(x) <= OUTPUT_CEILING));
  assert.equal(l[0], left[0], 'quiet frames stay where they were');
});
