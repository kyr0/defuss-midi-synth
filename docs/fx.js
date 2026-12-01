import { kWeighted } from './audio-meter.js';
import { FX_PRESETS } from './fx-presets.js';
import { OUTPUT_CEILING } from './peak-limiter.js';

// The same stereo effects chain processes the instrument and downloaded WAVs: EQ, saturator, compressor, then the
// loudness leveler. Peak limiters hold the EQ's and the saturator's output at full scale and the live output at
// −1 dBFS (render.js limits exports the same way), so no stage clips.
const $ = id => document.getElementById(id);
const shadcn = () => globalThis.df$?.shadcn;
/** An envelope's parameters: live from the component, else as authored (before its runtime starts). */
function params(id) {
  const el = $(id);
  return shadcn()?.envelope.params(el) ?? JSON.parse(el.querySelector('.envelope-source').textContent);
}
export const SATURATOR_MODES = ['tape', 'tube', 'distortion'];

export function fxSettings() {
  const value = id => $('fx-' + id).valueAsNumber;
  const { bands } = params('fx-eq');
  const { threshold, ratio, knee, makeup, attack, release } = params('fx-comp');
  return {
    bands,
    saturator: $('fx-saturator').checked, satMode: $('fx-sat-mode').querySelector('[aria-pressed="true"]').value,
    drive: value('drive'), satMix: value('sat-mix'),
    compressor: $('fx-compressor').checked, autoLevel: $('fx-auto-level').checked,
    threshold, ratio, knee, makeup, attack, release,
  };
}

/** The Amp module's ADSR for MidiSynth.setAmpEnvelope, or null while it is off. */
export function ampSettings() {
  if (!$('fx-amp').checked) return null;
  const { attack, decay, sustain, release, attackCurve, decayCurve, releaseCurve } = params('fx-adsr');
  return { attack, decay, sustain, release, attackCurve, decayCurve, releaseCurve };
}

/** A band changes the sound when it is on and is a cut or has gain. */
const shapes = band => band.on !== false && (band.type === 'highpass' || band.type === 'lowpass' || band.gain !== 0);
export function hasEffects(settings) {
  return settings && (settings.compressor || settings.saturator || settings.bands.some(shapes));
}

/**
 * The saturator's transfer curve over the shaper's input -1..1, the full scale the EQ's limiter holds its input to.
 * Drive (dB) is the gain into the bend; each mode keeps an input of 1 at an output of 1, so drive adds density, not
 * peak level (tube's negative side, the bias's other half, goes beyond; the saturator's limiter catches it).
 * - tape: tanh, symmetric soft saturation (odd harmonics);
 * - tube: tanh around a bias, asymmetric (even harmonics too); the wet path's DC blocker removes the offset;
 * - distortion: hard clipping at full scale, the edge of an overdriven amp.
 */
export function saturationCurve(mode, drive, points = 4097) {
  const g = 10 ** (drive / 20), bias = .25, curve = new Float32Array(points);
  const tube = s => Math.tanh(g * (s + bias)) - Math.tanh(g * bias), tubeScale = tube(1), tapeScale = Math.tanh(g);
  for (let i = 0; i < points; i++) {
    const s = 2 * i / (points - 1) - 1;
    curve[i] = mode === 'tube' ? tube(s) / tubeScale : mode === 'distortion' ? Math.max(-1, Math.min(1, g * s)) : Math.tanh(g * s) / tapeScale;
  }
  return curve;
}

/** A stereo peak limiter node (peak-limiter.worklet.js) holding samples within ceiling. */
const limiter = (context, ceiling) => new AudioWorkletNode(context, 'peak-limiter', {
  numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit', outputChannelCount: [2], processorOptions: { ceiling },
});

/** The chain in context. With compressorView (the compressor's envelope), the curve shows the live input level and
 *  gain reduction while the context runs. limitOutput adds the final −1 dBFS limiter of live playback; exports get it
 *  from render.js instead, which also limits renders that skip this chain. */
export async function createFx(context, initial, { compressorView, limitOutput = false } = {}) {
  await Promise.all(['./loudness-leveler.worklet.js', './peak-limiter.worklet.js'].map(file => context.audioWorklet.addModule(new URL(file, import.meta.url))));
  const input = context.createGain(), output = context.createGain();
  const filters = initial.bands.map(band => new BiquadFilterNode(context, { type: band.type }));
  // The EQ's boosts stop at full scale, which is also the end of the saturator's curve.
  const eqLimit = limiter(context, 1);
  // The saturator: dry and wet in parallel (Mix), the shaper oversampled against aliasing, the sum held at full scale.
  const satDry = context.createGain(), satWet = context.createGain(), satSum = context.createGain(), satOut = limiter(context, 1);
  const shaper = new WaveShaperNode(context, { oversample: '4x' });
  const dcBlock = new BiquadFilterNode(context, { type: 'highpass', frequency: 8, Q: -3 });
  eqLimit.connect(satDry).connect(satSum);
  shaper.connect(dcBlock).connect(satWet).connect(satSum);
  satSum.connect(satOut);
  // DynamicsCompressorNode stops at ratio 20, knee 40 dB and 1 s of attack and release.
  const comp = context.createDynamicsCompressor(), makeup = context.createGain(), bus = context.createGain();
  comp.connect(makeup).connect(bus);
  const final = limitOutput ? limiter(context, OUTPUT_CEILING) : null;
  if (final) final.connect(output);
  const end = final ?? output;
  const leveler = new AudioWorkletNode(context, 'loudness-leveler', {
    numberOfInputs: 2, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit', outputChannelCount: [2],
  });
  const weighted = kWeighted(bus);
  let leveling, previous, wiredEq;
  function set(param, value) {
    if (previous) param.setTargetAtTime(value, context.currentTime, .01);
    else param.value = value;
  }
  /** Chains the bands that are on between the input and the saturator. */
  function wireEq(on) {
    input.disconnect();
    for (const filter of filters) filter.disconnect();
    filters.filter((_, i) => on[i]).reduce((prev, filter) => prev.connect(filter), input).connect(eqLimit);
    wiredEq = on.join();
  }
  function update(settings) {
    const on = settings.bands.map(band => band.on !== false);
    if (on.join() !== wiredEq) wireEq(on);
    settings.bands.forEach((band, i) => {
      set(filters[i].frequency, Math.min(band.frequency, context.sampleRate / 2));
      set(filters[i].Q, band.Q ?? 1);
      set(filters[i].gain, band.gain ?? 0);
    });
    if (previous?.satMode !== settings.satMode || previous?.drive !== settings.drive) shaper.curve = saturationCurve(settings.satMode, settings.drive);
    if (Boolean(previous?.saturator) !== settings.saturator) {
      if (settings.saturator) eqLimit.connect(shaper); else if (previous) eqLimit.disconnect(shaper);
    }
    set(satDry.gain, settings.saturator ? 1 - settings.satMix : 1);
    set(satWet.gain, settings.saturator ? settings.satMix : 0);
    set(comp.threshold, settings.threshold); set(comp.ratio, Math.min(20, settings.ratio)); set(comp.knee, Math.min(40, settings.knee));
    set(comp.attack, Math.min(1, settings.attack)); set(comp.release, Math.min(1, settings.release));
    set(makeup.gain, 10 ** (settings.makeup / 20));
    if (previous?.compressor !== settings.compressor) {
      if (previous) satOut.disconnect(previous.compressor ? comp : bus);
      satOut.connect(settings.compressor ? comp : bus);
    }
    const enabled = Boolean(settings.compressor && settings.autoLevel);
    if (enabled !== leveling) {
      if (leveling !== undefined) bus.disconnect(leveling ? leveler : end);
      if (enabled) {
        if (leveling === false) leveler.port.postMessage('reset');
        bus.connect(leveler, 0, 0);
        weighted.connect(leveler, 0, 1);
        leveler.connect(end);
      } else {
        if (leveling) {
          weighted.disconnect(leveler);
          leveler.disconnect(end);
        }
        bus.connect(end);
      }
      leveling = enabled;
    }
    previous = settings;
  }
  update(initial);
  if (compressorView) showCompressor(context, satOut, compressorView, () => previous.compressor);
  return { input, output, update };
}

/** Feeds the compressor's curve the peak level going in, once a frame, while it compresses and sound comes. */
function showCompressor(context, source, view, active) {
  const probe = new AnalyserNode(context, { fftSize: 1024 }), samples = new Float32Array(probe.fftSize);
  source.connect(probe);
  let shown = false;
  const frame = () => {
    requestAnimationFrame(frame);
    const envelope = shadcn()?.envelope;
    if (!envelope) return;
    probe.getFloatTimeDomainData(samples);
    let peak = 0;
    for (const x of samples) peak = Math.max(peak, Math.abs(x));
    const level = 20 * Math.log10(peak);
    if (active() && context.state === 'running' && level > -90) { envelope.input(view, level); shown = true; }
    else if (shown) { envelope.input(view, null); shown = false; }
  };
  requestAnimationFrame(frame);
}

/** Writes a preset (fx-presets.js) into the FX controls; the bound knobs follow the envelopes. */
export function applyPreset(preset) {
  const { envelope, knob } = shadcn();
  const { eq, saturator: sat, compressor: comp } = preset;
  envelope.params($('fx-eq'), { bands: params('fx-eq').bands.map(band => ({ ...band, ...eq[band.id] })) });
  const { on, ...dynamics } = comp;
  envelope.params($('fx-comp'), dynamics);
  $('fx-saturator').checked = sat.on; markMode(sat.mode);
  knob.value($('fx-drive'), sat.drive); knob.value($('fx-sat-mix'), sat.mix);
  $('fx-compressor').checked = on; $('fx-auto-level').checked = preset.autoLevel;
}
function markMode(mode) {
  for (const button of $('fx-sat-mode').querySelectorAll('.toggle')) button.setAttribute('aria-pressed', String(button.value === mode));
}

/** The first preset whose every value the settings hold (frequencies and times to 0.1 %), else undefined. */
export function matchingPreset(settings) {
  const near = (a, b) => Math.abs(a - b) <= 1e-3 * Math.max(1, Math.abs(b));
  return FX_PRESETS.find(preset => {
    const { eq, saturator: sat, compressor: comp } = preset;
    const bandOk = band => !eq[band.id] || Object.entries(eq[band.id]).every(([key, value]) =>
      key === 'on' ? (band.on !== false) === value : near(band[key] ?? (key === 'Q' ? 1 : 0), value));
    return settings.bands.every(bandOk) && settings.saturator === sat.on && settings.satMode === sat.mode
      && near(settings.drive, sat.drive) && near(settings.satMix, sat.mix) && settings.compressor === comp.on
      && settings.autoLevel === preset.autoLevel && ['threshold', 'ratio', 'knee', 'makeup', 'attack', 'release'].every(key => near(settings[key], comp[key]));
  });
}

/** Wires the preset list and the saturator's modes; changed() runs after each change the chain must hear. */
export function initFxControls(changed) {
  const select = $('fx-preset');
  select.replaceChildren(...FX_PRESETS.map(preset => new Option(preset.name, preset.id)),
    Object.assign(new Option('Custom', 'custom'), { hidden: true, disabled: true }));
  select.onchange = () => { applyPreset(FX_PRESETS.find(preset => preset.id === select.value)); changed(); };
  for (const button of $('fx-sat-mode').querySelectorAll('.toggle')) button.onclick = () => { markMode(button.value); changed(); };
}
/** Shows the preset the settings match, or Custom. */
export function showPreset(settings) {
  const select = $('fx-preset'), custom = select.querySelector('option[value="custom"]');
  const id = matchingPreset(settings)?.id ?? 'custom';
  custom.hidden = custom.disabled = id !== 'custom';
  select.value = id;
}
