# /// script
# requires-python = ">=3.10"
# dependencies = ["soundfile==0.14.0", "numpy==2.5.5"]
# ///
"""Converts the Sound Blaster PCI 128's ECW wavesets into SF3 SoundFonts, through the WAV samples the sb-pci128 core
plays. Run at the project root:

    UV_CACHE_DIR="$TMPDIR/uv-cache" uv run scripts/ecw-to-sf3.py [docs/soundcards/sb128_EAPCI2M.ECW ...]

For each waveset it writes output/ecw-wav/<waveset>/*.wav (16-bit mono at 22,050 Hz, each with a smpl chunk holding
its loop and root key), docs/soundcards/<waveset>.sf3 and output/ecw-sf3/<waveset>.json (what went in).

The instrument choice, sample choice, tuning and loop follow native/profiles/pci128.c line for line, so the SF3 plays
what the core plays: bank map -> patch map -> instrument (key splits, one or two layers) -> patch -> sample header.
Each sample is rendered as the core's voice reads it at a step of exactly one: the attack verbatim, then the loop with
the core's linear interpolation. A loop whose length is not a whole number of samples (the wavesets count in 1/16
sample) is repeated until it is, so no loop is rounded and no pitch shifts. The envelope shapes are the core's
reconstruction fitted onto the SoundFont's envelope: the core's segments are linear in amplitude, the SoundFont's
decay and release linear in decibels, so hold, decay and release are chosen to follow the core's short-time energy.
"""
import functools
import io
import json
import math
import struct
import sys
from pathlib import Path

import numpy as np
import soundfile

RATE = 22050
PITCH_OFFSET = 5.19          # pci128.c: semitones that put the programs on MIDI note frequencies at 22,050 Hz
TICK = 256 / RATE            # pci128.c: the envelope clock
INVALID = 0xffff
VORBIS_QUALITY = 0.0         # libsndfile compression level: 0 is Vorbis quality 1.0, the highest
EMU_ATTENUATION = 0.4        # FluidSynth 2.6.3 fluid_defsfont.c: the attenuation generator is scaled by 0.4 at load
MIN_LOOP = 64                # frames: shorter loops are repeated, so the player's interpolation sees whole periods
EXACT_LOOP_LIMIT = 2048      # frames: a fractional loop at least this long is resampled to a whole length instead
GM = ('Acoustic Grand Piano,Bright Acoustic Piano,Electric Grand Piano,Honky-tonk Piano,Electric Piano 1,Electric Piano 2,'
      'Harpsichord,Clavi,Celesta,Glockenspiel,Music Box,Vibraphone,Marimba,Xylophone,Tubular Bells,Dulcimer,Drawbar Organ,'
      'Percussive Organ,Rock Organ,Church Organ,Reed Organ,Accordion,Harmonica,Tango Accordion,Nylon Guitar,Steel Guitar,'
      'Jazz Guitar,Clean Guitar,Muted Guitar,Overdriven Guitar,Distortion Guitar,Guitar Harmonics,Acoustic Bass,'
      'Finger Bass,Pick Bass,Fretless Bass,Slap Bass 1,Slap Bass 2,Synth Bass 1,Synth Bass 2,Violin,Viola,Cello,Contrabass,'
      'Tremolo Strings,Pizzicato Strings,Orchestral Harp,Timpani,String Ensemble 1,String Ensemble 2,Synth Strings 1,'
      'Synth Strings 2,Choir Aahs,Voice Oohs,Synth Voice,Orchestra Hit,Trumpet,Trombone,Tuba,Muted Trumpet,French Horn,'
      'Brass Section,Synth Brass 1,Synth Brass 2,Soprano Sax,Alto Sax,Tenor Sax,Baritone Sax,Oboe,English Horn,Bassoon,'
      'Clarinet,Piccolo,Flute,Recorder,Pan Flute,Blown Bottle,Shakuhachi,Whistle,Ocarina,Square Lead,Saw Lead,'
      'Calliope Lead,Chiff Lead,Charang Lead,Voice Lead,Fifths Lead,Bass + Lead,New Age Pad,Warm Pad,Polysynth Pad,'
      'Choir Pad,Bowed Pad,Metallic Pad,Halo Pad,Sweep Pad,Rain,Soundtrack,Crystal,Atmosphere,Brightness,Goblins,Echoes,'
      'Sci-fi,Sitar,Banjo,Shamisen,Koto,Kalimba,Bagpipe,Fiddle,Shanai,Tinkle Bell,Agogo,Steel Drums,Woodblock,Taiko Drum,'
      'Melodic Tom,Synth Drum,Reverse Cymbal,Guitar Fret Noise,Breath Noise,Seashore,Bird Tweet,Telephone Ring,Helicopter,'
      'Applause,Gunshot').split(',')
KITS = {0: 'Standard', 8: 'Room', 16: 'Power', 24: 'Electronic', 25: 'TR-808', 32: 'Jazz', 40: 'Brush', 48: 'Orchestra',
        56: 'SFX', 127: 'CM-64/32L'}


def le16(b, o): return struct.unpack_from('<H', b, o)[0]
def le32(b, o): return struct.unpack_from('<I', b, o)[0]
def s8(v): return v - 256 if v > 127 else v
def rds16(b, o): return struct.unpack_from('<h', b, o)[0]


def env_seconds(v):
    """pci128.c env_ticks: a log time curve on the 86.13 Hz control clock."""
    return TICK * (1 if v == 0 else 1 + int(2 ** ((v & 127) / 12)))


def timecents(seconds):
    return -12000 if seconds <= 0.001 else max(-12000, min(8000, round(1200 * math.log2(seconds))))


class Ecw:
    """The tables pci128.c parse_ecw reads, with its bounds."""

    def __init__(self, data):
        if data[:4] != b'ECLW':
            raise ValueError('not an ECW waveset')

        def table(h, stride):
            off, size, count = le32(data, h), le32(data, h + 4), le32(data, h + 8)
            if not count or off < 0x78c or off > len(data) or size > len(data) - off or count * stride != size:
                raise ValueError(f'bad ECW table at {h:#x}')
            return [data[off + i * stride:off + (i + 1) * stride] for i in range(count)]
        self.bank, self.drum = table(0x704, 256)[0], table(0x710, 256)[0]
        self.programs, self.drums = table(0x71c, 256), table(0x728, 256)
        self.instruments, self.patches = table(0x734, 23), table(0x740, 76)
        self.a1, self.a3, self.samples = table(0x750, 2), table(0x768, 2), table(0x774, 16)
        off, n = le32(data, 0x784), le32(data, 0x788)
        self.wave = np.frombuffer(data, '<i2', count=n // 2, offset=off).astype(np.float64) / 32768
        self.title = data[0x60:0xb0].split(b'\0')[0].decode('ascii', 'replace').strip()

    @staticmethod
    def entry(table, i):
        return table[i] if i < len(table) else None

    def resolve(self, idx, note):
        """pci128.c resolve: type 255 splits by note through up to 7 regions; type 2 holds the layers."""
        for _ in range(16):
            r = self.entry(self.instruments, idx)
            if r is None:
                return None
            if r[0] == 2 and r[1] < 4:
                return r
            if r[0] != 255:
                return None
            for i in range(7):
                s = r[2 + 3 * i:5 + 3 * i]
                if note <= s[2]:
                    idx = le16(s, 0)
                    break
            else:
                return None
        return None

    def layers(self, idx, note):
        """pci128.c note_on: the layers a key starts."""
        r = self.resolve(idx, note)
        if r is None:
            return []
        a, b = r[3:13], r[13:23]
        return {0: [a], 1: [a, b], 2: [a if note <= r[2] else b], 3: [b]}[r[1]]

    def voice(self, layer, key):
        """pci128.c start_layer up to the voice: (patch index, sample index) or None."""
        p_index = le16(layer, 0)
        p = self.entry(self.patches, p_index)
        if p is None:
            return None
        idx = self.entry(self.a1, le16(p, 11))
        idx = idx and self.entry(self.a3, le16(idx, 0))
        if idx is None:
            return None
        k, lookup = le16(idx, 0), min(127, max(0, key + s8(p[16])))
        for i in range(128):
            s = self.entry(self.samples, k + i)
            if s is None:
                return None
            if lookup <= s[0]:
                st, end = le32(s, 4), le32(s, 12)
                if st & 15 or end <= st or end > (len(self.wave)) * 16:
                    return None
                return p_index, k + i
        return None

    def region(self, s_index):
        """(start, loop start, end) in 1/16 sample and whether it loops, as start_layer decides."""
        s = self.samples[s_index]
        st, ls, end = le32(s, 4), le32(s, 8), le32(s, 12)
        loop = s[1] >= 2 and st <= ls < end and end - ls >= 16
        return st, (ls if loop else end), end, loop

    def render(self, st, ls, end, loop):
        """The sample as the core's voice reads it at a step of one sample (pci128.c profile_render): float frames and
        the loop [a, b) in frames, or None."""
        x, n = self.wave, len(self.wave)

        def at(positions):
            """Linear interpolation between floor(p) and the next index, which wraps to the loop start at the end."""
            i = positions >> 16
            nxt = (positions & ~0xffff) + 0x10000
            if loop:
                nxt = np.where(nxt >= end << 12, ls << 12, nxt)
            a = np.where(i < n, x[np.minimum(i, n - 1)], 0)
            j = nxt >> 16
            b = np.where(j < n, x[np.minimum(j, n - 1)], 0)
            return a + (b - a) * (positions & 0xffff) / 65536
        if not loop:
            frames = -(-(end - st) // 16)
            return x[st // 16:st // 16 + frames].copy(), None
        length16 = end - ls
        attack = (ls - st) // 16 if (ls - st) % 16 == 0 else -(-(ls - st) // 16)
        if length16 % 16 == 0:
            period, positions = length16 // 16, None
        elif length16 / 16 >= EXACT_LOOP_LIMIT:
            # A whole-sample loop near the true length: under 0.5/2048 of a period, below half a cent.
            period = round(length16 / 16)
            positions = (ls << 12) + np.round(np.arange(period) * (length16 << 12) / period).astype(np.int64)
        else:
            repeats = 16 // math.gcd(length16, 16)
            period = repeats * length16 // 16
            positions = None
        period *= -(-MIN_LOOP // period)
        lead = attack if attack >= 8 else attack + period * -(-(8 - attack) // period)
        total = lead + period + 8
        k = np.arange(total, dtype=np.int64)
        if positions is None:
            p = (st << 12) + k * 65536
            over = p >= end << 12
            p[over] = (ls << 12) + (p[over] - (end << 12)) % (length16 << 12)
            return at(p), (lead, lead + period)
        # The resampled long loop: the attack verbatim, then the loop's frames over and over.
        out = np.empty(total)
        head = min(total, attack)
        out[:head] = at((st << 12) + k[:head] * 65536)
        out[head:] = at(positions[(k[head:] - attack) % len(positions)])
        return out, (lead, lead + period)


def pitch(ecw, layer, p_index, s_index, key, percussion):
    """Semitones above the sample's own rate the core plays a key at, and how they follow the key (pci128.c)."""
    p, s = ecw.patches[p_index], ecw.samples[s_index]
    if percussion and s[1] == 0:
        return 0.0, 0.0
    slope = {1: 0.0, 2: 0.5}.get(p[2], 1.0)
    keyterm = 60 + slope * (key - 60) if slope != 1 else key
    return keyterm + rds16(s, 2) / 256 + s8(layer[4]) + s8(layer[5]) / 256 + PITCH_OFFSET, slope


def envelope_points(e):
    """The core's held-note envelope (pci128.c env_begin/env_update): (seconds, level) corners of linear segments."""
    points = [(0.0, (e[2] & 127) / 127)]
    now = 0.0
    if e[1]:
        now += env_seconds(e[1])
        points.append((now, points[-1][1]))
    for time, level in ((e[3], e[4]), (e[5], e[6]), (e[7], e[8])):
        now += env_seconds(time)
        points.append((now, (level & 127) / 127))
    return points


def envelope_shape(e):
    """Peak level, the time it is reached, the delay of a silent start and the attack (rise) time."""
    points = envelope_points(e)
    peak = max(level for _, level in points)
    top = next(time for time, level in points if level == peak)
    start, delay = points[0][1], env_seconds(e[1]) if e[1] else 0
    # The SoundFont's attack rises from silence; from a start above it, a shorter rise covers the same area as the
    # core's ramp (the rest of the ramp joins the hold).
    rise = (top - delay) * (1 - start / peak) if peak > 0 else 0
    return points, peak, top, (delay if start == 0 else 0), rise


SMOOTH = 0.02  # seconds: envelopes are compared as short-time energy, about what the ear integrates


def smooth_db(amplitude, step):
    """Short-time energy in dB (a 20 ms moving average of amplitude squared along the last axis), floored at -60 dB."""
    width = max(1, round(SMOOTH / step))
    energy = np.asarray(amplitude) ** 2
    pad = [(0, 0)] * (energy.ndim - 1) + [(width, 0)]
    total = np.cumsum(np.pad(energy, pad), axis=-1)
    return 10 * np.log10(np.maximum((total[..., width:] - total[..., :-width]) / width, 1e-6))


@functools.lru_cache(maxsize=None)
def release_time(seconds):
    """The SoundFont release (100 dB, linear in decibels) whose short-time energy best follows the core's release, a
    linear fall in amplitude from the held level to 0 over seconds."""
    step = max(0.0005, seconds / 1000)
    t = np.arange(0, 3 * seconds + 0.05, step)
    target = smooth_db(np.maximum(1 - t / seconds, 0), step)
    times = np.geomspace(max(0.001, seconds / 10), seconds * 20 + 0.01, 300)
    model = smooth_db(10 ** (-5 * t[None, :] / times[:, None]), step)
    return float(times[int(np.argmin(np.mean(np.abs(model - target), axis=1)))])


def volume_envelope(e, layer_delay):
    """SoundFont volume envelope generators and the envelope's peak level (an extra attenuation)."""
    points, peak, top, silent, rise = envelope_shape(e)
    if peak <= 0:
        return None, 0
    # The core's time before its peak that the SoundFont's delay and attack do not cover joins the hold.
    return fitted_volume(tuple(points), peak, top, layer_delay + silent, rise, top - silent - rise, env_seconds(e[9]))


@functools.lru_cache(maxsize=None)
def fitted_volume(points, peak, top, delay, rise, before, release):
    """Hold and decay chosen so the SoundFont envelope's short-time energy follows the core's from its peak on; an
    envelope that ends at level 0 ends in silence, so the player frees the voice as the core does."""
    times, levels = zip(*points)
    span = times[-1] - top + 0.5
    step = max(0.001, span / 2000)
    tail = np.arange(0, span, step)
    target = smooth_db(np.interp(top + tail, times, levels) / peak, step)
    # Errors count by the square root of the core's amplitude: the loud part of a note matters more than its last
    # -40 dB, without the tail counting for nothing.
    weight = 10 ** (target / 40)
    weight /= weight.sum()
    end = levels[-1] / peak
    sustain_db = 20 * math.log10(end) if end > 1e-5 else -144.0
    best = (math.inf, 0.0, 0.001)
    holds = np.concatenate([[0], np.geomspace(0.002, max(0.01, span), 40)])
    decays = np.geomspace(0.003, 100, 120)
    for hold in holds:
        model_db = np.maximum(-100 * np.maximum(tail[None, :] - hold, 0) / decays[:, None], sustain_db)
        errors = np.sum(np.abs(smooth_db(10 ** (model_db / 20), step) - target) * weight, axis=1)
        i = int(np.argmin(errors))
        if errors[i] < best[0]:
            best = (float(errors[i]), float(hold), float(decays[i]))
    _, hold, decay = best
    gens = {33: timecents(delay), 34: timecents(rise), 35: timecents(before + hold), 36: timecents(decay),
            37: min(1440, round(-10 * sustain_db)), 38: timecents(release_time(release))}
    return dict(gens), peak


def pitch_envelope(e, depth, layer_delay):
    """SoundFont modulation envelope generators driving pitch (cents), for a patch with a pitch envelope depth."""
    points, peak, top, silent, rise = envelope_shape(e)
    if not depth or peak <= 0:
        return {}
    end = points[-1][1] / peak
    fall = max(points[-1][0] - top, 0.001)
    return {7: round(depth * peak * 100), 25: timecents(layer_delay + silent),
            26: timecents(rise), 27: timecents(top - silent - rise), 28: timecents(fall / max(1 - end, 1e-3)) if end < 1 else -12000,
            29: round((1 - min(end, 1)) * 1000), 30: timecents(env_seconds(e[9]))}


def ogg_crc(data):
    """The Ogg page checksum: CRC-32 with polynomial 0x04c11db7, unreflected, starting at 0."""
    crc = 0
    for byte in data:
        crc ^= byte << 24
        for _ in range(8):
            crc = (crc << 1) ^ 0x04c11db7 if crc & 0x80000000 else crc << 1
        crc &= 0xffffffff
    return crc


def reserial(stream, serial):
    """libsndfile gives each Ogg stream a random serial number; a fixed one per sample makes the SF3 reproducible."""
    out, at = bytearray(stream), 0
    while at < len(out):
        if out[at:at + 4] != b'OggS':
            raise ValueError('not an Ogg page')
        segments = out[at + 26]
        size = 27 + segments + sum(out[at + 27:at + 27 + segments])
        struct.pack_into('<I', out, at + 14, serial)
        struct.pack_into('<I', out, at + 22, 0)
        struct.pack_into('<I', out, at + 22, ogg_crc(out[at:at + size]))
        at += size
    return bytes(out)


class Font:
    """Collects samples, instruments and presets, then writes the SF3."""

    def __init__(self, ecw):
        self.ecw = ecw
        self.regions = {}         # (st, ls, end, loop) -> index
        self.region_data = []     # (frames, loop, first sample header)
        self.headers = {}         # (region, W) -> shdr index
        self.header_list = []     # (region, original pitch, correction)
        self.instruments = {}     # key -> index
        self.instrument_list = []  # (name, zones)
        self.presets = []         # (name, program, bank, instrument)
        self.max_gain = -math.inf
        self.unmapped = 0

    def sample(self, s_index):
        ecw = self.ecw
        key = ecw.region(s_index)
        if key not in self.regions:
            frames, loop = ecw.render(*key)
            self.regions[key] = len(self.region_data)
            self.region_data.append((frames, loop, s_index))
        region = self.regions[key]
        w = rds16(ecw.samples[s_index], 2)
        if (region, w) not in self.headers:
            x = w / 256 + PITCH_OFFSET
            root = min(127, max(0, round(-x)))
            correction = max(-99, min(99, round((x + root) * 100)))
            self.headers[(region, w)] = len(self.header_list)
            self.header_list.append((region, root, correction))
        return self.headers[(region, w)]

    def zone(self, layer, p_index, s_index, keys, percussion):
        ecw, p = self.ecw, self.ecw.patches[p_index]
        header = self.sample(s_index)
        _, root, correction = self.header_list[header]
        semis, slope = pitch(ecw, layer, p_index, s_index, keys[0], percussion)
        # FluidSynth 2.6.3 fluid_voice.c: cents = scale tuning * (key - root) + correction + coarse * 100 + fine; the
        # sample's correction does not scale with the key.
        tuning = semis - slope * (keys[0] - root) - correction / 100
        coarse = round(tuning)
        fine = round((tuning - coarse) * 100)
        layer_delay = (layer[6] << 8 | layer[7]) / 1000
        volume, peak = volume_envelope(p[57:67], layer_delay)
        if volume is None:
            return None
        volume = dict(volume)
        if p[70] == 1:
            volume[38] = 8000  # pci128.c: amplitude envelope byte 13 = 1 never releases
        gain_db = 20 * math.log10(2 ** (s8(layer[2]) / 32) * peak)
        self.max_gain = max(self.max_gain, gain_db)
        gens = {43: (keys[0], keys[-1]), 51: coarse, 52: fine, 56: round(slope * 100), **volume,
                17: round(max(-1, min(1, s8(layer[3]) / 64)) * 500)}
        gens.update(pitch_envelope(p[27:37], s8(p[0]) / 8, layer_delay))
        if p[40] == 1 and 30 in gens:
            gens[30] = 8000
        if p[72]:
            gens[6] = round(p[72] / 127 * 100)
        if p[72] or p[1]:
            rate = p[73] / 127 * 10 + 0.2
            gens[24] = round(1200 * math.log2(rate / 8.176))
            if p[74]:
                gens[23] = timecents(env_seconds(p[74]) / 2)
        if layer[9]:
            gens[57] = layer[9]
        _, loop, _ = self.region_data[self.header_list[header][0]]
        gens[54] = 1 if loop else 0
        # Mod wheel to vibrato depth per patch, replacing the SoundFont default of 50 cents (same modulator identity).
        mods = [(0x0081, 6, round(p[1] / 127 * 100), 0, 0)] if p[1] else []
        return {'gens': gens, 'gain_db': gain_db, 'sample': header, 'mods': mods}

    def instrument(self, name, voices_for_key, percussion):
        """One SoundFont instrument: consecutive keys with the same layer, patch and sample share a zone."""
        zones, runs = [], {}
        for key in range(128):
            current = set()
            for layer, p_index, s_index in voices_for_key(key):
                ident = (bytes(layer), p_index, s_index)
                current.add(ident)
                run = runs.get(ident)
                if run and run[-1] == key - 1 and not percussion:
                    run.append(key)
                else:
                    if run:
                        zones.append((ident, run))
                    runs[ident] = [key]
            for ident in [i for i in runs if i not in current]:
                zones.append((ident, runs.pop(ident)))
        zones.extend(runs.items())
        built = []
        for (layer, p_index, s_index), keys in sorted(zones, key=lambda z: (z[1][0], z[0][1])):
            z = self.zone(layer, p_index, s_index, keys, percussion)
            if z:
                built.append(z)
        self.instrument_list.append((name, built))
        return len(self.instrument_list) - 1

    def build(self):
        ecw = self.ecw

        def melodic(map_index, program):
            idx = le16(ecw.programs[map_index], 2 * program) if map_index < len(ecw.programs) else INVALID
            return idx

        def melodic_voices(idx):
            def voices(key):
                out = []
                for layer in ecw.layers(idx, key):
                    v = ecw.voice(layer, key)
                    if v:
                        out.append((layer, *v))
                return out
            return voices
        bank0 = le16(ecw.bank, 0)
        for bank in range(128):
            map_index = le16(ecw.bank, 2 * bank)
            if bank and map_index == bank0:
                continue
            for program in range(128):
                idx = melodic(map_index, program)
                if idx == INVALID or (bank and idx == melodic(bank0, program)):
                    continue
                if not any(ecw.layers(idx, key) for key in range(128)):
                    self.unmapped += 1
                    continue
                if ('m', idx) not in self.instruments:
                    self.instruments[('m', idx)] = self.instrument(f'{GM[program][:16]} {idx}', melodic_voices(idx), False)
                label = GM[program] if bank == 0 else f'{GM[program][:14]} v{bank}'
                self.presets.append((label, program, bank, self.instruments[('m', idx)]))
        kit0 = le16(ecw.drum, 0)
        for program in range(128):
            kit = le16(ecw.drum, 2 * program)
            if (program and kit == kit0) or kit >= len(ecw.drums):
                continue
            if ('d', kit) not in self.instruments:
                def voices(key, kit=kit):
                    idx = le16(ecw.drums[kit], 2 * key)
                    out = []
                    for layer in ecw.layers(idx, key) if idx != INVALID else []:
                        v = ecw.voice(layer, key)
                        if v:
                            out.append((layer, *v))
                    return out
                self.instruments[('d', kit)] = self.instrument(f'Drum kit {kit}', voices, True)
            name = KITS.get(program, f'Kit {program}')
            self.presets.append((f'{name} Kit' if program in KITS else name, program, 128, self.instruments[('d', kit)]))

    def encode(self):
        streams, offsets = [], []
        at = 0
        for region, (frames, _, _) in enumerate(self.region_data):
            buffer = io.BytesIO()
            soundfile.write(buffer, frames.astype(np.float32), RATE, format='OGG', subtype='VORBIS', compression_level=VORBIS_QUALITY)
            data = reserial(buffer.getvalue(), region + 1)
            offsets.append(at)
            streams.append(data)
            at += len(data)
        return streams, offsets

    def write(self, path, title):
        streams, offsets = self.encode()

        def chunk(cid, body):
            return cid + struct.pack('<I', len(body)) + body + b'\0' * (len(body) & 1)

        def name(text):
            return text.encode('ascii', 'replace')[:19].ljust(20, b'\0')

        def gen(op, amount):
            if op == 43:
                return struct.pack('<HBB', op, *amount)
            return struct.pack('<Hh' if amount < 0 else '<HH', op, amount)
        headroom = self.max_gain
        inst, ibag, imod, igen = b'', b'', b'', b''
        gi = mi = bi = 0
        for label, zones in self.instrument_list:
            inst += name(label) + struct.pack('<H', bi)
            for z in zones:
                ibag += struct.pack('<HH', gi, mi)
                bi += 1
                gens = dict(z['gens'])
                attenuation = (headroom - z['gain_db']) * 10 / EMU_ATTENUATION
                if attenuation >= 1:
                    gens[48] = min(1440, round(attenuation))
                order = [43] + sorted(k for k in gens if k not in (43, 53))
                body = b''.join(gen(k, gens[k]) for k in order if not (k in (33, 34, 35) and gens[k] == -12000))
                body += gen(53, z['sample'])
                igen += body
                gi += len(body) // 4
                for m in z['mods']:
                    imod += struct.pack('<HHhHH', *m)
                    mi += 1
        inst += name('EOI') + struct.pack('<H', bi)
        ibag += struct.pack('<HH', gi, mi)
        imod += bytes(10)
        igen += bytes(4)
        phdr, pbag, pgen = b'', b'', b''
        for i, (label, program, bank, instrument) in enumerate(sorted(self.presets, key=lambda p: (p[2], p[1]))):
            phdr += name(label) + struct.pack('<HHHIII', program, bank, i, 0, 0, 0)
            pbag += struct.pack('<HH', i, 0)
            pgen += gen(41, instrument)
        count = len(self.presets)
        phdr += name('EOP') + struct.pack('<HHHIII', 0, 0, count, 0, 0, 0)
        pbag += struct.pack('<HH', count, 0)
        pgen += bytes(4)
        shdr = b''
        for i, (region, root, correction) in enumerate(self.header_list):
            frames, loop, _ = self.region_data[region]
            a, b = loop or (0, 0)
            shdr += name(f'ecw{region:04d}-{i:04d}') + struct.pack('<IIIIIBbHH', offsets[region], offsets[region] + len(streams[region]),
                                                                   a, b, RATE, root, correction, 0, 0x11)
        shdr += name('EOS') + bytes(26)
        pdta = chunk(b'LIST', b'pdta' + chunk(b'phdr', phdr) + chunk(b'pbag', pbag) + chunk(b'pmod', bytes(10))
                     + chunk(b'pgen', pgen) + chunk(b'inst', inst) + chunk(b'ibag', ibag) + chunk(b'imod', imod)
                     + chunk(b'igen', igen) + chunk(b'shdr', shdr))
        sdta = chunk(b'LIST', b'sdta' + chunk(b'smpl', b''.join(streams)))
        def text(value):
            """SoundFont INFO strings: zero-terminated, padded with a second zero to an even length."""
            data = value.encode('ascii') + b'\0'
            return data + b'\0' * (len(data) & 1)
        info = chunk(b'LIST', b'INFO' + chunk(b'ifil', struct.pack('<HH', 3, 1)) + chunk(b'isng', text('EMU8000'))
                     + chunk(b'INAM', text(title)) + chunk(b'ISFT', text('defuss-midi-synth scripts/ecw-to-sf3.py'))
                     + chunk(b'ICMT', text('Converted from the ENSONIQ ECW waveset through the samples the sb-pci128 core plays; '
                                           'envelopes fitted to its reconstruction.')))
        path.write_bytes(chunk(b'RIFF', b'sfbk' + info + sdta + pdta))
        return sum(len(s) for s in streams)

    def write_wavs(self, directory):
        directory.mkdir(parents=True, exist_ok=True)
        for old in directory.glob('*.wav'):
            old.unlink()
        first = {}
        for header, (region, root, correction) in enumerate(self.header_list):
            first.setdefault(region, (root, correction))
        for region, (frames, loop, s_index) in enumerate(self.region_data):
            pcm = np.clip(np.round(frames * 32768), -32768, 32767).astype('<i2').tobytes()
            root, correction = first.get(region, (60, 0))
            pitch_root = root - correction / 100
            unity = math.floor(pitch_root)
            fraction = round((pitch_root - unity) * 2 ** 32) & 0xffffffff
            loops = [(0, 0, loop[0], loop[1] - 1, 0, 0)] if loop else []
            smpl = struct.pack('<9I', 0, 0, round(1e9 / RATE), unity, fraction, 0, 0, len(loops), 0)
            smpl += b''.join(struct.pack('<6I', *lp) for lp in loops)
            fmt = struct.pack('<HHIIHH', 1, 1, RATE, RATE * 2, 2, 16)
            body = b'WAVE' + b'fmt ' + struct.pack('<I', 16) + fmt + b'smpl' + struct.pack('<I', len(smpl)) + smpl
            body += b'data' + struct.pack('<I', len(pcm)) + pcm + b'\0' * (len(pcm) & 1)
            st = self.ecw.region(s_index)[0]
            (directory / f'{region:04d}_{st // 16:07d}.wav').write_bytes(b'RIFF' + struct.pack('<I', len(body)) + body)


def convert(source, out_sf3, wav_dir, report):
    ecw = Ecw(source.read_bytes())
    font = Font(ecw)
    font.build()
    size = source.stem.split('_')[-1]
    title = f'Sound Blaster PCI 128 {size} (ECW)'
    vorbis = font.write(out_sf3, title)
    font.write_wavs(wav_dir)
    loops = [loop for _, loop, _ in font.region_data if loop]
    summary = {'source': str(source), 'waveset': ecw.title, 'sf3': str(out_sf3), 'bytes': out_sf3.stat().st_size,
               'vorbis_bytes': vorbis, 'samples': len(font.region_data), 'sample_headers': len(font.header_list),
               'looped': len(loops), 'instruments': len(font.instrument_list), 'presets': len(font.presets),
               'zones': sum(len(z) for _, z in font.instrument_list), 'pcm_frames': int(sum(len(f) for f, _, _ in font.region_data)),
               'unmapped_programs': font.unmapped}
    report.parent.mkdir(parents=True, exist_ok=True)
    report.write_text(json.dumps(summary, indent=2) + '\n')
    print(json.dumps(summary))


def main():
    sources = [Path(a) for a in sys.argv[1:]] or [Path(f'docs/soundcards/sb128_EAPCI{n}M.ECW') for n in (2, 4, 8)]
    for source in sources:
        stem = source.stem
        convert(source, source.with_suffix('.sf3'), Path('output/ecw-wav') / stem, Path('output/ecw-sf3') / f'{stem}.json')


if __name__ == '__main__':
    main()
