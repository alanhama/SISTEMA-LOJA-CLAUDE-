import { execFile, spawn, ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { app } from 'electron';

/**
 * Localiza e executa as ferramentas externas usadas para comunicação com aparelhos:
 *  - libimobiledevice (idevice_id, ideviceinfo, idevicediagnostics, idevicecrashreport, ideviceenterrecovery)
 *  - irecovery + idevicerestore (restauração de iPhone/iPad)
 *  - adb / fastboot (Android Platform Tools)
 *
 * Ordem de busca: pasta configurada pelo usuário -> pasta "tools" empacotada com o app -> PATH do sistema.
 */

export const toolPaths = { libimobiledevice: '', adb: '' };

const exe = (name: string) => (process.platform === 'win32' ? `${name}.exe` : name);

function bundledDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'tools')
    : path.join(app.getAppPath(), 'resources', 'tools');
}

export function resolveBin(name: string, kind: 'libimobiledevice' | 'adb' = 'libimobiledevice'): string {
  const custom = toolPaths[kind];
  const candidates = [
    custom && path.join(custom, exe(name)),
    path.join(bundledDir(), exe(name)),
    path.join(bundledDir(), kind, exe(name)),
  ].filter(Boolean) as string[];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return exe(name); // PATH
}

export function run(
  name: string,
  args: string[],
  opts: { kind?: 'libimobiledevice' | 'adb'; timeout?: number } = {},
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      resolveBin(name, opts.kind),
      args,
      { timeout: opts.timeout ?? 15000, maxBuffer: 32 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        const errCode = (err as { code?: number | string } | null)?.code;
        const code = !err ? 0 : errCode === 'ENOENT' ? 127 : typeof errCode === 'number' ? errCode : 1;
        resolve({ code, stdout: String(stdout || ''), stderr: String(stderr || (err ? err.message : '')) });
      },
    );
  });
}

export async function available(name: string, kind: 'libimobiledevice' | 'adb' = 'libimobiledevice') {
  const probeArgs: Record<string, string[]> = {
    adb: ['version'],
    fastboot: ['--version'],
    idevicerestore: ['--help'],
    irecovery: ['--help'],
  };
  const r = await run(name, probeArgs[name] ?? ['--help'], { kind, timeout: 5000 });
  return r.code !== 127;
}

export function spawnTool(name: string, args: string[], kind: 'libimobiledevice' | 'adb' = 'libimobiledevice'): ChildProcess {
  return spawn(resolveBin(name, kind), args, { windowsHide: true });
}

export function tmpDir(prefix: string) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

/** Converte a saída "Chave: Valor" do ideviceinfo/irecovery em objeto. */
export function parseKV(text: string, sep = ':'): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf(sep);
    if (i <= 0) continue;
    const k = line.slice(0, i).trim();
    const v = line.slice(i + 1).trim();
    if (k && !(k in out)) out[k] = v;
  }
  return out;
}

/** Extrai inteiros de um plist XML simples (<key>X</key><integer>N</integer>). */
export function plistInts(xml: string): Record<string, number> {
  const out: Record<string, number> = {};
  const re = /<key>([^<]+)<\/key>\s*<integer>(-?\d+)<\/integer>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) if (!(m[1] in out)) out[m[1]] = Number(m[2]);
  return out;
}
