import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { app, net } from 'electron';

/**
 * Biblioteca de firmwares (IPSW) usando a API pública do ipsw.me.
 * Os arquivos ficam em <userData>/firmwares com um .json ao lado contendo os metadados.
 */

const API = 'https://api.ipsw.me/v4';

export interface FirmwareInfo {
  identifier: string;
  version: string;
  buildid: string;
  url: string;
  filesize: number;
  sha1sum?: string;
  signed: boolean;
  releasedate?: string;
}

export interface DownloadProgress {
  key: string;
  identifier: string;
  version: string;
  buildid: string;
  received: number;
  total: number;
  status: 'baixando' | 'verificando' | 'concluido' | 'erro' | 'cancelado';
  erro?: string;
  arquivo?: string;
}

export const firmwareDir = () => {
  const d = path.join(app.getPath('userData'), 'firmwares');
  fs.mkdirSync(d, { recursive: true });
  return d;
};

async function getJSON<T>(url: string): Promise<T> {
  const r = await net.fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status} em ${url}`);
  return (await r.json()) as T;
}

export async function listDevices() {
  const all = await getJSON<{ name: string; identifier: string }[]>(`${API}/devices`);
  return all
    .filter((d) => /^(iPhone|iPad|iPod)/.test(d.identifier))
    .map((d) => ({ identifier: d.identifier, name: d.name }));
}

export async function listFirmwares(identifier: string): Promise<FirmwareInfo[]> {
  const d = await getJSON<{ firmwares: FirmwareInfo[] }>(`${API}/device/${encodeURIComponent(identifier)}?type=ipsw`);
  return (d.firmwares || []).map((f) => ({ ...f, identifier }));
}

export function localFirmwares() {
  const dir = firmwareDir();
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.ipsw'))
    .map((f) => {
      const p = path.join(dir, f);
      let meta: Partial<FirmwareInfo> = {};
      try {
        meta = JSON.parse(fs.readFileSync(p + '.json', 'utf8'));
      } catch {
        const m = f.match(/^(.+?)_(\d+(?:\.\d+)*)_([0-9A-Za-z]+)_Restore\.ipsw$/);
        if (m) meta = { identifier: m[1], version: m[2], buildid: m[3] };
      }
      return { arquivo: p, nome: f, tamanho: fs.statSync(p).size, ...meta };
    });
}

export function removeFirmware(file: string) {
  const dir = firmwareDir();
  const full = path.resolve(dir, file);
  const rel = path.relative(dir, full);
  // só arquivos .ipsw diretamente dentro da biblioteca (bloqueia "..", caminhos absolutos e pastas vizinhas)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || rel.includes(path.sep) || !rel.endsWith('.ipsw')) throw new Error('Arquivo fora da biblioteca de firmwares');
  fs.rmSync(full, { force: true });
  fs.rmSync(full + '.json', { force: true });
}

const active = new Map<string, AbortController>();

export async function download(fw: FirmwareInfo, onProgress: (p: DownloadProgress) => void) {
  const key = `${fw.identifier}_${fw.buildid}`;
  if (active.has(key)) return;
  const fileName = decodeURIComponent(fw.url.split('/').pop() || `${key}_Restore.ipsw`);
  const finalPath = path.join(firmwareDir(), fileName);
  const base: DownloadProgress = {
    key,
    identifier: fw.identifier,
    version: fw.version,
    buildid: fw.buildid,
    received: 0,
    total: fw.filesize,
    status: 'baixando',
  };
  if (fs.existsSync(finalPath)) {
    onProgress({ ...base, received: fw.filesize, status: 'concluido', arquivo: finalPath });
    return;
  }
  const ctrl = new AbortController();
  active.set(key, ctrl);
  const partPath = finalPath + '.part';
  const hash = crypto.createHash('sha1');
  let received = 0;
  let last = 0;
  try {
    const res = await net.fetch(fw.url, { signal: ctrl.signal });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const total = Number(res.headers.get('content-length')) || fw.filesize;
    const out = fs.createWriteStream(partPath);
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
      received += value.length;
      if (!out.write(value)) await new Promise((r) => out.once('drain', r));
      const now = Date.now();
      if (now - last > 400) {
        last = now;
        onProgress({ ...base, received, total });
      }
    }
    await new Promise<void>((r, j) => out.end((e?: Error | null) => (e ? j(e) : r())));
    onProgress({ ...base, received, total, status: 'verificando' });
    const digest = hash.digest('hex');
    if (fw.sha1sum && digest.toLowerCase() !== fw.sha1sum.toLowerCase()) {
      fs.rmSync(partPath, { force: true });
      throw new Error('Checksum SHA1 não confere — arquivo corrompido, baixe novamente.');
    }
    fs.renameSync(partPath, finalPath);
    fs.writeFileSync(finalPath + '.json', JSON.stringify({ ...fw, baixadoEm: new Date().toISOString() }, null, 2));
    onProgress({ ...base, received, total, status: 'concluido', arquivo: finalPath });
  } catch (e) {
    fs.rmSync(partPath, { force: true });
    const canceled = ctrl.signal.aborted;
    onProgress({ ...base, received, status: canceled ? 'cancelado' : 'erro', erro: canceled ? undefined : (e as Error).message });
  } finally {
    active.delete(key);
  }
}

export function cancelDownload(key: string) {
  active.get(key)?.abort();
}
