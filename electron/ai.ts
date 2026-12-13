import fs from 'node:fs';
import path from 'node:path';
import { app, ipcMain, net, safeStorage, WebContents } from 'electron';
import { log } from './registro';

/**
 * Backend da inteligência artificial:
 *  1. Proxy HTTP com streaming: as chamadas aos provedores (Anthropic, OpenAI, Ollama...)
 *     saem do processo principal, sem restrições de CORS e respeitando o proxy do sistema.
 *  2. Cofre de chaves: as chaves de API ficam criptografadas com o chaveiro do sistema
 *     operacional (safeStorage) em um arquivo separado — nunca entram no backup.
 */

interface ProxyReq {
  id: string;
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  /** corpo binário (áudio para transcrição) */
  bodyBase64?: string;
}

const ativos = new Map<string, AbortController>();

const segredosFile = () => {
  const d = path.join(app.getPath('userData'), 'dados');
  fs.mkdirSync(d, { recursive: true });
  return path.join(d, 'segredos.json');
};

function lerSegredos(): Record<string, { enc: boolean; v: string }> {
  try {
    return JSON.parse(fs.readFileSync(segredosFile(), 'utf8'));
  } catch {
    return {};
  }
}

export function getSecret(key: string): string {
  const item = lerSegredos()[key];
  if (!item) return '';
  try {
    return item.enc ? safeStorage.decryptString(Buffer.from(item.v, 'base64')) : Buffer.from(item.v, 'base64').toString('utf8');
  } catch {
    return '';
  }
}

export function setSecret(key: string, value: string) {
  const all = lerSegredos();
  if (!value) delete all[key];
  else {
    const enc = safeStorage.isEncryptionAvailable();
    all[key] = { enc, v: enc ? safeStorage.encryptString(value).toString('base64') : Buffer.from(value, 'utf8').toString('base64') };
  }
  const f = segredosFile();
  fs.writeFileSync(f + '.tmp', JSON.stringify(all), { mode: 0o600 });
  fs.renameSync(f + '.tmp', f);
  return true;
}

function send(wc: WebContents, msg: { id: string; chunk?: string; done?: boolean; error?: string }) {
  if (!wc.isDestroyed()) wc.send('ai:data', msg);
}

export function registrarIA() {
  ipcMain.handle('secret:get', (_e, key: string) => getSecret(String(key)));
  ipcMain.handle('secret:set', (_e, key: string, value: string) => setSecret(String(key), String(value || '')));
  ipcMain.handle('secret:encrypted', () => safeStorage.isEncryptionAvailable());

  ipcMain.handle('ai:abort', (_e, id: string) => {
    ativos.get(id)?.abort();
    ativos.delete(id);
    return true;
  });

  ipcMain.handle('ai:fetch', async (e, req: ProxyReq) => {
    let url: URL;
    try {
      url = new URL(req.url);
    } catch {
      return { error: 'URL inválida' };
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return { error: 'Protocolo não permitido' };
    const ctrl = new AbortController();
    ativos.set(req.id, ctrl);
    let res: Response;
    const t0 = Date.now();
    try {
      res = await net.fetch(url.href, { method: req.method || 'GET', headers: req.headers, body: req.bodyBase64 ? Buffer.from(req.bodyBase64, 'base64') : req.body, signal: ctrl.signal });
    } catch (err) {
      ativos.delete(req.id);
      if (!ctrl.signal.aborted) log.aviso('ia', `Falha de conexão com o provedor: ${(err as Error).message}`, { host: url.host });
      return { error: ctrl.signal.aborted ? 'cancelado' : `Falha de conexão: ${(err as Error).message}` };
    }
    // só metadados (nunca o conteúdo da conversa): servidor, status e tempo até a resposta começar
    (res.ok ? log.info : log.aviso)('ia', res.ok ? 'Resposta do provedor' : `Provedor respondeu ${res.status}`, { host: url.host, caminho: url.pathname, status: res.status, msAteResposta: Date.now() - t0 });
    // corpo transmitido em pedaços para o renderer (SSE/streaming)
    (async () => {
      const dec = new TextDecoder();
      try {
        const reader = res.body?.getReader();
        if (reader)
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = dec.decode(value, { stream: true });
            if (chunk) send(e.sender, { id: req.id, chunk });
          }
        const rest = dec.decode();
        if (rest) send(e.sender, { id: req.id, chunk: rest });
        send(e.sender, { id: req.id, done: true });
      } catch (err) {
        send(e.sender, { id: req.id, error: ctrl.signal.aborted ? 'cancelado' : (err as Error).message });
      } finally {
        ativos.delete(req.id);
      }
    })();
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => (headers[k] = v));
    return { status: res.status, statusText: res.statusText, headers };
  });
}
