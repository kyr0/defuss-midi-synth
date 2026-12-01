/** Compares each ECW SF3 (scripts/ecw-to-sf3.py) on FluidSynth with its waveset on the sb-pci128 core, both from the
 *  built package (run `bun run build` first): for every General MIDI program at keys 48, 60 and 72 and for drum kit 0,
 *  the pitch offset in cents (cross-correlation of log-frequency spectra), the level and the envelope's course over
 *  2.5 s with the key released at 1.2 s. Writes output/ecw-sf3-compare.json; exits non-zero when a melodic pitch is
 *  off by more than 5 cents. Run: node scripts/ecw-sf3-compare.mjs [2 4 8]; tests/ecw-sf3.test.ts imports compare(). */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { OfflineSynth } from '../dist/offline.js';

const RATE = 48000, SECONDS = 2.5, OFF = 1.2, baseUrl = new URL('../dist/', import.meta.url);

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = -2 * Math.PI / len;
    for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
      const wr = Math.cos(angle * k), wi = Math.sin(angle * k), a = i + k, b = a + len / 2;
      const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
    }
  }
}

/** Magnitude spectrum of 0.1 to 0.6 s (Hann), resampled to 1-cent bins from 80 Hz to 6 kHz, square-rooted. */
function logSpectrum(x) {
  const N = 32768, re = new Float64Array(N), im = new Float64Array(N), from = 0.1 * RATE, n = 0.5 * RATE;
  for (let i = 0; i < n; i++) re[i] = x[from + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
  fft(re, im);
  const bins = Math.round(1200 * Math.log2(6000 / 80)), out = new Float64Array(bins);
  for (let c = 0; c < bins; c++) {
    const f = 80 * 2 ** (c / 1200) * N / RATE, i = Math.floor(f), t = f - i;
    out[c] = Math.sqrt((1 - t) * Math.hypot(re[i], im[i]) + t * Math.hypot(re[i + 1], im[i + 1]));
  }
  return out;
}

/** The shift in cents that best aligns b's spectrum with a's (positive: b is sharp), with parabolic refinement. */
function centsShift(a, b, range = 150) {
  const score = [];
  for (let s = -range; s <= range; s++) {
    let sum = 0;
    for (let c = Math.max(0, -s); c < a.length - Math.max(0, s); c++) sum += a[c] * b[c + s];
    score.push(sum);
  }
  const i = score.indexOf(Math.max(...score)), l = score[i - 1] ?? score[i], r = score[i + 1] ?? score[i];
  const denom = l - 2 * score[i] + r;
  return { cents: i - range + (denom ? 0.5 * (l - r) / denom : 0), sharpness: score[i] / (score.reduce((x, y) => x + y, 0) / score.length) };
}

const db = x => 20 * Math.log10(Math.max(x, 1e-9));
/** RMS (dB) over 50 ms frames. */
function course(x) {
  const frame = RATE / 20, out = [];
  for (let at = 0; at + frame <= x.length; at += frame) {
    let sum = 0;
    for (let i = at; i < at + frame; i++) sum += x[i] * x[i];
    out.push(db(Math.sqrt(sum / frame)));
  }
  return out;
}

/** Event times are absolute: case n of both synthesizers starts at n * SECONDS. */
async function render(synth, base, channel, program, key) {
  synth.sendMidi([0xb0 | channel, 120, 0], base);
  synth.sendMidi([0xff], base);
  synth.sendMidi([0xc0 | channel, program], base);
  synth.sendMidi([0x90 | channel, key, 100], base + 0.01);
  synth.sendMidi([0x80 | channel, key, 0], base + OFF);
  const { left, right } = synth.render(Math.round(SECONDS * RATE));
  return left.map((l, i) => (l + right[i]) / 2);
}

/** Every General MIDI program at keys 48, 60 and 72, and drum kit 0 from key 35 to 81. */
export const ALL_CASES = [...Array(128).keys()].flatMap(program => [48, 60, 72].map(key => ({ channel: 0, program, key })))
  .concat([...Array(47).keys()].map(i => ({ channel: 9, program: 0, key: 35 + i })));

/** Renders cases on the core and on FluidSynth with the waveset's SF3; rows per case and a summary. */
export async function compare(size, cases = ALL_CASES) {
  const sf3 = readFileSync(new URL(`../docs/soundcards/sb128_EAPCI${size}M.sf3`, import.meta.url));
  const assets = size === 2 ? 'assets/profiles/sb-pci128.dspack' : `assets/profiles/sb-pci128-${size}m.dspack`;
  const core = await OfflineSynth.create({ baseUrl, sampleRate: RATE, engine: 'sb-pci128', profileSources: { 'sb-pci128': { assets } } });
  const fluid = await OfflineSynth.create({ baseUrl, sampleRate: RATE, engine: 'fluidsynth', soundfont: sf3 });
  const rows = [];
  for (const [n, { channel, program, key }] of cases.entries()) {
    // Each case starts from All Sound Off and a system reset.
    const [a, b] = [await render(core, n * SECONDS, channel, program, key), await render(fluid, n * SECONDS, channel, program, key)];
    const ca = course(a), cb = course(b), peakA = Math.max(...ca);
    if (peakA < -70) { rows.push({ channel, program, key, silent: 'core', sf3Peak: Math.max(...cb) }); continue; }
    const shift = centsShift(logSpectrum(a), logSpectrum(b));
    const audible = ca.map((v, i) => [v, cb[i]]).filter(([v]) => v > peakA - 40);
    rows.push({ channel, program, key, cents: +shift.cents.toFixed(2), sharpness: +shift.sharpness.toFixed(2),
      levelDb: +(Math.max(...cb) - peakA).toFixed(2), course: audible.map(([v, w]) => +(w - v).toFixed(1)) });
  }
  core.close(); fluid.close();
  const melodic = rows.filter(r => r.channel === 0 && r.cents !== undefined && r.sharpness > 1.5);
  const levels = rows.filter(r => r.levelDb !== undefined).map(r => r.levelDb).sort((x, y) => x - y);
  const median = levels[levels.length >> 1];
  const envelope = rows.filter(r => r.course).map(r => r.course.reduce((s, d) => s + Math.abs(d - r.levelDb), 0) / Math.max(1, r.course.length)).sort((x, y) => x - y);
  const worst = [...melodic].sort((x, y) => Math.abs(y.cents) - Math.abs(x.cents)).slice(0, 5);
  const summary = { cases: rows.length, compared: melodic.length, silentOnCore: rows.filter(r => r.silent).length,
    maxAbsCents: Math.max(...melodic.map(r => Math.abs(r.cents))), worst: worst.map(r => `${r.program}@${r.key}: ${r.cents}`),
    levelMedianDb: median, levelSpreadDb: [levels[Math.floor(levels.length * 0.05)] - median, levels[Math.floor(levels.length * 0.95)] - median],
    envelopeMedianDb: envelope[envelope.length >> 1], envelope90Db: envelope[Math.floor(envelope.length * 0.9)] };
  return { summary, rows };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const report = {};
  let failed = false;
  const sizes = process.argv.slice(2).map(Number).filter(Boolean);
  for (const size of sizes.length ? sizes : [2, 4, 8]) {
    const result = await compare(size);
    if (result.summary.maxAbsCents > 5) failed = true;
    report[`EAPCI${size}M`] = result;
    console.log(`EAPCI${size}M`, JSON.stringify(result.summary));
  }
  mkdirSync(new URL('../output/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../output/ecw-sf3-compare.json', import.meta.url), JSON.stringify(report, null, 1));
  process.exit(failed ? 1 : 0);
}
