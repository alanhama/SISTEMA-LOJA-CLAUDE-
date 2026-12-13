import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { limparDadosPessoais } from './relatorios-nucleo';

/**
 * Registro de atividade do app (logs/app-AAAA-MM-DD.log, uma linha JSON por evento, 30 dias).
 * Guarda o que ajuda a descobrir problemas sem depender de alguém relatar: início do app, ambiente,
 * impressões, dispositivos e drivers, IA (tempo/erros, nunca o conteúdo), backups, atualizações,
 * lentidão de tela, avisos e erros. Dados pessoais e chaves são removidos antes de gravar.
 */

export type Nivel = 'info' | 'aviso' | 'erro';

export interface Evento {
  t: string;
  nivel: Nivel;
  cat: string;
  msg: string;
  dados?: Record<string, unknown>;
}

const DIAS_GUARDADOS = 30;
const recentes: Evento[] = [];
const ultimos = new Map<string, { t: number; repetidos: number }>();

export const pastaLogs = () => {
  const d = path.join(app.getPath('userData'), 'logs');
  fs.mkdirSync(d, { recursive: true });
  return d;
};

/** Valores curtos e sem dados pessoais (objetos aninhados viram texto). */
function limparDados(d?: Record<string, unknown>) {
  if (!d) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d).slice(0, 25)) {
    if (/senha|token|chave|key|secret|authorization/i.test(k)) continue;
    if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[k] = v;
    else if (v !== undefined) out[k] = limparDadosPessoais(typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 500);
  }
  return out;
}

export function registrar(nivel: Nivel, cat: string, msg: string, dados?: Record<string, unknown>) {
  const texto = limparDadosPessoais(String(msg)).slice(0, 1000);
  // a mesma mensagem repetida em rajada (ex.: laço) vira um contador
  const chave = `${nivel}|${cat}|${texto}`;
  const agora = Date.now();
  const u = ultimos.get(chave);
  if (u && agora - u.t < 10_000) {
    u.repetidos++;
    return;
  }
  const ev: Evento = { t: new Date().toISOString(), nivel, cat: cat.slice(0, 30), msg: texto, dados: limparDados({ ...dados, ...(u?.repetidos ? { repeticoesAnteriores: u.repetidos } : {}) }) };
  ultimos.set(chave, { t: agora, repetidos: 0 });
  if (ultimos.size > 500) ultimos.clear();
  recentes.push(ev);
  if (recentes.length > 300) recentes.shift();
  try {
    fs.appendFileSync(path.join(pastaLogs(), `app-${ev.t.slice(0, 10)}.log`), JSON.stringify(ev) + '\n');
  } catch {
    /* disco cheio ou sem permissão: segue sem log */
  }
}

export const log = {
  info: (cat: string, msg: string, dados?: Record<string, unknown>) => registrar('info', cat, msg, dados),
  aviso: (cat: string, msg: string, dados?: Record<string, unknown>) => registrar('aviso', cat, msg, dados),
  erro: (cat: string, msg: string, dados?: Record<string, unknown>) => registrar('erro', cat, msg, dados),
};

/** Últimos eventos (para o diagnóstico enviado e para a tela de configurações). */
export const eventosRecentes = () => [...recentes];

/** Apaga logs de atividade com mais de 30 dias. */
export function limparLogsAtividade() {
  try {
    const corte = new Date(Date.now() - DIAS_GUARDADOS * 86_400_000).toISOString().slice(0, 10);
    for (const n of fs.readdirSync(pastaLogs())) {
      const m = /^app-(\d{4}-\d{2}-\d{2})\.log$/.exec(n);
      if (m && m[1] < corte) fs.rmSync(path.join(pastaLogs(), n), { force: true });
    }
  } catch {
    /* ignora */
  }
}
