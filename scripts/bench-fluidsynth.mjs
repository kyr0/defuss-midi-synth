// Fixed live voice counts, using the test SF2's looped sample; time the complete offline render path.
import assert from 'node:assert/strict';
import { cpus } from 'node:os';
import { soundfont } from '../tests/fixtures.ts';
import { OfflineSynth } from '../dist/offline.js';
const results = [];
for (const polyphony of [32,128,256]) {
  const synth = await OfflineSynth.create({ engine: 'fluidsynth', soundfont: soundfont(), maxVoices: polyphony, sampleRate: 48000 });
  try {
    for (let i = 0; i < polyphony; i++) {
      const ch = Math.floor(i / 64), note = 32 + i % 64;
      synth.sendMidi([0xb0 | ch, 91, 100, 93, 100, 0x90 | ch, note, 80], 0);
    }
    const l = new Float32Array(128), r = l.slice();
    for (let i = 0; i < 375; i++) synth.renderInto(l,r);
    assert.equal(synth.engine.voices(), polyphony);
    const runs = [];
    for (let run = 0; run < 5; run++) {
      const start = performance.now();
      for (let i = 0; i < 1875; i++) synth.renderInto(l,r);
      runs.push(performance.now()-start);
      assert.equal(synth.engine.voices(), polyphony);
    }
    runs.sort((a,b) => a-b);
    results.push({ voices: polyphony, medianMsPer5Seconds: runs[2], realtimeMultiple: 5000 / runs[2] });
  } finally { synth.close(); }
}
console.log(JSON.stringify({ runtime: process.version, cpu: cpus()[0]?.model, results },null,2));
