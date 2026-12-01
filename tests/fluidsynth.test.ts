import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { instantiateReactor } from '../src/reactor.ts';
import { soundFontVersion, type FluidSynthExports } from '../src/voices.ts';
import { OfflineSynth } from '../src/offline.ts';
import { readBytes } from '../src/assets.ts';
import { midiFixture, pitch, soundfont } from './fixtures.ts';

const baseUrl = new URL('../dist/', import.meta.url);
const peak = (pcm: Float32Array) => pcm.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
const on = [0x90, 60, 100];
const options = { baseUrl, engine: 'fluidsynth' as const, soundfont: soundfont() };

test('FluidSynth loads lazily, independently of TinySoundFont, and chases a playing file', async () => {
  const modules: string[] = [];
  const s = await OfflineSynth.create({ baseUrl, readWasm: url => { modules.push(url.pathname); return readBytes(url); } });
  try {
    assert.equal(s.info.kind, 'soundfont');
    assert.equal(modules.length, 1);
    s.loadMidi(midiFixture()); s.play(); s.render(2003);
    const pos = s.engine.playbackInfo().position;
    await Promise.all([s.useEngine('fluidsynth'), s.useEngine('fluidsynth')]);
    assert.deepEqual(modules.map(p => p.split('/').pop()), ['midi-synth.wasm', 'fluidsynth.wasm']);
    assert.equal(s.info.engine, 'FluidSynth 2.6.3');
    assert.equal(s.info.profile, undefined);
    assert.equal(s.info.presets.length, 136);
    assert.equal(s.engine.playbackInfo().position, pos);
    assert.ok(peak(s.render(512).left) > 0.001);
    const next = s.engine.playbackInfo().position;
    s.sendMidi([0xb0,1,87], 4);
    const queued = s.session.stats().queuedEvents;
    assert.equal(queued, 1);
    await assert.rejects(s.loadSoundFont(Uint8Array.of(1, 2, 3), 'fluidsynth'), /Invalid SoundFont/);
    assert.equal(s.engine.playbackInfo().position, next);
    assert.equal(s.session.stats().queuedEvents, queued);
    assert.ok(peak(s.render(256).left) > 0.001);
    const beforeSwap = s.engine.playbackInfo().position;
    assert.ok(beforeSwap > next);
    const sf = soundfont();
    assert.equal((await s.useSoundFont(sf, 'fluidsynth')).presets.length, 3);
    assert.equal(s.engine.playbackInfo().position, beforeSwap);
    assert.equal((await s.useEngine('soundfont')).presets.length, 136);
    assert.equal((await s.useEngine('fluidsynth')).presets.length, 3);
    assert.equal(modules.length, 2);
  } finally { s.close(); }
});

test('same-sized SF2 replacement uses the new PCM while another instance keeps its own samples', async () => {
  const [s, other] = await Promise.all([OfflineSynth.create(options), OfflineSynth.create(options)]);
  try {
    const changed = soundfont();
    const smpl = Buffer.from(changed.buffer as ArrayBuffer).indexOf('smpl') + 8;
    assert.ok(smpl > 8);
    const view = new DataView(changed.buffer as ArrayBuffer);
    for (let i = 0; i < 1000; i++) view.setInt16(smpl + i*2, Math.round(16000*Math.sin(i*2*Math.PI/25)), true);
    for (const [font, hz] of [[changed, 1920], [options.soundfont, 480], [changed, 1920]] as const) {
      await s.loadSoundFont(font, 'fluidsynth');
      s.sendMidi(on, s.session.frame / 48000);
      assert.ok(Math.abs(pitch(s.render(4800).left.slice(1200)) - hz) < 1);
    }
    other.sendMidi(on, 0);
    assert.ok(Math.abs(pitch(other.render(4800).left.slice(1200)) - 480) < 1);
  } finally { s.close(); other.close(); }
});

test('events use the internal 64-frame grid and PCM is independent of host render partition', async () => {
  const [a, b, quiet] = await Promise.all([OfflineSynth.create(options), OfflineSynth.create(options), OfflineSynth.create(options)]);
  try {
    for (const s of [a, b]) s.sendMidi(on, 13 / 48000);
    const pcm = a.render(1000), l = new Float32Array(1000), r = l.slice();
    let at = 0;
    for (const n of [1,12,17,51,3,111,244,561]) {
      b.renderInto(l.subarray(at, at+n), r.subarray(at, at+n)); at += n;
    }
    assert.deepEqual(l, pcm.left); assert.deepEqual(r, pcm.right);
    assert.deepEqual(l.slice(0,64), quiet.render(64).left);
    assert.ok(peak(l.subarray(64)) > 0.001 && l.every(Number.isFinite) && r.every(Number.isFinite));
  } finally { a.close(); b.close(); quiet.close(); }
});

test('FluidSynth handles MIDI, percussion on a melodic channel, master volume, and hard panic', async () => {
  const s = await OfflineSynth.create(options);
  const send = (bytes: number[]) => s.sendMidi(bytes, s.session.frame / 48000);
  try {
    s.schedule([{time: 0, type: 'preset', channel: 3, bank: 128, program: 0}]);
    send([0x93,60,100]);
    assert.ok(Math.abs(pitch(s.render(2400).left.slice(500)) - 960) < 2);
    send([0xb3,64,127,0x83,60,0,0xd3,64,0xa3,60,70,0xb3,101,0,100,0,6,12,0xe3,127,127]);
    assert.ok(pitch(s.render(4800).left.slice(2400)) > 1800);
    send([0xf0,0x7f,0x7f,4,1,0,0,0xf7]); assert.equal(peak(s.render(493).left), 0);
    send([0xf0,0x7f,0x7f,4,1,127,127,0xf7]); assert.ok(peak(s.render(493).left) > 0.001);
    s.engine.panic(); assert.ok(peak(s.render(1024).left) < 1e-7);
    for (const payload of [[0x7e,127,9,1],[0x7e,127,9,3],[0x41,16,66,18,64,0,127,0,65],[0x43,16,76,0,0,126,0]]) {
      send(on); s.render(2000); assert.ok(s.engine.voices() > 0);
      send([0xf0,...payload,0xf7]); s.render(512); assert.equal(s.engine.voices(), 0);
    }
  } finally { s.close(); }
});

test('effects continue with zero voices and FluidSynth rejects rates beyond its native range', async () => {
  const s = await OfflineSynth.create({baseUrl, engine:'fluidsynth'});
  try {
    s.sendMidi([0xb0,91,127,...on],0);
    s.render(8192); s.sendMidi([0xb0,120,0],8192/48000); s.render(128);
    assert.equal(s.engine.voices(), 0);
    assert.ok(peak(s.render(1024).left) > 1e-6);
  } finally { s.close(); }
  for (const rate of [8000,96000]) {
    const edge = await OfflineSynth.create({...options,sampleRate:rate});
    try { edge.sendMidi(on,0); assert.ok(peak(edge.render(1024).left) > 0.001); } finally { edge.close(); }
  }
  await assert.rejects(OfflineSynth.create({...options,sampleRate:192000}), /8000 to 96000/);
});

test('the reactor bounds SysEx and reuses grown memory on repeated valid and malformed SF2 loads', async () => {
  const module = await WebAssembly.compile(await readFile(new URL('../vendor/runtime/fluidsynth.wasm', import.meta.url)));
  const w = instantiateReactor(module, 'fluidsynth').exports as unknown as FluidSynthExports;
  w._initialize?.();
  const load = (bank: Uint8Array) => {
    const at = w.synth_buffer(bank.length);
    assert.ok(at);
    new Uint8Array(w.memory.buffer, at, bank.length).set(bank);
    return w.synth_load(at, bank.length, 48000, -14, 256);
  };
  const full = await readFile(new URL('../vendor/soundfonts/TimGM6mb.sf2', import.meta.url));
  const broken = full.subarray(0, 256);
  try {
    const initialBytes = w.memory.buffer.byteLength;
    for (let i = 0; i < 4; i++) { assert.equal(load(full), 1); assert.equal(load(broken), 0); }
    const warmBytes = w.memory.buffer.byteLength;
    assert.ok(warmBytes > initialBytes);
    for (let i = 0; i < 4; i++) { assert.equal(load(full), 1); assert.equal(load(broken), 0); }
    assert.equal(w.memory.buffer.byteLength, warmBytes);
    assert.equal(w.synth_preset_count(), 136);
    assert.equal(w.synth_block_size(), 64);
    assert.equal(w.synth_buffer(256 * 1024 * 1024 + 1), 0);
    const bytes = new Uint8Array(w.memory.buffer, w.synth_sysex_buffer(), 65536);
    bytes.fill(0); bytes[0] = 0xf0; bytes[bytes.length - 1] = 0xf7;
    assert.equal(w.synth_sysex(bytes.length), 1);
    assert.equal(w.synth_sysex(bytes.length + 1), 0);
    bytes[1] = 0x80;
    assert.equal(w.synth_sysex(bytes.length), 0);
  } finally { w.synth_close(); }
  assert.equal(w.synth_preset_count(), 0);
});

test('FluidSynth plays SF3: its Ogg Vorbis samples decode to the pitch and level of the SF2 sines', async () => {
  const sf3 = await readFile(new URL('./sines.sf3', import.meta.url));
  const play = async (font: Uint8Array, program: number) => {
    const s = await OfflineSynth.create({ ...options, soundfont: font });
    try {
      s.sendMidi([0xc0, program], 0); s.sendMidi(on, 0);
      const pcm = s.render(9600).left.slice(2400);
      return { presets: s.info.presets.map(p => `${p.bank}:${p.program} ${p.name}`), hz: pitch(pcm), rms: Math.sqrt(pcm.reduce((sum, x) => sum + x * x, 0) / pcm.length) };
    } finally { s.close(); }
  };
  for (const [program, hz] of [[0, 480], [1, 960]]) {
    const compressed = await play(sf3, program), plain = await play(soundfont(), program);
    assert.deepEqual(compressed.presets, ['0:0 Low', '0:1 High', '128:0 Drums']);
    assert.ok(Math.abs(compressed.hz - hz) < 1, `${compressed.hz} Hz`);
    assert.ok(Math.abs(20 * Math.log10(compressed.rms / plain.rms)) < 1, `${compressed.rms} vs ${plain.rms}`);
  }
});

test('TinySoundFont rejects SF3 and keeps its SoundFont; soundFontVersion reads the ifil chunk', async () => {
  const sf3 = await readFile(new URL('./sines.sf3', import.meta.url));
  assert.equal(soundFontVersion(sf3), 3);
  assert.equal(soundFontVersion(soundfont()), 2);
  assert.equal(soundFontVersion(Uint8Array.of(1, 2, 3)), 0);
  await assert.rejects(OfflineSynth.create({ baseUrl, soundfont: sf3 }), /SF3 SoundFonts play on FluidSynth only/);
  const s = await OfflineSynth.create({ baseUrl, soundfont: soundfont() });
  try {
    await assert.rejects(s.loadSoundFont(sf3), /SF3 SoundFonts play on FluidSynth only/);
    assert.equal(s.info.presets.length, 3);
    assert.equal((await s.useSoundFont(sf3, 'fluidsynth')).presets.length, 3);
  } finally { s.close(); }
});
