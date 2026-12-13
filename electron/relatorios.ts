import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { app, ipcMain, net, shell } from 'electron';
import {
  Ambiente, Ocorrencia, comentarioRepeticao, corpoIssue, desofuscar, ignorarErro, impressaoDigital, limparDadosPessoais, MARCA_TITULO, tituloIssue,
} from './relatorios-nucleo';
import { log, pastaLogs } from './registro';

/** Repositório privado que recebe erros, relatos e diagnósticos (nunca o repositório do código). */
export const REPO_DIAGNOSTICOS = 'alanhama/celltech-pro-diagnosticos';

/**
 * Relatórios de erro enviados ao desenvolvedor.
 *  - Toda falha do programa (tela ou processo principal) e todo problema relatado pelo usuário ou
 *    pelo assistente vai para um log local (logs/erros-AAAA-MM.log) e para uma fila.
 *  - Se o instalador foi gerado com um token do GitHub (resources/relatorios/relatorios.json), a fila
 *    é enviada como issues no repositório do projeto: erros iguais de qualquer computador caem na mesma
 *    issue (impressão digital no título) e repetições viram comentários, no máximo 1 por dia por instalação.
 *  - Dados pessoais e chaves são removidos antes de gravar e de enviar.
 *
 * Testes: CELLTECH_RELATORIOS_TOKEN, CELLTECH_RELATORIOS_REPO e CELLTECH_RELATORIOS_API substituem o arquivo.
 */

export interface ConfigEnvio {
  repo: string;
  token: string;
  api: string;
}

interface Grupo {
  fp: string;
  ocorrencia: Ocorrencia;
  vezes: number;
  /** ocorrências ainda não avisadas no GitHub */
  novas: number;
  primeira: string;
  ultima: string;
  issue?: number;
  enviadoEm?: string;
}

interface Fila {
  ativo: boolean;
  grupos: Grupo[];
  dia: string;
  operacoesHoje: number;
  ultimoEnvio?: string;
  ultimaFalha?: string;
}

const LIMITE_GRUPOS = 100;
const LIMITE_OPERACOES_DIA = 25;
const UM_DIA = 24 * 60 * 60 * 1000;

const pastaDados = () => {
  const d = path.join(app.getPath('userData'), 'dados');
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const arquivoFila = () => path.join(pastaDados(), 'relatorios-fila.json');

export function configEnvio(): ConfigEnvio | null {
  const api = (process.env.CELLTECH_RELATORIOS_API || 'https://api.github.com').replace(/\/+$/, '');
  if (process.env.CELLTECH_RELATORIOS_TOKEN)
    return { token: process.env.CELLTECH_RELATORIOS_TOKEN, repo: process.env.CELLTECH_RELATORIOS_REPO || REPO_DIAGNOSTICOS, api };
  const arq = app.isPackaged ? path.join(process.resourcesPath, 'relatorios', 'relatorios.json') : path.join(app.getAppPath(), 'resources', 'relatorios', 'relatorios.json');
  try {
    const j = JSON.parse(fs.readFileSync(arq, 'utf8')) as { repo?: string; t?: string };
    if (j.repo && j.t) return { repo: j.repo, token: desofuscar(j.t), api };
  } catch {
    /* instalador gerado sem envio automático: os relatórios ficam só no computador */
  }
  return null;
}

export function idInstalacao() {
  const f = path.join(pastaDados(), 'instalacao.json');
  try {
    return (JSON.parse(fs.readFileSync(f, 'utf8')) as { id: string }).id;
  } catch {
    const id = crypto.randomUUID();
    fs.writeFileSync(f, JSON.stringify({ id, criadoEm: new Date().toISOString() }));
    return id;
  }
}

export const nomeSistema = () => `${process.platform === 'win32' ? 'Windows' : process.platform === 'darwin' ? 'macOS' : 'Linux'} ${os.release()} ${process.arch}`;

/** Pasta desta instalação no repositório de diagnósticos (logs, ambiente, travamentos). */
export const pastaRemota = () => `instalacoes/${idInstalacao().slice(0, 8)}`;

const ambiente = (): Ambiente => {
  const cfg = configEnvio();
  return {
    versao: app.getVersion(),
    sistema: nomeSistema(),
    electron: process.versions.electron,
    instalacao: idInstalacao(),
    linkLogs: cfg ? `https://github.com/${cfg.repo}/tree/main/${pastaRemota()}` : undefined,
  };
};

/** Envio automático ligado (Configurações › Relatórios de erro). */
export const envioAtivo = () => lerFila().ativo;

/* ---------------------------------- Fila ---------------------------------- */

let fila: Fila | null = null;
let gravarTimer: NodeJS.Timeout | null = null;

function lerFila(): Fila {
  if (fila) return fila;
  try {
    fila = { ativo: true, grupos: [], dia: '', operacoesHoje: 0, ...JSON.parse(fs.readFileSync(arquivoFila(), 'utf8')) };
  } catch {
    fila = { ativo: true, grupos: [], dia: '', operacoesHoje: 0 };
  }
  return fila!;
}

function gravarFila(agora = false) {
  const escrever = () => {
    gravarTimer = null;
    if (!fila) return;
    const f = arquivoFila();
    fs.writeFileSync(f + '.tmp', JSON.stringify(fila));
    fs.renameSync(f + '.tmp', f);
  };
  if (agora) {
    if (gravarTimer) clearTimeout(gravarTimer);
    return escrever();
  }
  if (!gravarTimer) gravarTimer = setTimeout(escrever, 1500);
}

function escreverLog(o: Ocorrencia, fp: string) {
  const mes = o.data.slice(0, 7);
  try {
    fs.appendFileSync(path.join(pastaLogs(), `erros-${mes}.log`), JSON.stringify({ fp: MARCA_TITULO(fp), ...o }) + '\n');
  } catch {
    /* sem log local não impede o resto */
  }
}

/** Remove logs com mais de 6 meses. */
function limparLogsAntigos() {
  try {
    const limite = new Date();
    limite.setMonth(limite.getMonth() - 6);
    const corte = limite.toISOString().slice(0, 7);
    for (const n of fs.readdirSync(pastaLogs())) {
      const m = /^erros-(\d{4}-\d{2})\.log$/.exec(n);
      if (m && m[1] < corte) fs.rmSync(path.join(pastaLogs(), n), { force: true });
    }
  } catch {
    /* ignora */
  }
}

const corta = (s: unknown, n: number) => (typeof s === 'string' ? s.slice(0, n) : undefined);

/** Normaliza o que veio da tela (ou do próprio processo principal) e remove dados pessoais. */
function sanear(o: Partial<Ocorrencia>): Ocorrencia | null {
  const tipo = o.tipo === 'relato' ? 'relato' : 'erro';
  const mensagem = limparDadosPessoais(corta(o.mensagem, 2000) || corta(o.titulo, 300) || '');
  if (!mensagem) return null;
  if (tipo === 'erro' && ignorarErro(mensagem)) return null;
  const origem = o.origem && ['interface', 'principal', 'usuario', 'assistente'].includes(o.origem) ? o.origem : 'interface';
  return {
    tipo,
    origem,
    mensagem,
    pilha: o.pilha ? limparDadosPessoais(corta(o.pilha, 8000)) : undefined,
    tela: o.tela ? limparDadosPessoais(corta(o.tela, 200)) : undefined,
    trilha: Array.isArray(o.trilha) ? o.trilha.slice(-20).map((t) => limparDadosPessoais(String(t).slice(0, 200))) : undefined,
    titulo: o.titulo ? limparDadosPessoais(corta(o.titulo, 200)) : undefined,
    descricao: o.descricao ? limparDadosPessoais(corta(o.descricao, 4000)) : undefined,
    passos: o.passos ? limparDadosPessoais(corta(o.passos, 2000)) : undefined,
    gravidade: o.gravidade && ['baixa', 'media', 'alta'].includes(o.gravidade) ? o.gravidade : undefined,
    data: new Date().toISOString(),
  };
}

export function registrarOcorrencia(entrada: Partial<Ocorrencia>) {
  const o = sanear(entrada);
  if (!o) return null;
  const fp = impressaoDigital(o);
  log[o.tipo === 'relato' ? 'aviso' : 'erro'](o.tipo === 'relato' ? 'relato' : 'falha', `${MARCA_TITULO(fp)} ${o.titulo || o.mensagem.split('\n')[0]}`, { origem: o.origem, tela: o.tela });
  const f = lerFila();
  const g = f.grupos.find((x) => x.fp === fp);
  if (g) {
    g.vezes++;
    g.novas++;
    g.ultima = o.data;
    g.ocorrencia = { ...g.ocorrencia, tela: o.tela, trilha: o.trilha, data: o.data };
    // a mesma falha repetida em sequência (ex.: em um laço) não enche o log
    if (g.vezes <= 20 || g.vezes % 50 === 0) escreverLog(o, fp);
  } else {
    f.grupos.push({ fp, ocorrencia: o, vezes: 1, novas: 1, primeira: o.data, ultima: o.data });
    escreverLog(o, fp);
    if (f.grupos.length > LIMITE_GRUPOS) {
      // descarta primeiro os mais antigos já avisados
      f.grupos.sort((a, b) => Number(!!a.novas) - Number(!!b.novas) || a.ultima.localeCompare(b.ultima));
      f.grupos.splice(0, f.grupos.length - LIMITE_GRUPOS);
    }
  }
  gravarFila();
  if (o.tipo === 'relato') void enviar().catch(() => undefined); // relato é enviado na hora
  return MARCA_TITULO(fp);
}

/* ---------------------------------- Envio ---------------------------------- */

export class ErroEnvio extends Error {
  constructor(message: string, public status = 0) {
    super(message);
  }
}

export async function github<T = unknown>(cfg: ConfigEnvio, metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await net.fetch(cfg.api + caminho, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'CellTech-Pro-Relatorios',
        ...(corpo ? { 'Content-Type': 'application/json' } : {}),
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
  } catch (e) {
    throw new ErroEnvio(`Sem conexão com o GitHub: ${(e as Error).message}`);
  }
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    throw new ErroEnvio(`GitHub respondeu ${r.status}: ${txt.slice(0, 160)}`, r.status);
  }
  return (r.status === 204 ? undefined : await r.json()) as T;
}

let enviando: Promise<{ ok: boolean; enviados: number; erro?: string }> | null = null;

/** Envia ao GitHub o que está na fila (respeitando os limites diários). */
export function enviar() {
  enviando ??= (async () => {
    const f = lerFila();
    const cfg = configEnvio();
    if (!cfg) return { ok: false, enviados: 0, erro: 'Envio automático não configurado neste instalador.' };
    if (!f.ativo) return { ok: false, enviados: 0, erro: 'Envio automático desligado nas configurações.' };
    const hoje = new Date().toISOString().slice(0, 10);
    if (f.dia !== hoje) {
      f.dia = hoje;
      f.operacoesHoje = 0;
    }
    const amb = ambiente();
    const repo = encodeURIComponent(cfg.repo.split('/')[0]) + '/' + encodeURIComponent(cfg.repo.split('/')[1] || '');
    let enviados = 0;
    const pendentes = f.grupos.filter((g) => g.novas > 0).sort((a, b) => (a.ocorrencia.tipo === 'relato' ? -1 : 0) - (b.ocorrencia.tipo === 'relato' ? -1 : 0) || a.primeira.localeCompare(b.primeira));
    try {
      for (const g of pendentes) {
        if (f.operacoesHoje >= LIMITE_OPERACOES_DIA) break;
        // repetição já avisada há menos de um dia: espera acumular
        if (g.issue && g.enviadoEm && Date.now() - Date.parse(g.enviadoEm) < UM_DIA) continue;
        let numero = g.issue;
        let fechada = false;
        if (!numero) {
          const q = encodeURIComponent(`repo:${cfg.repo} is:issue in:title "${MARCA_TITULO(g.fp)}"`);
          const busca = await github<{ items: { number: number; state: string }[] }>(cfg, 'GET', `/search/issues?q=${q}&per_page=5`);
          const achada = busca.items.find((i) => i.state === 'open') || busca.items[0];
          if (achada) {
            numero = achada.number;
            fechada = achada.state !== 'open';
          }
        } else {
          const atual = await github<{ state: string }>(cfg, 'GET', `/repos/${repo}/issues/${numero}`);
          fechada = atual.state !== 'open';
        }
        if (!numero) {
          const criada = await github<{ number: number }>(cfg, 'POST', `/repos/${repo}/issues`, {
            title: tituloIssue(g.ocorrencia, g.fp),
            body: corpoIssue({ ...g.ocorrencia, data: g.primeira }, g.fp, amb) + (g.vezes > 1 ? `\n\nOcorrências nesta instalação até o envio: **${g.vezes}**.` : ''),
            labels: [g.ocorrencia.tipo === 'relato' ? 'relato' : 'erro-automatico'],
          });
          g.issue = criada.number;
        } else {
          if (fechada) await github(cfg, 'PATCH', `/repos/${repo}/issues/${numero}`, { state: 'open' });
          await github(cfg, 'POST', `/repos/${repo}/issues/${numero}/comments`, { body: comentarioRepeticao(g.ocorrencia, amb, g.novas, fechada) });
          g.issue = numero;
        }
        f.operacoesHoje++;
        g.novas = 0;
        g.enviadoEm = new Date().toISOString();
        enviados++;
        gravarFila();
      }
      f.ultimoEnvio = new Date().toISOString();
      f.ultimaFalha = undefined;
      if (enviados) log.info('relatorios', `${enviados} relatório(s) enviado(s) ao GitHub`);
      return { ok: true, enviados };
    } catch (e) {
      f.ultimaFalha = `${new Date().toISOString()} — ${(e as Error).message}`;
      log.aviso('relatorios', `Falha ao enviar relatórios: ${(e as Error).message}`);
      return { ok: false, enviados, erro: (e as Error).message };
    } finally {
      gravarFila(true);
    }
  })().finally(() => {
    enviando = null;
  });
  return enviando;
}

/* ------------------------------- Integração ------------------------------- */

let timer: NodeJS.Timeout | null = null;

export function registrarRelatorios() {
  // falhas do próprio processo principal
  process.on('uncaughtException', (e) => {
    console.error(e);
    registrarOcorrencia({ tipo: 'erro', origem: 'principal', mensagem: `${e?.name || 'Error'}: ${e?.message || e}`, pilha: e?.stack });
  });
  process.on('unhandledRejection', (r) => {
    const e = r instanceof Error ? r : new Error(String(r));
    console.error(e);
    registrarOcorrencia({ tipo: 'erro', origem: 'principal', mensagem: `Promessa rejeitada: ${e.message}`, pilha: e.stack });
  });
  app.on('render-process-gone', (_e, _wc, d) => {
    if (d.reason !== 'clean-exit') registrarOcorrencia({ tipo: 'erro', origem: 'principal', mensagem: `A tela do app fechou inesperadamente (${d.reason}, código ${d.exitCode})` });
  });
  app.on('child-process-gone', (_e, d) => {
    if (d.reason !== 'clean-exit' && d.reason !== 'killed') registrarOcorrencia({ tipo: 'erro', origem: 'principal', mensagem: `Processo ${d.type} terminou inesperadamente (${d.reason}, código ${d.exitCode})` });
  });

  ipcMain.handle('relatorios:registrar', (_e, o: Partial<Ocorrencia>) => registrarOcorrencia({ ...o, origem: o?.tipo === 'relato' ? o.origem : 'interface' }));
  ipcMain.handle('relatorios:enviarAgora', () => enviar());
  ipcMain.handle('relatorios:ativo', (_e, v: boolean) => {
    lerFila().ativo = !!v;
    gravarFila(true);
    return true;
  });
  ipcMain.handle('relatorios:abrirPasta', () => shell.openPath(pastaLogs()));
  ipcMain.handle('relatorios:estado', () => {
    const f = lerFila();
    const cfg = configEnvio();
    return {
      configurado: !!cfg,
      repo: cfg?.repo,
      ativo: f.ativo,
      pendentes: f.grupos.reduce((t, g) => t + (g.novas > 0 ? 1 : 0), 0),
      ultimoEnvio: f.ultimoEnvio,
      ultimaFalha: f.ultimaFalha,
      pastaLogs: pastaLogs(),
      grupos: [...f.grupos]
        .sort((a, b) => b.ultima.localeCompare(a.ultima))
        .slice(0, 30)
        .map((g) => ({ codigo: MARCA_TITULO(g.fp), tipo: g.ocorrencia.tipo, titulo: g.ocorrencia.titulo || g.ocorrencia.mensagem.split('\n')[0].slice(0, 160), origem: g.ocorrencia.origem, tela: g.ocorrencia.tela, vezes: g.vezes, ultima: g.ultima, enviado: g.novas === 0, issue: g.issue })),
    };
  });

  app.whenReady().then(() => {
    limparLogsAntigos();
    setTimeout(() => void enviar().catch(() => undefined), 20_000);
    timer = setInterval(() => void enviar().catch(() => undefined), 15 * 60 * 1000);
  });
  app.on('before-quit', () => {
    if (timer) clearInterval(timer);
    if (fila) gravarFila(true);
  });
}
