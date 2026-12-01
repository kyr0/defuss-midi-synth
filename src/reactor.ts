/** Emscripten standalone reactors may import a small WASI libc surface. Never expose host files or environment. */
export function instantiateReactor(module: WebAssembly.Module, label = 'profile'): WebAssembly.Instance {
  let memory: WebAssembly.Memory | undefined;
  const data = (): DataView => {
    if (!memory) throw new Error(`Native ${label} must be a reactor without a start function`);
    return new DataView(memory.buffer);
  };
  const wasi = {
    proc_exit: (code: number): never => { throw new Error(`Native ${label} exited (${code})`); },
    environ_sizes_get: (count: number, size: number): number => { const d = data(); d.setUint32(count, 0, true); d.setUint32(size, 0, true); return 0; },
    environ_get: (): number => 0,
    fd_close: (): number => 8, // EBADF: no host file descriptors
    fd_seek: (): number => 70, // ESPIPE
    fd_write: (fd: number, iovs: number, count: number, written: number): number => {
      if (fd !== 1 && fd !== 2) return 8;
      const d = data(); let total = 0;
      if (count < 0 || count > 4096 || iovs < 0 || iovs + 8 * count > d.byteLength || written < 0 || written + 4 > d.byteLength) return 21;
      for (let i = 0; i < count; i++) {
        const p = d.getUint32(iovs + 8 * i, true), n = d.getUint32(iovs + 8 * i + 4, true);
        if (p + n > d.byteLength || total + n > 0xffffffff) return 21;
        total += n;
      }
      d.setUint32(written, total, true); return 0; // sink diagnostic output only
    },
  };
  const imports = { env: { emscripten_notify_memory_growth: () => undefined }, wasi_snapshot_preview1: wasi };
  for (const entry of WebAssembly.Module.imports(module)) {
    const ns = (imports as unknown as Record<string, Record<string, unknown>>)[entry.module];
    if (entry.kind !== 'function' || !ns || !Object.hasOwn(ns, entry.name)) throw new Error(`Unsupported ${label} import ${entry.module}.${entry.name}`);
  }
  const instance = new WebAssembly.Instance(module, imports);
  if (!(instance.exports.memory instanceof WebAssembly.Memory)) throw new Error(`Native ${label} exports no memory`);
  memory = instance.exports.memory;
  return instance;
}
