# /// script
# requires-python = ">=3.10"
# dependencies = ["soundfile==0.14.0", "numpy==2.5.5"]
# ///
"""Writes tests/sines.sf3, the SF3 twin of tests/fixtures.ts's soundfont(): two looped sines (480 and 960 Hz at 48 kHz on
key 60) and a drum kit, each sample a mono Ogg Vorbis stream encoded by libsndfile 1.2.2 (the soundfile wheel).
Run at the project root: uv run scripts/make-sf3-fixture.py
"""
import io
import struct

import numpy as np
import soundfile

RATE, FRAMES = 48000, 4800


def chunk(cid: bytes, body: bytes) -> bytes:
    return cid + struct.pack('<I', len(body)) + body + b'\0' * (len(body) & 1)


def riff_list(cid: bytes, kind: bytes, chunks: list[bytes]) -> bytes:
    return chunk(cid, kind + b''.join(chunks))


def name(value: str) -> bytes:
    return value.encode('ascii').ljust(20, b'\0')


def vorbis(period: int) -> bytes:
    """A whole number of periods, so the loop over the decoded sample is seamless."""
    pcm = np.round(np.sin(2 * np.pi * np.arange(FRAMES) / period) * 16000).astype(np.int16)
    out = io.BytesIO()
    soundfile.write(out, pcm, RATE, format='OGG', subtype='VORBIS')
    return out.getvalue()


streams = [vorbis(100), vorbis(50)]
offsets = [0, len(streams[0])]


def shdr(label: str, i: int) -> bytes:
    """SF3: start and end are byte offsets of the Ogg stream in smpl (end exclusive); the loop counts frames of the
    decoded sample; type 0x11 is mono (1) with Ogg Vorbis compression (0x10)."""
    return name(label) + struct.pack('<IIIIIBbHH', offsets[i], offsets[i] + len(streams[i]), 0, FRAMES, RATE, 60, 0, 0, 0x11)


def gen(operator: int, amount: int) -> bytes:
    return struct.pack('<HH', operator, amount)


def bag(index: int) -> bytes:
    return struct.pack('<HH', index, 0)


def phdr(label: str, preset: int, bank: int, bag_index: int) -> bytes:
    return name(label) + struct.pack('<HHHIII', preset, bank, bag_index, 0, 0, 0)


pdta = riff_list(b'LIST', b'pdta', [
    chunk(b'phdr', phdr('Low', 0, 0, 0) + phdr('High', 1, 0, 1) + phdr('Drums', 0, 128, 2) + phdr('EOP', 0, 0, 3)),
    chunk(b'pbag', bag(0) + bag(1) + bag(2) + bag(3)),
    chunk(b'pmod', bytes(10)),
    chunk(b'pgen', gen(41, 0) + gen(41, 1) + gen(41, 1) + gen(0, 0)),
    chunk(b'inst', name('Low') + struct.pack('<H', 0) + name('High') + struct.pack('<H', 1) + name('EOI') + struct.pack('<H', 2)),
    chunk(b'ibag', bag(0) + bag(2) + bag(4)),
    chunk(b'imod', bytes(10)),
    chunk(b'igen', gen(54, 1) + gen(53, 0) + gen(54, 1) + gen(53, 1) + gen(0, 0)),
    chunk(b'shdr', shdr('low', 0) + shdr('high', 1) + name('EOS') + bytes(26)),
])
sdta = riff_list(b'LIST', b'sdta', [chunk(b'smpl', b''.join(streams))])
info = riff_list(b'LIST', b'INFO', [chunk(b'ifil', struct.pack('<HH', 3, 1)), chunk(b'INAM', b'sines sf3\0')])
with open('tests/sines.sf3', 'wb') as file:
    file.write(riff_list(b'RIFF', b'sfbk', [info, sdta, pdta]))
print(f'tests/sines.sf3: {" + ".join(str(len(s)) for s in streams)} bytes of Ogg Vorbis')
