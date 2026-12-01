import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
// @ts-expect-error: the comparison script is plain JavaScript without types.
import { compare } from '../scripts/ecw-sf3-compare.mjs';
import { soundFontVersion } from '../src/voices.ts';

// Programs with one and two layers, a fixed-pitch and a quarter-tone patch (124), and drums.
const CASES = [0, 24, 48, 56, 73, 80, 115, 124].flatMap(program => [48, 72].map(key => ({ channel: 0, program, key })))
  .concat([36, 38, 42, 49].map(key => ({ channel: 9, program: 0, key })));

for (const size of [2, 4, 8]) {
  test(`the ${size} MB ECW SF3 plays on FluidSynth at the sb-pci128 core's pitch and level`, async () => {
    assert.equal(soundFontVersion(readFileSync(new URL(`../docs/soundcards/sb128_EAPCI${size}M.sf3`, import.meta.url))), 3);
    const { summary, rows } = await compare(size, CASES);
    assert.equal(summary.silentOnCore, 0);
    assert.ok(rows.every((r: { levelDb?: number }) => r.levelDb !== undefined && r.levelDb > -30), 'every case sounds on both');
    assert.ok(summary.compared >= 12 && summary.maxAbsCents <= 5, JSON.stringify(summary));
    // Each sound keeps its level relative to the others within 6 dB of the core's balance (scripts/ecw-sf3-compare.mjs
    // measured the 5th to 95th percentiles of all 431 cases within -0.9 and +2.0 dB).
    const levels = rows.map((r: { levelDb: number }) => r.levelDb).sort((a: number, b: number) => a - b);
    const median = levels[levels.length >> 1];
    assert.ok(levels.every((l: number) => Math.abs(l - median) < 6), JSON.stringify(levels));
  });
}
