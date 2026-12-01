// Genre presets of the FX section: every control's value, so a preset fully replaces the chain's settings. Default is
// the page's authored state (docs/index.html); a genre preset takes the values below for what it leaves out.
// Frequencies in Hz, gains and levels in dB, times in seconds, mixes 0 to 1.
const preset = (id, name, { lowcut = [false, 30], low = [0, 180], mid = [0, 1200, 1], high = [0, 6000],
  saturator = [false, 'tape', 6, .5], compressor = [true, -18, 2, 6, 0, .01, .25], autoLevel = true } = {}) => ({
  id, name,
  eq: { lowcut: { on: lowcut[0], frequency: lowcut[1] }, low: { gain: low[0], frequency: low[1] },
    mid: { gain: mid[0], frequency: mid[1], Q: mid[2] }, high: { gain: high[0], frequency: high[1] } },
  saturator: { on: saturator[0], mode: saturator[1], drive: saturator[2], mix: saturator[3] },
  compressor: { on: compressor[0], threshold: compressor[1], ratio: compressor[2], knee: compressor[3], makeup: compressor[4],
    attack: compressor[5], release: compressor[6] },
  autoLevel,
});

export const FX_PRESETS = [
  // A warm low end, a lighter low mid, tape density and firm compression with 3 dB of makeup.
  preset('default', 'Default', { lowcut: [true, 30], low: [3.5, 180], mid: [-1.5, 500, 1], high: [.5, 6000],
    saturator: [true, 'tape', 3, .85], compressor: [true, -24, 4, 6, 3, .005, .12], autoLevel: false }),
  // Scooped mids, tight lows, distortion and fast compression: guitars of Duke Nukem 3D, Doom, Quake.
  preset('metal', 'Hard Rock / Metal', { lowcut: [true, 60], low: [4, 160], mid: [-3, 800, .8], high: [4, 5000],
    saturator: [true, 'distortion', 12, .6], compressor: [true, -24, 4, 6, 0, .005, .12] }),
  // Wide dynamics and a light tape glue for strings and brass.
  preset('orchestral', 'Orchestral / Film', { lowcut: [true, 30], low: [2, 150], mid: [-1, 2500, 1], high: [2, 8000],
    saturator: [true, 'tape', 3, .3], compressor: [true, -20, 1.5, 12, 0, .03, .4] }),
  // Heavy low end, bright top, punchy compression.
  preset('electronic', 'Electronic / Dance', { lowcut: [true, 35], low: [5, 100], mid: [-2, 500, 1], high: [3, 9000],
    saturator: [true, 'tape', 6, .4], compressor: [true, -22, 4, 6, 0, .003, .08] }),
  // A slow, soft chain with a gentle top.
  preset('ambient', 'Ambient / Space', { lowcut: [true, 80], low: [-2, 180], mid: [-2, 1500, .7], high: [3, 7000],
    compressor: [true, -16, 1.5, 12, 0, .05, .8] }),
  // Present mids and warm tube harmonics for FM and wavetable music.
  preset('chiptune', 'Chiptune / Retro', { lowcut: [true, 90], low: [-2, 180], mid: [3, 2000, 1], high: [-2, 6000],
    saturator: [true, 'tube', 6, .5], compressor: [true, -18, 3, 6, 0, .01, .15] }),
  // A narrow, dull, crushed band.
  preset('lofi', 'Lo-Fi', { lowcut: [true, 150], low: [-3, 180], mid: [3, 1000, .7], high: [-10, 4000],
    saturator: [true, 'tube', 9, .7], compressor: [true, -24, 6, 6, 0, .01, .2] }),
];
