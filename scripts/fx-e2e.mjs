import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

/** Sets an FX control as a drag of its knob does. */
const turn = (page, id, value) => page.locator('#fx-' + id).evaluate((input, v) => {
  input.value = v;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}, value);

/** The FX section's defaults, the human's choice of 2026-12-01, and the master volume at 100 %. */
export async function checkFxDefaults(page) {
  const { settings, amp } = await page.evaluate(async () => {
    const fx = await import('./fx.js');
    return { settings: fx.fxSettings(), amp: fx.ampSettings() };
  });
  const { bands, ...rest } = settings;
  assert.deepEqual(bands.map(band => [band.id, band.on !== false, band.frequency, band.gain]),
    [['lowcut', true, 30, 0], ['low', true, 180, 3.5], ['mid', true, 500, -1.5], ['high', true, 6000, .5]]);
  assert.deepEqual(rest, { saturator: true, satMode: 'tape', drive: 3, satMix: .85, compressor: true, autoLevel: false,
    threshold: -24, ratio: 4, knee: 6, makeup: 3, attack: .005, release: .12 });
  assert.deepEqual([amp.attack, amp.decay, amp.sustain, amp.release], [.02, .3, 1, .8]);
  assert.deepEqual(await page.evaluate(() => ['fx-output', 'gain', 'volume'].map(id => document.getElementById(id).value)), ['1', '100', '1']);
  assert.equal(await page.locator('#fx-preset').inputValue(), 'default');
}

/** Every FX stage off and the EQ flat: below full scale the chain passes the signal unchanged. */
export async function bypassFx(page) {
  for (const id of ['compressor', 'saturator', 'amp', 'lowcut-on']) await page.locator('#fx-' + id).uncheck();
  for (const id of ['low', 'mid', 'high']) await turn(page, id, 0);
}

/** Back to the authored FX: the Default preset and the Amp on. */
export async function restoreFx(page) {
  await page.selectOption('#fx-preset', 'default');
  await page.locator('#fx-amp').check();
}

export async function checkFx(page) {
  assert.equal(await page.locator('#sound-engine + #fx').count(), 1);
  assert.equal(await page.locator('#fx-eq .envelope-handle').count(), 4);
  assert.equal(await page.locator('#fx-comp .envelope-handle').count(), 2);
  const settings = () => page.evaluate(async () => (await import('./fx.js')).fxSettings());
  const dial = (id, value) => turn(page, id, value);
  // Each genre preset sets every control; a change after it shows Custom, and Default restores the authored state.
  const authored = await settings();
  assert.equal(await page.locator('#fx-preset').inputValue(), 'default');
  assert.deepEqual(await page.locator('#fx-preset option:not([hidden])').evaluateAll(options => options.map(o => o.value)),
    ['default', 'metal', 'orchestral', 'electronic', 'ambient', 'chiptune', 'lofi']);
  await page.selectOption('#fx-preset', 'metal');
  const metal = await settings();
  assert.deepEqual([metal.saturator, metal.satMode, metal.drive, metal.threshold, metal.ratio], [true, 'distortion', 12, -24, 4]);
  assert.equal(await page.locator('#fx-mix, #fx-decay').count(), 0, 'no reverb in the chain');
  assert.deepEqual(metal.bands.map(band => [band.id, band.on !== false, band.frequency]), [['lowcut', true, 60], ['low', true, 160], ['mid', true, 800], ['high', true, 5000]]);
  assert.equal(await page.locator('#fx-lowcut-on').isChecked(), true);
  assert.equal(await page.locator('#fx-sat-mode [aria-pressed=true]').getAttribute('value'), 'distortion');
  assert.equal(await page.locator('output[for=fx-threshold]').textContent(), '-24.0 dB');
  await dial('mid', -6);
  assert.equal(await page.locator('#fx-preset').inputValue(), 'custom');
  await page.selectOption('#fx-preset', 'default');
  assert.deepEqual(await settings(), authored);
  assert.equal(await page.locator('#fx-preset').inputValue(), 'default');
  const handle = page.locator('#fx-eq .envelope-handle').nth(1);
  const before = (await settings()).bands[1].frequency;
  await handle.focus(); await handle.press('ArrowRight');
  assert.ok((await settings()).bands[1].frequency > before);
  await page.getByRole('button', { name: 'Reset EQ' }).click();
  assert.equal((await settings()).bands[1].frequency, before);

  // Measure the same graph used for live playback with a half-second tone followed by silence.
  async function probe(frequency = 1200, limitOutput = false) {
    return page.evaluate(async ([frequency, limitOutput]) => {
      const { createFx, fxSettings } = await import('./fx.js');
      const rate = 48000, ctx = new OfflineAudioContext(2, rate, rate);
      const buffer = ctx.createBuffer(2, rate / 2, rate);
      for (let ch = 0; ch < 2; ch++) {
        const pcm = buffer.getChannelData(ch);
        for (let i = 0; i < pcm.length; i++) pcm[i] = .8 * Math.sin(2 * Math.PI * frequency * i / rate);
      }
      const source = ctx.createBufferSource(), fx = await createFx(ctx, fxSettings(), { limitOutput });
      source.buffer = buffer; source.connect(fx.input); fx.output.connect(ctx.destination); source.start();
      const samples = (await ctx.startRendering()).getChannelData(0);
      const rms = (a, b) => Math.sqrt(samples.subarray(a, b).reduce((sum, x) => sum + x*x, 0) / (b-a));
      // Harmonic levels relative to the fundamental (Goertzel over a whole number of periods at 1200 Hz).
      const level = f => {
        let re = 0, im = 0;
        for (let i = 12000; i < 22000; i++) { re += samples[i] * Math.cos(2 * Math.PI * f * i / rate); im -= samples[i] * Math.sin(2 * Math.PI * f * i / rate); }
        return Math.hypot(re, im);
      };
      const h1 = level(frequency);
      const peak = samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0);
      return { tone: rms(12000, 22000), tail: rms(26000, 34000), h2: level(2 * frequency) / h1, h3: level(3 * frequency) / h1, peak };
    }, [frequency, limitOutput]);
  }
  assert.equal((await settings()).autoLevel, false);
  assert.equal((await settings()).compressor, true);
  await page.locator('#fx-auto-level').check();
  // Step the input level between two steady tones. The same default must converge from either direction.
  const leveled = await page.evaluate(async () => {
    const { createFx, fxSettings } = await import('./fx.js');
    const rate = 48000, ctx = new OfflineAudioContext(2, 8 * rate, rate);
    const tone = ctx.createOscillator(), gain = ctx.createGain(), fx = await createFx(ctx, fxSettings());
    tone.frequency.value = 1000;
    gain.gain.setValueAtTime(.08, 0); gain.gain.setValueAtTime(.45, 4);
    tone.connect(gain).connect(fx.input); fx.output.connect(ctx.destination); tone.start();
    const samples = (await ctx.startRendering()).getChannelData(0);
    function dbAt(seconds) {
      const window = samples.subarray(seconds * rate, (seconds + .5) * rate);
      return 10 * Math.log10(window.reduce((sum, x) => sum + x*x, 0) / window.length);
    }
    return [dbAt(3.5), dbAt(7.5)];
  });
  assert.ok(Math.abs(leveled[1] - leveled[0]) < 1, `steady output levels: ${leveled.join(', ')} dBFS`);
  await page.locator('#fx-auto-level').uncheck();
  await page.locator('#fx-compressor').uncheck();
  assert.equal(await page.locator('#fx-auto-level').isDisabled(), true);
  await bypassFx(page);
  const dry = await probe();
  assert.ok(Math.abs(dry.tone - .8 / Math.sqrt(2)) < .001 && dry.tail < .00001);
  // The saturator: tape and distortion add odd harmonics, tube even ones too; distortion bends hardest. Off, the
  // signal passes unchanged.
  await page.locator('#fx-saturator').check(); await dial('sat-mix', 1); await dial('drive', 12);
  const harmonics = {};
  for (const mode of ['tape', 'tube', 'distortion']) {
    await page.click(`#fx-sat-mode .toggle[value=${mode}]`);
    assert.equal((await settings()).satMode, mode);
    harmonics[mode] = await probe();
  }
  assert.ok(harmonics.tape.h3 > .05 && harmonics.tape.h2 < .001, `tape ${JSON.stringify(harmonics.tape)}`);
  assert.ok(harmonics.tube.h2 > .02, `tube ${JSON.stringify(harmonics.tube)}`);
  assert.ok(harmonics.distortion.h3 > harmonics.tape.h3, `distortion ${JSON.stringify(harmonics.distortion)}`);
  await page.click('#fx-sat-mode .toggle[value=tape]'); await dial('sat-mix', .5); await dial('drive', 6);
  await page.locator('#fx-saturator').uncheck();
  assert.equal((await probe()).tone, dry.tone);
  // The low cut takes a 100 Hz tone down by more than 30 dB at 1 kHz; off, the tone passes again.
  const lowTone = (await probe(100)).tone;
  await page.locator('#fx-lowcut-on').check(); await dial('lowcut', 1000);
  assert.ok(20 * Math.log10((await probe(100)).tone / lowTone) < -30);
  await page.locator('#fx-lowcut-on').uncheck();
  assert.equal((await probe(100)).tone, lowTone);
  // The mid band sits at 500 Hz by default; a tone there falls by its gain.
  await dial('mid', -12);
  assert.equal((await settings()).bands.find(band => band.id === 'mid').gain, -12);
  assert.ok(Math.abs(20 * Math.log10((await probe(500)).tone / dry.tone) + 12) < .15);
  await dial('mid', 0);
  await dial('threshold', -40); await dial('ratio', 12); await dial('makeup', 0);
  await dial('attack', .005); await dial('release', .12);
  await page.locator('#fx-compressor').check();
  const compressed = (await probe()).tone;
  assert.ok(compressed < dry.tone * .6);
  // Knee and makeup reach the node: 12 dB of makeup raises the compressed tone by 12 dB.
  await dial('knee', 12);
  const softer = (await probe()).tone;
  await dial('makeup', 12);
  assert.deepEqual([(await settings()).knee, (await settings()).makeup], [12, 12]);
  assert.ok(Math.abs(20 * Math.log10((await probe()).tone / softer) - 12) < .1);
  // The live output's final limiter holds the boosted tone at −1 dBFS.
  const ceiling = 10 ** (-1 / 20), boosted = await probe(1200, true);
  assert.ok(boosted.peak <= ceiling && boosted.peak > ceiling * .99, `final limiter: peak ${boosted.peak}`);
  await dial('knee', 6); await dial('makeup', 0);
  await page.locator('#fx-compressor').uncheck();
  // No stage clips: a 12 dB boost of the −2 dBFS tone stops at full scale after the EQ, and so does the saturator's
  // hottest setting after it.
  await dial('mid', 12);
  const eqBoost = await probe(500);
  assert.ok(eqBoost.peak <= 1 && eqBoost.tone > .65, `EQ limiter: ${JSON.stringify(eqBoost)}`);
  await page.locator('#fx-saturator').check(); await page.click('#fx-sat-mode .toggle[value=tube]');
  await dial('sat-mix', 1); await dial('drive', 24);
  assert.ok((await probe(500)).peak <= 1, 'saturator limiter');
  await page.click('#fx-sat-mode .toggle[value=tape]'); await dial('sat-mix', .5); await dial('drive', 6);
  await page.locator('#fx-saturator').uncheck();

  await page.locator('label.album:has(input[value="doom-1993"])').click();
  await page.waitForFunction(() => document.querySelector('#album-title').textContent === 'Doom');
  const download = page.waitForEvent('download');
  await page.locator('#tracks .track-download').first().click();
  const bytes = await readFile(await (await download).path());
  // The Amp fades the export in over its one-second attack: 0.2 to 0.3 s plays at about a quarter of the level.
  await page.locator('#fx-amp').check(); await dial('amp-attack', 1);
  assert.equal((await page.evaluate(async () => (await import('./fx.js')).ampSettings())).attack, 1);
  const fadedDownload = page.waitForEvent('download');
  await page.locator('#tracks .track-download').first().click();
  const faded = await readFile(await (await fadedDownload).path());
  const windowRms = wav => {
    const pcm = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) >> 1);
    let sum = 0;
    for (let i = 0.2 * 48000 * 2; i < 0.3 * 48000 * 2; i++) sum += pcm[i] * pcm[i];
    return Math.sqrt(sum / (0.1 * 48000 * 2));
  };
  assert.ok(windowRms(bytes) > 100 && windowRms(faded) < windowRms(bytes) / 2, `amp fade-in: ${windowRms(faded)} vs ${windowRms(bytes)}`);
  await page.locator('#fx-amp').uncheck(); await dial('amp-attack', .02);
  // Full distortion drives the export to full scale; it ends at the final limiter, no sample beyond −1 dBFS.
  await page.locator('#fx-saturator').check(); await page.click('#fx-sat-mode .toggle[value=distortion]');
  await dial('sat-mix', 1); await dial('drive', 24);
  const hotDownload = page.waitForEvent('download');
  await page.locator('#tracks .track-download').first().click();
  const hot = await readFile(await (await hotDownload).path());
  const hotPcm = new Int16Array(hot.buffer, hot.byteOffset + 44, (hot.length - 44) >> 1);
  const exportPeak = hotPcm.reduce((max, x) => Math.max(max, Math.abs(x)), 0);
  assert.ok(exportPeak <= Math.ceil(ceiling * 32768) && exportPeak > ceiling * 32768 * .99, `export peak ${exportPeak}`);
  await restoreFx(page);
  assert.deepEqual(await settings(), authored);
  assert.equal(await page.locator('#fx-preset').inputValue(), 'default');

  // The Amp's Output knob, the keyboard's OUTPUT slider and the player's volume are one master volume.
  await dial('output', .3);
  assert.deepEqual(await page.evaluate(() => [document.querySelector('#gain').value, document.querySelector('#volume').value]), ['30', '0.3']);
  await page.locator('#gain').fill('75');
  assert.equal(await page.locator('#fx-output').inputValue(), '0.75');
  await page.locator('#mute').click();
  assert.equal(await page.locator('#fx-output').inputValue(), '0');
  await page.locator('#mute').click();
  assert.equal(await page.locator('#fx-output').inputValue(), '0.75', 'unmuting restores the volume');
  await dial('output', 1);
}
