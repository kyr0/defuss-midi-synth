/* SPDX-License-Identifier: GPL-3.0-or-later
 * Single-instance reactor; each WASM instance has its own state.
 * SF2 adapter for defuss-midi-synth's planar synth_* ABI.
 */
#include <fluidsynth.h>
#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

#define EXPORT __attribute__((used, visibility("default")))
#define MAX_SF (256u * 1024u * 1024u)
#define MAX_PRESETS 65536u
#define SYSEX_MAX 65536u
#define BLOCK 128u
/* FluidSynth's sample cache keys by filename and sample offsets. During an
 * atomic replacement the old and new fonts coexist, even when equally sized. */
static const char *const font_names[] = {"font-0.sf2", "font-1.sf2"};

typedef struct { const unsigned char *data; size_t length, position; } Reader;
typedef struct { uint32_t bank, program; char name[21]; } Preset;
typedef struct {
    fluid_settings_t *settings;
    fluid_synth_t *synth;
    unsigned char *data;
    size_t size;
    int id, slot;
    unsigned int phase;
    Preset *presets;
    uint32_t count;
} State;
static State active;
static const State *loading;
static float output[BLOCK * 2];
static unsigned char sysex_data[SYSEX_MAX];

/* A load is synchronous, with no overlapping loads within the reactor.
 * Retain the font bytes until destruction; dynamic sample loading is disabled. */
static void *memory_open(const char *name) {
    if (!loading || !name || strcmp(name, font_names[loading->slot])) return NULL;
    Reader *r = malloc(sizeof *r);
    if (r) *r = (Reader){loading->data, loading->size, 0};
    return r;
}
static int memory_read(void *dst, fluid_long_long_t count, void *handle) {
    Reader *r = handle;
    if (!r || count < 0 || (uint64_t)count > r->length - r->position) return FLUID_FAILED;
    if (count) memcpy(dst, r->data + r->position, (size_t)count);
    r->position += (size_t)count;
    return FLUID_OK;
}
static int memory_seek(void *handle, fluid_long_long_t offset, int origin) {
    Reader *r = handle;
    if (!r) return FLUID_FAILED;
    fluid_long_long_t base;
    switch (origin) {
        case SEEK_SET: base = 0; break;
        case SEEK_CUR: base = (fluid_long_long_t)r->position; break;
        case SEEK_END: base = (fluid_long_long_t)r->length; break;
        default: return FLUID_FAILED;
    }
    if (offset < -base || offset > (fluid_long_long_t)r->length - base) return FLUID_FAILED;
    r->position = (size_t)(base + offset);
    return FLUID_OK;
}
static fluid_long_long_t memory_tell(void *handle) {
    Reader *r = handle;
    return r ? (fluid_long_long_t)r->position : FLUID_FAILED;
}
static int memory_close(void *handle) { free(handle); return FLUID_OK; }
/* Called by the pinned loader when installing its SF2 callbacks. */
void defuss_sfloader_callbacks(fluid_sfloader_t *loader) {
    fluid_sfloader_set_callbacks(loader, memory_open, memory_read, memory_seek, memory_tell, memory_close);
}
static void destroy(State *s) {
    if (s->synth) delete_fluid_synth(s->synth);
    if (s->settings) delete_fluid_settings(s->settings);
    free(s->data); free(s->presets); memset(s, 0, sizeof *s);
}
/* Internal to the pinned static library. These preserve programs and controllers on panic. */
int fluid_synth_reset_reverb(fluid_synth_t *);
int fluid_synth_reset_chorus(fluid_synth_t *);
static void discard_buffer(State *s) {
    unsigned int block = (unsigned int)fluid_synth_get_internal_bufsize(s->synth);
    if (s->phase) {
        unsigned int n = block - s->phase;
        fluid_synth_write_float(s->synth, n, output, 0, 1, output + n, 0, 1);
        s->phase = 0;
    }
}
EXPORT void synth_silence(void) {
    if (!active.synth) return;
    discard_buffer(&active);
    fluid_synth_all_sounds_off(active.synth, -1);
    fluid_synth_reset_reverb(active.synth);
    fluid_synth_reset_chorus(active.synth);
}
static void reset(State *s) {
    discard_buffer(s);
    fluid_synth_system_reset(s->synth);
    for (int c = 0; c < 16; ++c) {
        fluid_synth_all_sounds_off(s->synth, c);
        fluid_synth_cc(s->synth, c, 7, 100);
        /* FluidSynth's system_reset selects the default preset for each channel. */
    }
}
static int list_presets(State *s) {
    fluid_sfont_t *sf = fluid_synth_get_sfont_by_id(s->synth, s->id);
    if (!sf) return 0;
    fluid_sfont_iteration_start(sf);
    uint32_t capacity = 0;
    fluid_preset_t *p;
    while ((p = fluid_sfont_iteration_next(sf)) != NULL) {
        if (s->count == MAX_PRESETS) return 0;
        if (s->count == capacity) {
            uint32_t next = capacity ? capacity * 2 : 128;
            Preset *v = realloc(s->presets, next * sizeof *v);
            if (!v) return 0;
            s->presets = v; capacity = next;
        }
        Preset *entry = &s->presets[s->count++];
        entry->bank = (uint32_t)fluid_preset_get_banknum(p);
        entry->program = (uint32_t)fluid_preset_get_num(p);
        const char *name = fluid_preset_get_name(p);
        snprintf(entry->name, sizeof entry->name, "%.20s", name ? name : "");
    }
    return s->count > 0;
}
EXPORT void *synth_buffer(uint32_t bytes) { return bytes && bytes <= MAX_SF ? malloc(bytes) : NULL; }
EXPORT uint32_t synth_load(void *data, uint32_t bytes, uint32_t rate, float gain_db, uint32_t voices) {
    State next = {0};
    next.data = data; next.size = bytes;
    /* The caller transfers ownership even on failure. RIFF sfbk is required;
     * the WASM baseline disables compressed sample decoding. */
    if (!data || bytes < 12 || bytes > MAX_SF || memcmp(data, "RIFF", 4) ||
        memcmp((const unsigned char *)data + 8, "sfbk", 4) || rate < 8000 || rate > 96000 ||
        voices < 1 || voices > 4096 || !isfinite(gain_db) || gain_db < -120 || gain_db > 20) goto fail;
    next.settings = new_fluid_settings();
    if (!next.settings) goto fail;
    if (fluid_settings_setnum(next.settings, "synth.sample-rate", rate) != FLUID_OK ||
        fluid_settings_setnum(next.settings, "synth.gain", pow(10.0, gain_db / 20.0)) != FLUID_OK ||
        fluid_settings_setint(next.settings, "synth.polyphony", voices) != FLUID_OK ||
        fluid_settings_setint(next.settings, "synth.midi-channels", 16) != FLUID_OK ||
        fluid_settings_setint(next.settings, "synth.device-id", 127) != FLUID_OK ||
        fluid_settings_setint(next.settings, "synth.cpu-cores", 1) != FLUID_OK ||
        fluid_settings_setint(next.settings, "synth.dynamic-sample-loading", 0) != FLUID_OK ||
        fluid_settings_setint(next.settings, "synth.threadsafe-api", 0) != FLUID_OK ||
        fluid_settings_setint(next.settings, "synth.reverb.active", 1) != FLUID_OK ||
        fluid_settings_setint(next.settings, "synth.chorus.active", 1) != FLUID_OK) goto fail;
    next.synth = new_fluid_synth(next.settings);
    if (!next.synth) goto fail;
    next.slot = 1 - active.slot;
    loading = &next;
    next.id = fluid_synth_sfload(next.synth, font_names[next.slot], 1);
    loading = NULL;
    if (next.id == FLUID_FAILED || !list_presets(&next)) goto fail;
    reset(&next);
    destroy(&active); active = next;
    return 1;
fail:
    loading = NULL; destroy(&next); return 0;
}
EXPORT void synth_close(void) { destroy(&active); memset(output, 0, sizeof output); }
EXPORT uint32_t synth_block_size(void) { return active.synth ? (uint32_t)fluid_synth_get_internal_bufsize(active.synth) : 0; }
EXPORT void synth_message(uint32_t status, uint32_t d1, uint32_t d2) {
    fluid_synth_t *s = active.synth;
    if (!s) return;
    if (status == 0xff) { reset(&active); return; }
    if (status < 0x80 || status >= 0xf0 || d1 > 127 || d2 > 127) return;
    int c = status & 15;
    switch (status & 0xf0) {
        case 0x80: fluid_synth_noteoff(s, c, d1); break;
        case 0x90: if (d2) fluid_synth_noteon(s, c, d1, d2); else fluid_synth_noteoff(s, c, d1); break;
        case 0xa0: fluid_synth_key_pressure(s, c, d1, d2); break;
        case 0xb0: fluid_synth_cc(s, c, d1, d2); break;
        case 0xc0: fluid_synth_program_change(s, c, d1); break;
        case 0xd0: fluid_synth_channel_pressure(s, c, d1); break;
        case 0xe0: fluid_synth_pitch_bend(s, c, d1 | (d2 << 7)); break;
    }
}
EXPORT uint32_t synth_set_preset(uint32_t c, uint32_t b, uint32_t p) {
    if (!active.synth || c >= 16 || b > 16383 || p > 127) return 0;
    return fluid_synth_program_select(active.synth, c, active.id, b, p) == FLUID_OK;
}
EXPORT void *synth_sysex_buffer(void) { return sysex_data; }
EXPORT uint32_t synth_sysex(uint32_t n) {
    if (!active.synth || n < 2 || n > SYSEX_MAX || sysex_data[0] != 0xf0 || sysex_data[n-1] != 0xf7) return 0;
    for (uint32_t i=1; i+1<n; ++i) if (sysex_data[i] >= 128) return 0;
    if (n == 2) return 1; /* empty, unsupported but well-formed */
    int handled = 0;
    if (fluid_synth_sysex(active.synth, (const char *)sysex_data + 1, n - 2, NULL, NULL, &handled, 0) != FLUID_OK) return 0;
    /* Valid but unsupported messages are ignored, as in the other engines. */
    return 1;
}
EXPORT float *synth_render(uint32_t frames) {
    if (frames > BLOCK) frames = BLOCK;
    if (frames && (!active.synth || fluid_synth_write_float(active.synth, frames, output, 0, 1, output + frames, 0, 1) != FLUID_OK))
        memset(output, 0, sizeof output);
    if (active.synth) active.phase = (active.phase + frames) % (unsigned int)fluid_synth_get_internal_bufsize(active.synth);
    return output;
}
EXPORT uint32_t synth_voices(void) { return active.synth ? (uint32_t)fluid_synth_get_active_voice_count(active.synth) : 0; }
EXPORT uint32_t synth_preset_count(void) { return active.count; }
EXPORT uint32_t synth_preset_bank(uint32_t i) { return i < active.count ? active.presets[i].bank : 0; }
EXPORT uint32_t synth_preset_program(uint32_t i) { return i < active.count ? active.presets[i].program : 0; }
EXPORT const char *synth_preset_name(uint32_t i) { return i < active.count ? active.presets[i].name : NULL; }
