import http from 'node:http';
import crypto from 'node:crypto';
import { ipcMain, net, shell } from 'electron';
import { setSecret } from './ai';
import { log } from './registro';

/**
 * "Entrar com a conta" do OpenRouter (OAuth oficial com PKCE): abre o site no navegador, a pessoa entra e
 * autoriza, o site volta para um endereço local temporário (http://localhost:3000/callback) com um código, e o
 * código vira a chave da conta, gravada direto no cofre criptografado. A chave nunca passa pela interface.
 */

const PORTA = 3000;
const VOLTA = `http://localhost:${PORTA}/callback`;
let emAndamento: Promise<{ ok: boolean; erro?: string }> | null = null;

function pagina(res: http.ServerResponse, ok: boolean, texto: string) {
  const cor = ok ? '#1f7a37' : '#c4000f';
  res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><meta charset="utf-8"><title>CellTech Pro</title><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;background:#f5f5f7;color:#1d1d1f"><div style="text-align:center;max-width:420px"><h1 style="color:${cor};font-size:22px">${ok ? 'Conta conectada' : 'Login não concluído'}</h1><p style="font-size:15px">${texto}</p></div></body>`);
}

async function trocarCodigo(code: string, verificador: string): Promise<string> {
  const r = await net.fetch('https://openrouter.ai/api/v1/auth/keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: verificador, code_challenge_method: 'S256' }),
  });
  const j = (await r.json().catch(() => ({}))) as { key?: string; error?: { message?: string } };
  if (!r.ok || !j.key) throw new Error(j.error?.message || `OpenRouter respondeu ${r.status}`);
  return j.key;
}

function loginOpenRouter(): Promise<{ ok: boolean; erro?: string }> {
  const verificador = crypto.randomBytes(32).toString('base64url');
  const desafio = crypto.createHash('sha256').update(verificador).digest('base64url');
  return new Promise((resolve) => {
    let fim = false;
    let usado = false;
    const servidores: http.Server[] = [];
    const terminar = (r: { ok: boolean; erro?: string }) => {
      if (fim) return;
      fim = true;
      clearTimeout(timer);
      for (const s of servidores) s.close();
      (r.ok ? log.info : log.aviso)('ia', r.ok ? 'Conta OpenRouter conectada pelo login' : `Login OpenRouter: ${r.erro}`);
      resolve(r);
    };
    const timer = setTimeout(() => terminar({ ok: false, erro: 'O login não foi concluído em 5 minutos.' }), 5 * 60_000);
    const tratar = async (req: http.IncomingMessage, res: http.ServerResponse) => {
      const u = new URL(req.url || '/', `http://localhost:${PORTA}`);
      if (u.pathname !== '/callback' || usado || fim) {
        res.writeHead(404).end();
        return;
      }
      usado = true;
      const code = u.searchParams.get('code');
      if (!code) {
        pagina(res, false, 'O login foi cancelado. Pode fechar esta aba e tentar de novo no CellTech Pro.');
        return terminar({ ok: false, erro: 'Login cancelado.' });
      }
      try {
        setSecret('ia:openrouter', await trocarCodigo(code, verificador));
        pagina(res, true, 'Pronto! Pode fechar esta aba e voltar ao CellTech Pro.');
        terminar({ ok: true });
      } catch (e) {
        pagina(res, false, 'Não foi possível concluir. Feche esta aba e tente de novo no CellTech Pro.');
        terminar({ ok: false, erro: `Não foi possível concluir o login: ${(e as Error).message}` });
      }
    };
    // "localhost" pode ser IPv4 ou IPv6 conforme o navegador: escuta nos dois, só neste computador
    let prontos = 0;
    let falhas = 0;
    for (const host of ['127.0.0.1', '::1']) {
      const s = http.createServer((req, res) => void tratar(req, res));
      servidores.push(s);
      s.on('error', (e: NodeJS.ErrnoException) => {
        falhas++;
        if (falhas === 2 || (host === '127.0.0.1' && e.code === 'EADDRINUSE'))
          terminar({ ok: false, erro: e.code === 'EADDRINUSE' ? `A porta ${PORTA} deste computador está ocupada por outro programa. Feche-o e tente de novo.` : e.message });
      });
      s.listen(PORTA, host, () => {
        prontos++;
        if (prontos === 1) void shell.openExternal(`https://openrouter.ai/auth?callback_url=${encodeURIComponent(VOLTA)}&code_challenge=${desafio}&code_challenge_method=S256`);
      });
    }
  });
}

export function registrarOAuth() {
  ipcMain.handle('oauth:openrouter', () => (emAndamento ??= loginOpenRouter().finally(() => (emAndamento = null))));
}
