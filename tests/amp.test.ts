import assert from 'node:assert/strict';
import test from 'node:test';
import { bend, NoteGate } from '../src/amp.ts';
import { OfflineSynth } from '../src/offline.ts';
import { soundfont } from './fixtures.ts';

const baseUrl = new URL('../dist/', import.meta.url);
const RATE = 48000;
const on = [0x90, 60, 100], off = [0x80, 60, 0];

/** Renders frames of note 60 on the sine SoundFont: events are [seconds, bytes]; amp is the output envelope or none. */
async function render(frames: number, events: [number, number[]][], amp?: Parameters<OfflineSynth['setAmpEnvelope']>[0]) {
  // Voices release over a second, so the amp's release has sound to shape.
  const s = await OfflineSynth.create({ baseUrl, soundfont: soundfont(0), sampleRate: RATE });
  try {
    if (amp !== undefined) s.setAmpEnvelope(amp);
    for (const [time, bytes] of events) s.sendMidi(bytes, time);
    return s.render(frames).left;
  } finally { s.close(); }
}

test('bend is straight at 0, fast first above 0, slow first below, and spans 0 to 1', () => {
  for (const curve of [-1, -0.3, 0, 0.5, 1]) { assert.ok(Math.abs(bend(0, curve)) < 1e-12); assert.ok(Math.abs(bend(1, curve) - 1) < 1e-12); }
  assert.equal(bend(0.25, 0), 0.25);
  assert.ok(bend(0.5, 0.5) > 0.5 && bend(0.5, -0.5) < 0.5);
});

test('the note gate opens on the first key, holds pedalled notes, and closes on the last note or a channel reset', () => {
  const gate = new NoteGate();
  gate.message(0x90, 60, 100); gate.message(0x91, 64, 90);
  gate.message(0x80, 60, 0); assert.equal(gate.open, true);
  gate.message(0x91, 64, 0); assert.equal(gate.open, false, 'a note on at velocity 0 is a note off');
  gate.message(0xb2, 64, 127); gate.message(0x92, 67, 80); gate.message(0x82, 67, 0);
  assert.equal(gate.open, true, 'the sustain pedal holds a released note');
  gate.message(0xb2, 64, 0); assert.equal(gate.open, false);
  gate.message(0x93, 70, 80); gate.message(0xb3, 123, 0); assert.equal(gate.open, false, 'All Notes Off ends the channel');
  gate.message(0xb4, 64, 127); gate.message(0x94, 72, 80); gate.message(0xb4, 123, 0);
  assert.equal(gate.open, true, 'under a held pedal All Notes Off leaves the notes sounding');
  gate.message(0xb4, 120, 0); assert.equal(gate.open, false, 'All Sound Off ends them');
  gate.message(0x93, 70, 80); gate.clear(); assert.equal(gate.open, false);
});

test('the amp ramps the output in over its attack and out over its release, then holds silence', async () => {
  const events: [number, number[]][] = [[0, on], [0.25, off]];
  const dry = await render(24000, events);
  const shaped = await render(24000, events, { attack: 0.05, decay: 0, sustain: 1, release: 0.1 });
  for (const i of [100, 1200, 2399]) assert.ok(Math.abs(shaped[i]! - dry[i]! * (i / 2400)) < 1e-6, `attack frame ${i}`);
  for (const i of [2400, 6000, 11999]) assert.equal(shaped[i], dry[i], `sustain frame ${i}`);
  // The gate closes at the note off (frame 12000): the release falls linearly from 1 over 4800 frames.
  for (const i of [12000, 13200, 16799]) assert.ok(Math.abs(shaped[i]! - dry[i]! * (1 - (i - 12000) / 4800)) < 1e-6, `release frame ${i}`);
  assert.ok(dry.subarray(16800, 18000).some(x => Math.abs(x) > 1e-4), 'the voice itself still sounds');
  assert.ok(shaped.subarray(16800).every(x => x === 0), 'the amp ends it');
});

test('a held pedal keeps the gate open; a new envelope keeps the level; null passes the output unchanged', async () => {
  const pedal: [number, number[]][] = [[0, [0xb0, 64, 127]], [0, on], [0.1, off], [0.3, [0xb0, 64, 0]]];
  const dry = await render(24000, pedal);
  const amp = { attack: 0, decay: 0.05, sustain: 0.5, release: 0.05 };
  const shaped = await render(24000, pedal, amp);
  assert.ok(Math.abs(shaped[9600]! - dry[9600]! * 0.5) < 1e-6, 'the pedal holds the sustain after the key is up');
  assert.ok(shaped.subarray(14400 + 2400).every(x => x === 0), 'the pedal up starts the release');
  assert.deepEqual(await render(4800, [[0, on]], null), await render(4800, [[0, on]]));

  const s = await OfflineSynth.create({ baseUrl, soundfont: soundfont(0), sampleRate: RATE });
  try {
    s.setAmpEnvelope(amp); s.sendMidi(on, 0); s.render(9600);
    s.setAmpEnvelope({ ...amp, attack: 1 });
    const after = s.render(480).left, reference = await render(10080, [[0, on]]);
    assert.ok(Math.abs(after[100]! - reference[9700]! * 0.5) < 1e-6, 'no new attack after a tweak');
    assert.throws(() => s.setAmpEnvelope({ ...amp, sustain: 2 }), /amp sustain must be a number in \[0, 1\]/);
  } finally { s.close(); }
});
