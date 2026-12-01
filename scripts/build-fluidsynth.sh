#!/usr/bin/env bash
# Build from the archived, unmodified upstream sources in the release tree.
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in ''|--parity) ;; *) echo "Usage: $0 [--parity]" >&2; exit 2 ;; esac
emcc --version | head -1 | grep -F ' 7.0.1 ' >/dev/null || { echo 'FluidSynth requires Emscripten 7.0.1 (make wasm-docker)' >&2; exit 1; }
mkdir -p tmp vendor/runtime
build=$(mktemp -d "$PWD/tmp/fluidsynth.XXXXXXXX")
trap 'rm -rf "$build"' EXIT
src="$build/source"
mkdir -p "$src/gcem" "$build/pkgconfig"
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const lock = JSON.parse(readFileSync('upstream.lock.json')).fluidSynth;
const sums = JSON.parse(readFileSync('vendor/SHA256SUMS.json'));
for (const {archive} of [lock, lock.gcem]) {
  assert.equal(createHash('sha256').update(readFileSync(archive)).digest('hex'), sums[archive], archive);
}
JS
tar -xzf vendor/sources/fluidsynth-2.6.3.tar.gz -C "$src"
tar -xzf vendor/sources/gcem-1.18.0.tar.gz -C "$src/gcem"
patch -s -d "$src" -p1 < native/fluidsynth/embedded.patch
# SF3: the patched fluid_sffile.c includes stb_vorbis's declarations; its implementation links as its own object.
cp native/fluidsynth/stb_vorbis.c "$src/src/sfloader/stb_vorbis.c"
stb=(-std=c99 -O2 -DNDEBUG -DSTB_VORBIS_NO_STDIO -DSTB_VORBIS_NO_PUSHDATA_API -c native/fluidsynth/stb_vorbis.c)
export PKG_CONFIG_LIBDIR="$build/pkgconfig"
unset PKG_CONFIG_PATH
flags=(-DBUILD_SHARED_LIBS=OFF -Dosal=embedded -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_FLAGS_RELEASE='-O2 -DNDEBUG -DFLUID_SF3_STB_VORBIS'
  -DCMAKE_CXX_FLAGS_RELEASE='-O2 -DNDEBUG' -DCMAKE_POLICY_VERSION_MINIMUM=3.5)
for feature in alsa aufile dbus ipv6 jack ladspa libsndfile midishare opensles oboe network oss dsound wasapi waveout winmidi sdl3 pulseaudio pipewire readline threads openmp native-dls signalsmith portaudio systemd; do
  flags+=("-Denable-$feature=OFF")
done
emcmake cmake -S "$src" -B "$build/wasm" "${flags[@]}"
cmake --build "$build/wasm" --target libfluidsynth --parallel 4
exports=_synth_buffer,_synth_load,_synth_message,_synth_set_preset,_synth_render,_synth_voices,_synth_preset_count,_synth_preset_bank,_synth_preset_program,_synth_preset_name,_synth_sysex_buffer,_synth_sysex,_synth_close,_synth_block_size,_synth_silence
emcc -std=c99 -O2 -I"$src/include" -I"$build/wasm/include" -c native/fluidsynth/bridge.c -o "$build/bridge.o"
emcc "${stb[@]}" -o "$build/stb_vorbis.o"
em++ -O2 --no-entry "$build/bridge.o" "$build/stb_vorbis.o" "$build/wasm/src/libfluidsynth.a" -sSTANDALONE_WASM=1 -sALLOW_MEMORY_GROWTH=1 \
  -sINITIAL_MEMORY=16777216 -sABORTING_MALLOC=0 -sFILESYSTEM=0 -sERROR_ON_UNDEFINED_SYMBOLS=1 \
  -sEXPORTED_FUNCTIONS="$exports" -o "$build/fluidsynth.wasm"
node scripts/check-fluidsynth.mjs "$build/fluidsynth.wasm"
if [[ ${1:-} == --parity ]]; then
  cmake -S "$src" -B "$build/native" "${flags[@]}"
  cmake --build "$build/native" --target libfluidsynth --parallel 4
  cc -std=c99 -O2 -I"$src/include" -I"$build/native/include" -c native/fluidsynth/bridge.c -o "$build/bridge-native.o"
  cc -std=c99 -O2 -c scripts/fluidsynth-reference.c -o "$build/reference.o"
  cc "${stb[@]}" -o "$build/stb_vorbis-native.o"
  c++ "$build/reference.o" "$build/bridge-native.o" "$build/stb_vorbis-native.o" "$build/native/src/libfluidsynth.a" -lm -o "$build/reference"
  font=vendor/soundfonts/TimGM6mb.sf2
  if [[ ! -f $font ]]; then
    font="$build/TimGM6mb.sf2"
    node -e "require('fs').writeFileSync(process.argv[1], require('zlib').brotliDecompressSync(require('fs').readFileSync('dist/assets/TimGM6mb.sf2.br')))" "$font"
  fi
  "$build/reference" "$font" > "$build/native.pcm"
  node --experimental-transform-types scripts/check-fluidsynth.mjs "$build/fluidsynth.wasm" "$font" "$build/wasm.pcm"
  python3 scripts/check-fluid-parity.py "$build/native.pcm" "$build/wasm.pcm"
fi
cp "$build/fluidsynth.wasm" vendor/runtime/fluidsynth.wasm
