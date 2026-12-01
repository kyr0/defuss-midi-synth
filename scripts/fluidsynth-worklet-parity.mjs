import assert from 'node:assert/strict';
import { OfflineSynth } from '../dist/offline.js';
import { soundfont } from '../tests/fixtures.ts';

/** Compare Chromium's actual AudioWorklet samples with Node's public offline renderer. */
export async function checkFluidSynthWorklet(page) {
  const events = [
    { type: 'noteOn', time: 13/48000, channel: 0, note: 60, velocity: 100 },
    { type: 'pitchBend', time: 0.03, channel: 0, value: 10000 },
    { type: 'noteOff', time: 0.08, channel: 0, note: 60 },
  ];
  const frames = 8192, font = soundfont();
  const actual = await page.evaluate(async ({ bytes, events, frames }) => {
    const { MidiSynth } = await import('./synth/index.js');
    const context = new OfflineAudioContext(2, frames, 48000);
    const synth = await MidiSynth.create({ context, baseUrl: new URL('./synth/', location.href),
      engine: 'fluidsynth', soundfont: Uint8Array.from(bytes) });
    await synth.schedule(events);
    const buffer = await context.startRendering();
    return [Array.from(buffer.getChannelData(0)), Array.from(buffer.getChannelData(1))];
  }, { bytes: Array.from(font), events, frames });
  const offline = await OfflineSynth.create({ engine: 'fluidsynth', soundfont: font, sampleRate: 48000 });
  try {
    offline.schedule(events);
    const { left, right } = offline.render(frames);
    assert.ok(left.some(x => Math.abs(x) > 0.01));
    assert.deepEqual(actual[0], Array.from(left));
    assert.deepEqual(actual[1], Array.from(right));
  } finally { offline.close(); }
  return frames;
}
