import { desktop } from '../lib/bridge';
import { uid } from '../lib/format';
import { registrarCabecalhos } from './limites';

/**
 * fetch usado pelos clientes de IA. No aplicativo desktop, a requisição é feita pelo
 * processo principal (Electron), com streaming de volta para a interface — isso evita
 * bloqueios de CORS em qualquer provedor (inclusive servidores locais como Ollama).
 * No navegador, usa o fetch nativo.
 */
export const aiFetch: typeof fetch = async (input, init) => {
  const d = desktop();
  const body = init?.body;
  // áudio (transcrição) vai como bytes; no desktop atravessa o processo principal em base64
  const binario = body instanceof Uint8Array ? body : null;
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!d || (body !== undefined && body !== null && typeof body !== 'string' && !binario)) {
    const r = await fetch(input, init);
    registrarCabecalhos(url, r.headers); // limite de uso da conta (vem nos cabeçalhos)
    return r;
  }
  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
  const id = uid();
  const enc = new TextEncoder();
  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  let finished = false;
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      ctrl = c;
    },
    cancel() {
      d.ai.abort(id);
    },
  });
  const off = d.ai.onData((m) => {
    if (m.id !== id || finished) return;
    if (m.chunk) ctrl.enqueue(enc.encode(m.chunk));
    if (m.done) {
      finished = true;
      ctrl.close();
      off();
    } else if (m.error) {
      finished = true;
      ctrl.error(new TypeError(m.error));
      off();
    }
  });
  const signal = init?.signal;
  if (signal) {
    if (signal.aborted) {
      off();
      throw new DOMException('Requisição cancelada', 'AbortError');
    }
    signal.addEventListener('abort', () => d.ai.abort(id), { once: true });
  }
  const head = await d.ai.fetch({ id, url, method: init?.method || 'GET', headers, ...(binario ? { bodyBase64: emBase64(binario) } : { body: body as string | undefined }) });
  if (head.error) {
    off();
    if (signal?.aborted) throw new DOMException('Requisição cancelada', 'AbortError');
    throw new TypeError(head.error);
  }
  const status = head.status || 0;
  registrarCabecalhos(url, head.headers);
  return new Response([101, 204, 205, 304].includes(status) ? null : stream, { status, statusText: head.statusText, headers: head.headers });
};

function emBase64(b: Uint8Array) {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

/* ---------------------------- Cofre de chaves de API ---------------------------- */

const LS = (k: string) => `ct-secret-${k}`;

export async function lerChave(provedorId: string): Promise<string> {
  const d = desktop();
  if (d) return d.secrets.get(`ia:${provedorId}`);
  try {
    return localStorage.getItem(LS(`ia:${provedorId}`)) || '';
  } catch {
    return '';
  }
}

export async function salvarChave(provedorId: string, chave: string) {
  const d = desktop();
  if (d) return d.secrets.set(`ia:${provedorId}`, chave.trim());
  try {
    if (chave) localStorage.setItem(LS(`ia:${provedorId}`), chave.trim());
    else localStorage.removeItem(LS(`ia:${provedorId}`));
  } catch {
    /* ignora */
  }
  return true;
}

export async function chaveCriptografada() {
  const d = desktop();
  return d ? d.secrets.encrypted() : false;
}
