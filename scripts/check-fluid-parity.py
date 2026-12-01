"""Compare native and WASM stereo float32 reference renders; reject silence and nonfinite PCM."""
import array
import math
import sys
from pathlib import Path

reference, wasm = (array.array("f", Path(arg).read_bytes()) for arg in sys.argv[1:])
assert len(reference) == len(wasm) and len(reference) > 0
assert all(map(math.isfinite, reference)) and all(map(math.isfinite, wasm))
peak = max(map(abs, reference))
rms = math.sqrt(sum(x * x for x in reference) / len(reference))
errors = [abs(x - y) for x, y in zip(reference, wasm)]
error_rms = math.sqrt(sum(x * x for x in errors) / len(errors))
print(f"{len(wasm)//2} stereo frames; peak={peak:.8g}, max error={max(errors):.8g}, RMS error={error_rms:.8g}")
assert peak > 0.001 and max(errors) < 1e-4 and error_rms < 0.001 * rms
