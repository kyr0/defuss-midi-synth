// The game music player: the albums of music/index.json played by the page's synthesizer, on the SoundFont or the FM
// engine. The controls use defuss-shadcn's Audio markup and styles, but this module drives them: the sound comes from
// the AudioWorklet, not from an <audio> element.
import { PROFILE_DESCRIPTORS } from './synth/index.js';
import { soundCards, cardSources, SF2_ENGINES, soundFonts, soundFontSource, soundFontTrimDb } from './sound-cards.js';
import { mountCrate } from './crates.js';
import { createOplPlayer } from './vgm-player.js';
import { renderWav, save } from './render.js';

/** Lucide icons (ISC licence, lucide.dev), 24-unit outlines. */
const ICONS = {
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  pause: '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',
  'skip-back': '<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" x2="5" y1="19" y2="5"/>',
  'skip-forward': '<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" x2="19" y1="5" y2="19"/>',
  'rotate-ccw': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  'rotate-cw': '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  'volume-2': '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
  download: '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
  'volume-x': '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/>',
};
const icon = name => `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
/** Sets a defuss-shadcn slider's value from code: its script redraws the filled track only on the user's input. */
function setRange(input, value) {
  input.value = String(value);
  const min = Number(input.min || 0), max = Number(input.max || 100);
  input.style.setProperty('--slider-value', `${max > min ? (Number(input.value) - min) / (max - min) * 100 : 0}%`);
}
/** The gain of Bergium's input over the synthesizer's own level (src/voices.ts sets that level); the human asked twice
 *  for a stronger picture (2026-11-24). */
const VISUAL_GAIN = 4;
const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
/** An element with properties (a name with a dash is an attribute) and children. */
function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) if (key.includes('-')) e.setAttribute(key, value); else e[key] = value;
  e.append(...children);
  return e;
}

/**
 * Builds the player in its section and returns its handle.
 * - startAudio(initial): starts the page's MidiSynth once, using the first caller's engine and bank.
 * - analyser(): the AnalyserNode on the synthesizer's output, or undefined before the start.
 * - engineChanged(info): the piano's lists follow the engine.
 * - setVolume(value): the page's output gain, 0 to 1; volumeChanged(value) is the player's call back into it.
 * - message(text): the display's status line.
 * - soundFontName(): what the SoundFont engines play, for the bank line.
 * - userFont(): the bytes of the user's SF2 file, once loaded; useFont(source, name) records the SoundFont now playing.
 * - sound(album): what a WAV download plays on (docs/render.js): the engine shown, album's FM bank, the SoundFont.
 * - progress(event): the page's progress bar.
 */
export async function createPlayer({ startAudio, readWasm, startOutput, analyser, engineChanged, message, setVolume, setCardGain, soundFontName, userFont, useFont, storageWarning, sound, progress }) {
  const $ = id => document.getElementById(id);
  for (const slot of document.querySelectorAll('#player [data-icon]')) slot.outerHTML = icon(slot.dataset.icon);
  const music = new URL('./music/', import.meta.url);
  const [games, computer, cards] = await Promise.all([
    ...['index.json', 'computer-music.json'].map(async file => {
      const response = await fetch(new URL(file, music));
      if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
      return (await response.json()).albums;
    }), soundCards(),
  ]);
  const libraryLabel = list => `${list.length} ALBUMS · ${list.reduce((n, a) => n + a.editions.reduce((m, e) => m + e.tracks.length, 0), 0)} TRACKS`;
  const labels = [libraryLabel(games), libraryLabel(computer)];
  const opl = createOplPlayer(readWasm, progress);
  // album shown; current is what the synthesizer holds: {album, edition, index} or a file of the user's. An album's list
  // holds the tracks of all its editions (GM first), each row naming its edition.
  // The page opens on Warcraft II, the first album (the human's choice of 2026-11-24).
  let album = games[0];
  const entries = a => a.editions.flatMap(e => e.tracks.map((track, index) => ({ edition: e, index, track })));
  const position = (a, e, index) => entries(a).findIndex(x => x.edition === e && x.index === index);
  let current = null, playing = false, duration = 0, busy = false, muted = false, volume = Number($('volume').value);
  const transport = async () => current?.album.computer ? opl : start();
  const act = fn => () => fn().catch(error => message(error.message));

  function sleeve(a) {
    const label = el('label', { className: a.thumbnail ? 'album' : 'album crate-spine', title: a.title },
      el('input', { type: 'radio', name: 'album', value: a.id, checked: a === album }));
    if (a.year) label.append(el('span', { className: 'album-year', textContent: String(a.year), 'aria-hidden': 'true' }));
    if (a.thumbnail) label.append(
      el('div', { className: 'shader', 'data-effect': 'crt', 'data-curve': '0.25', 'data-scanlines': '150', 'data-glow': '0.4', 'data-speed': '0', 'aria-hidden': 'true' },
        el('img', { src: new URL(a.thumbnail, music).href, alt: '', width: 240, height: 320 })));
    const n = a.editions[0].tracks.length;
    label.append(el('strong', { textContent: a.title }), el('small', { textContent: a.computer
      ? `${n} ${n === 1 ? 'recording' : 'recordings'}` : [a.composers[0], a.platform, a.source].filter(Boolean).join(' · ') }));
    // A sleeve chosen in the crates plays the album's first track and brings the player into view.
    label.querySelector('input').onchange = () => {
      showAlbum(a); $('player').scrollIntoView({ behavior: 'smooth', block: 'start' });
      play(a, a.editions[0], 0).catch(error => message(error.message));
    };
    return label;
  }
  $('open-file').onclick = () => $('file').click();
  mountCrate({ id: 'albums', albums: games, search: 'game-search', count: 'game-count', sleeve, upload: $('your-midi') });
  mountCrate({ id: 'computer-albums', albums: computer, search: 'computer-search', count: 'computer-count', sleeve });
  let visualAlbum, revealTimer;
  function hideVisual() {
    clearTimeout(revealTimer);
    visualAlbum = undefined;
    $('visual-panel').inert = true;
  }
  function showAlbum(next) {
    if (next !== album) hideVisual();
    album = next;
    $('player').classList.toggle('local-file', Boolean(album.local));
    $('cover-art').hidden = !album.thumbnail;
    if (!album.thumbnail) $('player-cover').removeAttribute('src');
    else $('player-cover').src = new URL(album.thumbnail, music).href;
    for (const input of document.querySelectorAll('.crates .album input')) input.checked = input.value === album.id;
    $('release-type').textContent = album.local ? 'YOUR MIDI' : album.computer ? 'COMPUTER MUSIC' : 'GAME MUSIC';
    $('library').textContent = album.local ? '1 FILE' : labels[Number(Boolean(album.computer))];
    $('album-title').textContent = album.title;
    $('album-line').textContent = album.local ? album.details : album.computer ? 'The OPL Archive · VGZ recordings' : [album.year, album.composers.join(', '), album.platform, album.source].filter(Boolean).join(' · ');
    $('previous').disabled = $('next').disabled = Boolean(album.local);
    showBank();
    listTracks();
  }
  /** The engines that play the game banks: libADLMIDI on one OPL3, on one CQM, and the legacy multi-chip engine. */
  const FM = new Set(['sb16-opl3', 'sb16-cqm', 'fm']);
  /** The built-in engines' names; a profile is named by its descriptor. */
  const ENGINE_NAMES = { 'sb16-opl3': 'Sound Blaster 16 (OPL3)', 'sb16-cqm': 'Sound Blaster 16 (CQM)', soundfont: 'TinySoundFont', fluidsynth: 'FluidSynth' };
  const SF2 = new Set(SF2_ENGINES);
  const engineName = (kind, synth) => ENGINE_NAMES[kind] ?? PROFILE_DESCRIPTORS[kind]?.label ?? synth?.info.engine ?? kind;
  // The page's sound before the user picks one (the human's choice of 2026-12-01): the PCI 128's SF2 on FluidSynth.
  const DEFAULT_FONT = 'pci128.sf2', DEFAULT_ENGINE = 'fluidsynth';
  let engineKind = DEFAULT_ENGINE;
  const lastVariant = new Map(cards.map(card => [card.id, card.variants[0]]));
  const loaded = new Map(), packs = {};
  function remember(variant, sources) {
    if (sources?.assets) packs[variant.kind] = sources;
    loaded.set(variant.kind, variant);
  }
  /** Starts audio once, on variant's card or, without one, with the default SoundFont; resolves with the synthesizer. */
  async function start(variant) {
    let sources, initialized = false;
    const synth = await startAudio(async () => {
      initialized = true;
      if (!variant) {
        const source = await soundFontSource(DEFAULT_FONT, progress, storageWarning);
        useFont(source, soundFonts.find(f => f.id === DEFAULT_FONT).name);
        return { engine: DEFAULT_ENGINE, soundfont: source };
      }
      sources = await cardSources(variant, progress, storageWarning);
      return { engine: variant.kind, profileSources: sources?.assets ? { [variant.kind]: sources } : undefined };
    });
    if (initialized && variant) remember(variant, sources);
    else if (initialized) { sf2Fonts.set(DEFAULT_ENGINE, DEFAULT_FONT); sf2Kind = DEFAULT_ENGINE; }
    return synth;
  }
  /** Marks kind's engine as playing: variant's card and toggle, or on an SF2 engine the SoundFont row; trimDb is the gain
   *  trim of card-loudness.json. */
  function markEngine(kind, variant, trimDb = variant?.trimDb ?? 0) {
    engineKind = kind;
    $('sf2-engine').value = SF2.has(kind) ? kind : '';
    const selectedCard = cards.find(card => card.variants.includes(variant));
    setCardGain(10 ** (trimDb / 20));
    for (const card of cards) {
      const active = card === selectedCard;
      if (active) lastVariant.set(card.id, variant);
      const cover = $(`cover-${card.id}`);
      cover.setAttribute('aria-pressed', String(active));
      for (const button of cover.parentElement.querySelectorAll('.toggle')) {
        button.setAttribute('aria-pressed', String(active && button.value === (variant.file ?? variant.kind)));
      }
    }
  }
  /** The bank: on an FM engine a list of the synthesizer's banks (only the album's before audio starts), the playing
   *  bank chosen, with the user's WOPL file when one is loaded; on another engine its SoundFont's or its own name. */
  let shownSynth, picked = null;
  function showBank(synth = shownSynth) {
    shownSynth = synth;
    const kind = synth?.info.kind ?? engineKind;
    const fm = FM.has(kind), list = $('fm-banks');
    if (album.computer) {
      list.hidden = true; $('soundfont-name').hidden = false; $('soundfont-name').textContent = 'Nuked OPL · register playback'; return;
    }
    list.hidden = !fm; $('soundfont-name').hidden = fm;
    if (!fm) { $('soundfont-name').textContent = SF2.has(kind) ? soundFontName() : engineName(kind, synth); return; }
    const info = synth?.info.fm, bank = info?.bank ?? album.fm?.bank ?? 0;
    const names = info ? info.banks.map((name, i) => [i, name]) : album.fm ? [[album.fm.bank, album.fm.name]] : [];
    list.replaceChildren(...(bank < 0 ? [new Option('Your WOPL file', '-1')] : []),
      ...names.map(([i, name]) => new Option(`${i} · ${name}${i === album.fm?.bank ? ` (${album.title})` : ''}`, String(i))));
    list.value = String(bank);
  }
  // A bank the user picks holds for the album it was picked on; another album plays with its game's bank.
  $('fm-banks').onchange = act(async () => {
    const synth = await start();
    picked = current?.album ?? album;
    await synth.setFmBank(Number($('fm-banks').value));
    showBank(synth); await engineChanged(synth.info);
  });
  /** The game's bank for album on the FM engine, unless the user loaded a WOPL file or picked a bank for it. */
  async function gameBank(synth, a) {
    if (a.local || a.computer || picked === a) return;
    picked = null;
    if (FM.has(synth.info.kind) && synth.info.fm.bank !== -1 && synth.info.fm.bank !== a.fm.bank) { await synth.setFmBank(a.fm.bank); await engineChanged(synth.info); }
  }
  function listTracks() {
    const playing = current?.album === album ? position(album, current.edition, current.index) : -1;
    $('tracks').replaceChildren(...entries(album).map(({ edition, index: i, track }, at) => {
      const input = el('input', { type: 'radio', name: 'track', value: String(at), checked: at === playing });
      input.onchange = () => play(album, edition, i).catch(error => message(error.message));
      return el('li', { className: 'mk-playlist-item' }, el('label', {},
        input,
        el('span', { className: 'mk-playlist-item-index', 'aria-hidden': 'true' }, el('span', { textContent: String(track.number) }),
          el('i', { className: 'mk-playlist-item-bars' }, el('b'), el('b'), el('b'))),
        el('span', { className: 'mk-playlist-item-text' }, el('strong', { textContent: track.title }), el('small', { textContent: album.computer ? [track.artist, track.year].filter(Boolean).join(' · ') : edition.name })),
        el('span', { className: 'mk-playlist-item-duration', textContent: clock(track.duration) }),
        download(album, edition, i)));
    }));
  }
  /** The track's WAV button. A button inside the label does not choose the track: it is interactive content. */
  function download(a, e, index) {
    const track = e.tracks[index];
    const button = el('button', { type: 'button', className: 'btn track-download', 'data-variant': 'ghost', 'data-size': 'sm', 'aria-label': `Download ${track.title} as WAV`, title: 'Download as WAV' });
    button.innerHTML = `${icon('download')}<span>WAV</span>`;
    button.onclick = act(async () => {
      button.disabled = true;
      try {
        if (!a.computer) await start();
        const data = new Uint8Array(await fetchTrack(track)), name = (a.local ? track.title : `${a.title} - ${track.number} ${track.title}`).replace(/[\\/:*?"<>|]+/g, '-');
        message(`Rendering ${track.title} as WAV…`);
        // The file plays to its end on the engine and bank shown, at the album's clock, with two seconds for the last notes.
        const wav = a.computer ? await opl.render(data, track.title) : await renderWav(name, sound(a), offline => { const info = offline.loadMidi(data, { tempo: a.tempo ?? 1 }); offline.play(); return info.duration + 2; }, progress);
        save(wav, `${name}.wav`);
        message(`Downloaded ${track.title} as WAV.`);
      } finally { button.disabled = false; }
    });
    return button;
  }
  async function fetchTrack(track, signal) {
    if (track.data) return track.data;
    const response = await fetch(new URL(track.file.split('/').map(encodeURIComponent).join('/'), music), { signal });
    if (!response.ok) throw new Error(`${track.title}: HTTP ${response.status}`);
    return response.arrayBuffer();
  }

  /** Loads a file into the synthesizer and plays it from the start. */
  async function load(data, entry) {
    const { album: release, edition, index } = entry, track = edition.tracks[index];
    const synth = release.computer ? shownSynth : await start();
    await switches;
    busy = true;
    try {
      opl.close();
      await synth?.stop();
      if (!release.computer) await gameBank(synth, release);
      let info;
      try {
        if (release.computer) {
          opl.load(data, await startOutput(), Number($('speed').value));
          info = { duration: track.duration };
        } else {
          info = await synth.loadMidi(data, { tempo: release.tempo ?? 1 });
          await synth.setPlaybackRate(Number($('speed').value));
        }
      }
      catch (error) {
        // A rejected file unloads the previous one: the player holds nothing.
        current = null; duration = 0; setPlaying(false);
        $('track-title').textContent = 'Choose a track'; setRange($('seek'), 0); $('seek').disabled = true;
        $('time').value = $('duration').value = '0:00';
        for (const input of $('tracks').querySelectorAll('input')) input.checked = false;
        throw error;
      }
      current = entry; duration = info.duration;
      if (release.local) {
        release.title = track.title = info.title || edition.name;
        track.duration = duration;
        const m = info.metadata;
        release.details = m ? [`MIDI format ${m.format}`, `${m.trackCount} MIDI track${m.trackCount === 1 ? '' : 's'}`,
          m.initialBpm && `${Number(m.initialBpm.toFixed(1))} BPM`, m.timeSignature, m.copyright, m.text].filter(Boolean).join(' · ') : 'MUS';
      }
      if (release.local || album !== release) showAlbum(release);
      const title = release.local ? track.title : `${track.title} · ${release.title}`;
      $('track-title').textContent = title;
      $('player-audio').setAttribute('aria-label', title);
      $('seek').max = String(Math.max(duration, 0.1)); setRange($('seek'), 0); $('seek').disabled = false;
      $('duration').value = clock(duration);
      // Prepare immediate visuals before short uploads start. Game covers have a lead-in while the renderer warms up.
      const visualReady = showVisual().catch(error => message(error.message));
      if (!release.thumbnail) await visualReady;
      await (await transport()).play(false); setPlaying(true);
      showBank(synth);
      await visualReady;
      visual?.title(title);
    } finally { busy = false; }
  }
  // Each choice of a track counts; a file that arrives after a later choice is left unplayed.
  let pending, loading = Promise.resolve();
  async function play(a, e, index) {
    pending?.abort();
    const request = new AbortController(), track = e.tracks[index];
    pending = request;
    try {
      const [raw] = await Promise.all([fetchTrack(track, request.signal), a.computer ? startOutput() : start()]);
      const data = a.computer ? await opl.render(raw, track.title, request.signal) : raw;
      const selected = loading.then(() => {
        if (!request.signal.aborted) return load(data, { album: a, edition: e, index });
      });
      loading = selected.catch(() => {});
      await selected;
    } catch (error) {
      if (!request.signal.aborted) throw error;
    } finally { if (pending === request) pending = undefined; }
    if (request.signal.aborted) return;
    const input = $('tracks').querySelector(`input[value="${position(a, e, index)}"]`);
    if (input) { input.checked = true; input.closest('li').scrollIntoView({ block: 'nearest' }); }
    message(a.local ? `Playing ${e.name}.` : `Playing ${track.title} from ${a.title} (${e.name}).`);
  }
  function setPlaying(value) {
    playing = value;
    $('toggle').setAttribute('aria-pressed', String(value));
    $('toggle').setAttribute('aria-label', value ? 'Pause' : 'Play');
    $('player').dataset.playing = String(value);
    if (!value) { hideVisual(); return; }
    if (visualAlbum === current.album) return;
    hideVisual();
    visualAlbum = current.album;
    if (visualAlbum.thumbnail) revealTimer = setTimeout(() => { $('visual-panel').inert = false; }, 2500);
    else $('visual-panel').inert = false;
  }
  async function step(delta) {
    if (album.local) return;
    if (!current?.album) return play(album, album.editions[0], 0);
    const list = entries(current.album), at = position(current.album, current.edition, current.index) + delta;
    if (at >= 0 && at < list.length) return play(current.album, list[at].edition, list[at].index);
    // Past the album's last track the next album plays.
    const albums = current.album.computer ? computer : games;
    const next = albums[(albums.indexOf(current.album) + (delta > 0 ? 1 : albums.length - 1)) % albums.length], all = entries(next);
    const to = delta > 0 ? all[0] : all.at(-1);
    return play(next, to.edition, to.index);
  }
  $('toggle').onclick = act(async () => {
    if (!current) return play(album, album.editions[0], 0);
    const player = await transport();
    if (playing) { await player.pause(); setPlaying(false); }
    else { await player.play(false); setPlaying(true); }
  });
  $('previous').onclick = act(() => step(-1));
  $('next').onclick = act(() => step(1));
  const skip = seconds => act(async () => {
    if (!current) return;
    const player = await transport(), position = (await player.status()).position;
    await player.seek(Math.min(Math.max(0, position + seconds), duration));
  });
  $('back').onclick = skip(-10);
  $('forward').onclick = skip(10);
  // While the user drags the slider the clock leaves it alone; focus alone does not hold it (a click leaves the
  // slider focused, and the bar then stood still).
  let dragging = false;
  $('seek').addEventListener('pointerdown', () => { dragging = true; });
  $('seek').addEventListener('pointerup', () => setTimeout(() => { dragging = false; }, 400));
  $('seek').addEventListener('input', () => { dragging = true; setRange($('seek'), $('seek').value); $('time').value = clock(Number($('seek').value)); });
  $('seek').onchange = act(async () => {
    try { if (current) await (await transport()).seek(Number($('seek').value)); } finally { dragging = false; }
  });
  $('speed').onchange = act(async () => { await (await transport()).setPlaybackRate(Number($('speed').value)); });
  $('volume').oninput = () => { volume = Number($('volume').value); muted = false; $('mute').setAttribute('aria-pressed', 'false'); setVolume(volume); };
  $('mute').onclick = () => { muted = !muted; $('mute').setAttribute('aria-pressed', String(muted)); setVolume(muted ? 0 : volume); };
  // Serialize engine changes. Only the newest waiting choice may change the engine.
  let switches = Promise.resolve(), requested = 0;
  /** Runs change(current) after the earlier changes, with busy marked busy; change resolves with the synthesizer, or
   *  nothing when a newer choice came (current() is false). */
  function serialize(busy, change) {
    const ticket = ++requested, current = () => ticket === requested;
    const select = async () => {
      if (!current()) return;
      $('card-status').textContent = '';
      busy.setAttribute('aria-busy', 'true');
      try {
        const synth = await change(current);
        if (!synth) return;
        const kind = synth.info.kind;
        await gameBank(synth, album);
        showBank(synth); await engineChanged(synth.info);
        message(`${engineName(kind, synth)}${SF2.has(kind) ? ` · ${soundFontName()}` : ''}: ${FM.has(kind) ? `${synth.info.fm.banks[synth.info.fm.bank] ?? 'your bank'}, ${synth.info.maxVoices} voices` : `${synth.info.presets.length} presets`}.`);
      } catch (error) {
        if (current()) {
          $('sf2-engine').value = SF2.has(engineKind) ? engineKind : '';
          $('sf2-font').value = sf2Fonts.get(sf2Kind) ?? $('sf2-font').value; fontEngines();
          $('card-status').textContent = error.message; message(error.message);
        }
      } finally { busy.removeAttribute('aria-busy'); }
    };
    switches = switches.then(select, select);
    return switches;
  }
  function selectCard(card, variant) {
    return serialize($(`cover-${card.id}`), async current => {
      const kind = variant.kind, synth = await start(variant);
      if (variant.file && loaded.get(kind) !== variant) {
        const sources = await cardSources(variant, progress, storageWarning);
        if (!current()) return;
        await synth.useProfile(kind, sources);
        remember(variant, sources);
      } else if (synth.info.kind !== kind) await synth.useEngine(kind);
      markEngine(kind, variant);
      return synth;
    });
  }
  // The SoundFont row: a SoundFont (the PCI 128's SF2 or ECW SF3s, TimGM6mb or the user's file) on TinySoundFont or FluidSynth. Each
  // engine keeps the SoundFont it loaded last (sf2Fonts), so a switch back loads nothing.
  const sf2Fonts = new Map();
  let sf2Kind = 'soundfont';
  $('sf2-font').replaceChildren(...soundFonts.map(font => new Option(font.label, font.id)),
    Object.assign(new Option('Your SoundFont file', 'custom'), { hidden: true, disabled: true }));
  /** The engines that play the row's SoundFont, the others disabled in the engine list (TinySoundFont plays no SF3). */
  function fontEngines(font = $('sf2-font').value) {
    const engines = soundFonts.find(f => f.id === font)?.engines ?? SF2_ENGINES;
    for (const option of $('sf2-engine').options) if (option.value) option.disabled = !engines.includes(option.value);
    return engines;
  }
  /** Plays the SoundFont chosen in the row on kind's engine; without an engine chosen, on the one that played last. An
   *  engine that cannot play the SoundFont gives way to one that can. */
  function selectSoundFont(kind = $('sf2-engine').value || sf2Kind, font = $('sf2-font').value) {
    const engines = fontEngines(font);
    if (!engines.includes(kind)) kind = engines.at(-1);
    return serialize($('sf2-player'), async current => {
      const source = font === 'custom' ? userFont() : await soundFontSource(font, progress, storageWarning);
      if (!current()) return;
      let fresh = false;
      const synth = await startAudio(() => { fresh = true; return { engine: kind, soundfont: source }; });
      if (!fresh && sf2Fonts.get(kind) !== font) await synth.useSoundFont(source, kind);
      else if (synth.info.kind !== kind) await synth.useEngine(kind);
      sf2Fonts.set(kind, font); sf2Kind = kind;
      useFont(source, font === 'custom' ? undefined : soundFonts.find(f => f.id === font).name);
      markEngine(kind, undefined, font === 'custom' ? 0 : soundFontTrimDb(kind, font));
      return synth;
    });
  }
  $('sf2-engine').onchange = () => selectSoundFont();
  $('sf2-font').onchange = () => selectSoundFont();
  $('sound-cards').replaceChildren(...cards.map(card => {
    const cover = el('button', { id: `cover-${card.id}`, className: 'card-cover', type: 'button', 'aria-label': `${card.name} (${card.year})` },
      el('img', { src: card.cover.href, alt: '' }), el('span', { className: 'album-year', textContent: String(card.year) }), el('strong', { textContent: card.name }));
    cover.onclick = () => selectCard(card, lastVariant.get(card.id));
    const tile = el('div', { className: 'sound-card' }, cover);
    if (card.variants.length > 1) {
      tile.append(el('div', { className: 'toggle-group', role: 'group', 'aria-label': `${card.name} variants`, 'data-variant': 'outline', 'data-size': 'sm' },
        ...card.variants.map(variant => el('button', { type: 'button', className: 'toggle', value: variant.file ?? variant.kind,
          textContent: variant.label, onclick: () => selectCard(card, variant) }))));
    }
    return tile;
  }));
  $('sf2-font').value = DEFAULT_FONT; fontEngines();
  useFont(undefined, soundFonts.find(f => f.id === DEFAULT_FONT).name);
  markEngine(DEFAULT_ENGINE, undefined, soundFontTrimDb(DEFAULT_ENGINE, DEFAULT_FONT));
  showAlbum(album);

  // The visualizer: Bergium's Butterchurn pipeline, on by default, rotating through the presets of
  // demo/bergium-presets.json. It loads once audio runs, since it draws from the synthesizer's AudioContext.
  let visual;
  const chosen = () => $('visualizer').querySelector('[aria-pressed="true"]').value;
  async function showVisual() {
    const kind = chosen();
    $('visual-panel').hidden = kind === 'off';
    if (kind !== 'off' && !visual) {
      const { Visualizer } = await import('./visualizer/visualizer.js');
      // Bergium hears the synthesizer before the volume slider, four times as loud, so quiet listening still moves it.
      const mix = await startOutput(), input = new GainNode(mix.context, { gain: VISUAL_GAIN });
      mix.connect(input);
      // Four CSS pixels per drawn pixel: the picture is pixelated, as on a DOS screen.
      visual ??= new Visualizer($('visual'), mix.context, input, name => { $('visual-name').textContent = name; }, 4);
      visual.onFrame = blocks();
    }
    if (visual && visual.pipeline !== (kind === 'off' ? undefined : kind)) await visual.use(kind);
  }
  /** Copies Bergium's frame into #visual-blocks at the display's resolution without smoothing, so its pixels stay hard
   *  blocks, and marks the copy changed: the CRT shader reads a canvas again only after a change to its subtree. */
  function blocks() {
    const from = $('visual'), to = $('visual-blocks'), paint = to.getContext('2d');
    let tick = 0;
    return () => {
      const width = Math.round(to.clientWidth * Math.min(devicePixelRatio || 1, 2)), height = Math.round(to.clientHeight * Math.min(devicePixelRatio || 1, 2));
      if (!width || !height) return;
      if (to.width !== width || to.height !== height) { to.width = width; to.height = height; }
      paint.imageSmoothingEnabled = false;
      paint.drawImage(from, 0, 0, width, height);
      to.dataset.frame = String(tick ^= 1);
    };
  }
  for (const button of $('visualizer').querySelectorAll('.toggle')) {
    button.onclick = act(async () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      for (const other of $('visualizer').querySelectorAll('.toggle')) other.setAttribute('aria-pressed', String(other === button));
      await showVisual();
      if (current && button.value !== 'off') visual.title($('track-title').textContent);
    });
  }
  $('visual-next').onclick = () => visual?.next();

  // The clock: the position, the end of a track (the next one plays), and the background rain's speed from the analyser.
  setInterval(async () => {
    if (!current || busy) return;
    try {
      const s = await (await transport()).status();
      if (!dragging) setRange($('seek'), s.position);
      $('time').value = clock(s.position);
      if (s.ended && playing && !pending) {
        const { album: release, edition, index } = current;
        if (edition === release.editions.at(-1) && index === edition.tracks.length - 1) setPlaying(false);
        else await step(1).catch(error => { setPlaying(false); message(error.message); });
      }
    } catch (error) { message(error.message); }
  }, 250);
  const rain = $('page-rain'), wave = new Float32Array(2048), bins = new Uint8Array(1024);
  let shown = { level: 0, bass: 0 }, last = 0;
  (function meter(now) {
    requestAnimationFrame(meter);
    const node = analyser();
    if (!node || now - last < 90) return;
    last = now;
    node.getFloatTimeDomainData(wave.subarray(0, node.fftSize));
    node.getByteFrequencyData(bins.subarray(0, node.frequencyBinCount));
    let sum = 0;
    for (let i = 0; i < node.fftSize; i++) sum += wave[i] * wave[i];
    // Bins below about 250 Hz carry the bass line and the kick drum.
    const low = Math.max(1, Math.round(250 / (node.context.sampleRate / node.fftSize)));
    let bass = 0;
    for (let i = 0; i < low; i++) bass += bins[i];
    const level = Math.min(1, Math.sqrt(sum / node.fftSize) * 5), deep = Math.min(1, bass / low / 200);
    if (Math.abs(level - shown.level) > 0.02 || Math.abs(deep - shown.bass) > 0.02) {
      shown = { level, bass: deep };
      // The rain falls at 0.6 times its speed in silence and up to 3 times with loud music and a heavy bass.
      rain.dataset.level = level.toFixed(3);
      rain.dataset.speed = (0.6 + level * 1.6 + deep * 0.8).toFixed(2);
    }
  })(0);

  return {
    start,
    async stop() {
      pending?.abort();
      setPlaying(false);
      await loading;
      if (current?.album.computer) { opl.pause(); opl.seek(0); }
      await shownSynth?.stop();
      setPlaying(false);
    },
    /** Plays a MIDI, RMI or MUS file of the user's. */
    playFile(name, data) {
      const edition = { name, tracks: [{ number: 1, title: name, data }] };
      return play({ local: true, editions: [edition] }, edition, 0);
    },
    started(synth) { showBank(synth); },
    /** The volume slider follows the page's output gain (0 to 1). */
    volumeChanged(value) { volume = value; muted = false; setRange($('volume'), value); $('mute').setAttribute('aria-pressed', 'false'); },
    /** The engine buttons follow the synthesizer, after the user loads a file into it. */
    engineShown(synth) {
      const kind = synth.info.kind;
      if (SF2.has(kind)) {
        // The user's new SoundFont file now plays on kind's engine; an engine holding an earlier file must load it anew.
        for (const [engine, font] of sf2Fonts) if (font === 'custom') sf2Fonts.delete(engine);
        sf2Fonts.set(kind, 'custom'); sf2Kind = kind;
        const custom = $('sf2-font').querySelector('option[value="custom"]');
        custom.hidden = custom.disabled = false; $('sf2-font').value = 'custom'; fontEngines();
        markEngine(kind, undefined, 0); showBank(synth); return;
      }
      const variant = FM.has(kind) ? cards.find(card => card.id === 'sb16').variants.find(v => v.kind === kind) : loaded.get(kind);
      markEngine(kind, variant); showBank(synth);
    },
    /** The profileSources the user loaded, by profile: a WAV download renders with the same ones. */
    get packs() { return packs; },
    get current() { return current; },
    get playing() { return playing; },
  };
}
