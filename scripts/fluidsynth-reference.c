/* Reference render from the same SF2, bridge and patched FluidSynth as WASM.
 * stdout is interleaved stereo float32 on a little-endian build host. */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
void *synth_buffer(uint32_t);
uint32_t synth_load(void *, uint32_t, uint32_t, float, uint32_t);
uint32_t synth_block_size(void);
void synth_message(uint32_t, uint32_t, uint32_t);
float *synth_render(uint32_t);
void synth_close(void);

int main(int argc, char **argv) {
    if (argc != 2) return 1;
    FILE *f = fopen(argv[1], "rb");
    if (!f || fseek(f, 0, SEEK_END)) return 1;
    long size = ftell(f);
    if (size <= 0 || size > 256L * 1024 * 1024 || fseek(f, 0, SEEK_SET)) return 1;
    void *font = synth_buffer((uint32_t)size);
    if (!font || fread(font, 1, (size_t)size, f) != (size_t)size) return 1;
    fclose(f);
    if (!synth_load(font, (uint32_t)size, 48000, -14, 256) || synth_block_size() != 64) return 1;
    for (int i = 0; i < 512; i++) {
        if (i == 0) synth_message(0x90, 60, 100);
        if (i == 19) synth_message(0xe0, 0, 80);
        if (i == 51) synth_message(0x99, 38, 90);
        if (i == 129) synth_message(0x80, 60, 0);
        const int n = (i % 3 == 0) ? 61 : 128;
        const float *pcm = synth_render(n);
        float stereo[256];
        for (int j = 0; j < n; j++) { stereo[2*j] = pcm[j]; stereo[2*j+1] = pcm[n+j]; }
        if (fwrite(stereo, sizeof(float), 2*n, stdout) != (size_t)(2*n)) return 1;
    }
    synth_close();
    return ferror(stdout) ? 1 : 0;
}
