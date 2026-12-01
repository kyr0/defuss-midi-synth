// Audit the standalone ABI before installing or shipping a rebuilt reactor.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const path = process.argv[2] ?? new URL('../vendor/runtime/fluidsynth.wasm', import.meta.url);
const module = new WebAssembly.Module(await readFile(path));
const allowed = new Set(['env.emscripten_notify_memory_growth', 'wasi_snapshot_preview1.fd_write',
  'wasi_snapshot_preview1.fd_close', 'wasi_snapshot_preview1.fd_seek']);
for (const { module: ns, name, kind } of WebAssembly.Module.imports(module)) {
  assert.ok(kind === 'function' && allowed.has(ns + '.' + name), 'Unexpected FluidSynth import ' + ns + '.' + name);
}
const exports = new Map(WebAssembly.Module.exports(module).map(({ name, kind }) => [name, kind]));
assert.equal(exports.get('memory'), 'memory');
for (const suffix of ['buffer', 'load', 'message', 'set_preset', 'render', 'voices', 'preset_count', 'preset_bank',
  'preset_program', 'preset_name', 'sysex_buffer', 'sysex', 'silence', 'close', 'block_size']) {
  assert.equal(exports.get('synth_' + suffix), 'function', suffix);
}
assert.equal(exports.get('_initialize'), 'function');
console.log('Verified FluidSynth standalone imports and exports');
if (process.argv[3] && process.argv[4]) {
  const { instantiateReactor } = await import('../src/reactor.ts');
  const { writeFile } = await import('node:fs/promises');
  const w = instantiateReactor(module, 'fluidsynth').exports;
  w._initialize();
  const sf2 = await readFile(process.argv[3]), at = w.synth_buffer(sf2.length);
  assert.ok(at);
  new Uint8Array(w.memory.buffer, at, sf2.length).set(sf2);
  assert.equal(w.synth_load(at, sf2.length, 48000, -14, 256), 1);
  assert.equal(w.synth_block_size(), 64);
  const stereo = [];
  for (let i = 0; i < 512; i++) {
    if (i === 0) w.synth_message(0x90, 60, 100);
    if (i === 19) w.synth_message(0xe0, 0, 80);
    if (i === 51) w.synth_message(0x99, 38, 90);
    if (i === 129) w.synth_message(0x80, 60, 0);
    const n = i % 3 === 0 ? 61 : 128, offset = w.synth_render(n);
    const pcm = new Float32Array(w.memory.buffer, offset, n * 2);
    for (let j = 0; j < n; j++) stereo.push(pcm[j], pcm[n+j]);
  }
  w.synth_close();
  await writeFile(process.argv[4], Buffer.from(Float32Array.from(stereo).buffer));
}
