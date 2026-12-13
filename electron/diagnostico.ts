import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { app, crashReporter, ipcMain, screen } from 'electron';
import { limparDadosPessoais } from './relatorios-nucleo';
import { ConfigEnvio, ErroEnvio, configEnvio, envioAtivo, github, idInstalacao, nomeSistema, pastaRemota, registrarOcorrencia } from './relatorios';
import { eventosRecentes, limparLogsAtividade, log, pastaLogs } from './registro';

/**
 * Diagnóstico automático: sem ninguém precisar relatar nada, cada instalação envia ao repositório
 * privado de diagnósticos (pasta instalacoes/<id>/):
 *  - sobre.json  → versão, sistema, máquina, telas, disco, configuração do app (sem dados pessoais nem chaves),
 *                  quantidade de registros, impressoras, IA (provedor/modelo) e últimos eventos;
 *  - AAAA-MM-DD/HHMMSS-atividade.jsonl → as linhas novas dos logs de atividade e de erros;
 *  - AAAA-MM-DD/travamento-*.dmp → relatórios de travamento nativo (crash dumps).
 * Também percebe quando o app fechou de forma inesperada na última vez.
 * Envia 2 minutos depois de abrir e a cada 6 horas (ou em "Enviar agora").
 */

interface EstadoDiag {
  /** posição já enviada de cada arquivo de log */
  offsets: Record<string, number>;
  dumpsEnviados: string[];
  shaSobre?: string;
  ultimoEnvio?: string;
  ultimaFalha?: string;
  sessaoAberta?: boolean;
  sessaoInicio?: string;
}

const LIMITE_LOTE = 900 * 1024;
const LIMITE_DUMP = 8 * 1024 * 1024;

let resumoTela: Record<string, unknown> = {};
let estado: EstadoDiag | null = null;
const inicio = Date.now();

const arquivoEstado = () => {
  const d = path.join(app.getPath('userData'), 'dados');
  fs.mkdirSync(d, { recursive: true });
  return path.join(d, 'diagnostico.json');
};

function ler(): EstadoDiag {
  if (estado) return estado;
  try {
    estado = { offsets: {}, dumpsEnviados: [], ...JSON.parse(fs.readFileSync(arquivoEstado(), 'utf8')) };
  } catch {
    estado = { offsets: {}, dumpsEnviados: [] };
  }
  return estado!;
}

function gravar() {
  if (!estado) return;
  const f = arquivoEstado();
  fs.writeFileSync(f + '.tmp', JSON.stringify(estado));
  fs.renameSync(f + '.tmp', f);
}

/* ------------------------------ O que é enviado ------------------------------ */

async function espacoLivre() {
  try {
    const s = await fs.promises.statfs(app.getPath('userData'));
    return Math.round((s.bavail * s.bsize) / 1024 / 1024);
  } catch {
    return null;
  }
}

/** Retrato do computador e do app (sem dados de clientes). */
export async function montarSobre() {
  const cpus = os.cpus();
  let telas: unknown[] = [];
  try {
    telas = screen.getAllDisplays().map((d) => ({ largura: d.size.width, altura: d.size.height, escala: d.scaleFactor }));
  } catch {
    /* sem tela (testes) */
  }
  return {
    atualizadoEm: new Date().toISOString(),
    instalacao: idInstalacao(),
    app: { versao: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, empacotado: app.isPackaged },
    sistema: {
      nome: nomeSistema(),
      idioma: app.getLocale(),
      fusoHorario: Intl.DateTimeFormat().resolvedOptions().timeZone,
      processador: cpus[0]?.model?.trim(),
      nucleos: cpus.length,
      memoriaTotalMB: Math.round(os.totalmem() / 1024 / 1024),
      memoriaLivreMB: Math.round(os.freemem() / 1024 / 1024),
      discoLivreMB: await espacoLivre(),
      telas,
      gpu: (() => {
        try {
          return app.getGPUFeatureStatus();
        } catch {
          return undefined;
        }
      })(),
    },
    processo: { abertoHaMin: Math.round((Date.now() - inicio) / 60000), memoriaMB: Math.round(process.memoryUsage().rss / 1024 / 1024) },
    appConfig: resumoTela,
    ultimosEventos: eventosRecentes().slice(-80),
  };
}

/** Linhas novas dos logs desde o último envio (até ~900 KB por lote). */
function coletarLogs() {
  const st = ler();
  const pasta = pastaLogs();
  const arquivos = fs.readdirSync(pasta).filter((n) => /^(app-\d{4}-\d{2}-\d{2}|erros-\d{4}-\d{2})\.log$/.test(n)).sort();
  const partes: string[] = [];
  const novos: Record<string, number> = {};
  let total = 0;
  for (const n of arquivos) {
    const f = path.join(pasta, n);
    const tam = fs.statSync(f).size;
    const desde = Math.min(st.offsets[n] || 0, tam);
    if (tam <= desde) continue;
    const resto = LIMITE_LOTE - total;
    if (resto <= 0) break;
    const ate = Math.min(tam, desde + resto);
    const fd = fs.openSync(f, 'r');
    const buf = Buffer.alloc(ate - desde);
    fs.readSync(fd, buf, 0, buf.length, desde);
    fs.closeSync(fd);
    let txt = buf.toString('utf8');
    // só linhas completas
    const ultimaQuebra = txt.lastIndexOf('\n');
    if (ultimaQuebra < 0) continue;
    txt = txt.slice(0, ultimaQuebra + 1);
    partes.push(txt.split('\n').filter(Boolean).map((l) => JSON.stringify({ arquivo: n, ...safeJSON(l) })).join('\n') + '\n');
    novos[n] = desde + Buffer.byteLength(txt);
    total += Buffer.byteLength(txt);
  }
  // limpa offsets de arquivos que já foram apagados
  for (const k of Object.keys(st.offsets)) if (!arquivos.includes(k)) delete st.offsets[k];
  return { conteudo: partes.join(''), novos };
}

function safeJSON(l: string): Record<string, unknown> {
  try {
    return JSON.parse(l);
  } catch {
    return { linha: limparDadosPessoais(l).slice(0, 2000) };
  }
}

function dumpsPendentes() {
  const st = ler();
  const base = app.getPath('crashDumps');
  const achados: string[] = [];
  const andar = (d: string, prof = 0) => {
    if (prof > 3) return;
    let itens: fs.Dirent[] = [];
    try {
      itens = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const i of itens) {
      const p = path.join(d, i.name);
      if (i.isDirectory()) andar(p, prof + 1);
      else if (i.name.endsWith('.dmp') && !st.dumpsEnviados.includes(i.name)) achados.push(p);
    }
  };
  andar(base);
  return achados;
}

/* ---------------------------------- Envio ---------------------------------- */

const b64 = (s: string | Buffer) => (typeof s === 'string' ? Buffer.from(s, 'utf8') : s).toString('base64');
const caminhoApi = (cfg: ConfigEnvio, arquivo: string) => `/repos/${cfg.repo.split('/').map(encodeURIComponent).join('/')}/contents/${arquivo.split('/').map(encodeURIComponent).join('/')}`;

async function criarArquivo(cfg: ConfigEnvio, arquivo: string, conteudo: string | Buffer, mensagem: string) {
  return github<{ content: { sha: string } }>(cfg, 'PUT', caminhoApi(cfg, arquivo), { message: mensagem, content: b64(conteudo) });
}

/** sobre.json é atualizado no lugar (precisa do sha da versão anterior). */
async function atualizarSobre(cfg: ConfigEnvio, conteudo: string) {
  const st = ler();
  const arquivo = `${pastaRemota()}/sobre.json`;
  const tentar = (sha?: string) => github<{ content: { sha: string } }>(cfg, 'PUT', caminhoApi(cfg, arquivo), { message: `Ambiente da instalação ${idInstalacao().slice(0, 8)}`, content: b64(conteudo), ...(sha ? { sha } : {}) });
  try {
    st.shaSobre = (await tentar(st.shaSobre)).content.sha;
  } catch (e) {
    if (!(e instanceof ErroEnvio) || ![409, 422].includes(e.status)) throw e;
    // sha desatualizado (ou arquivo já existe): busca o atual e tenta de novo
    const atual = await github<{ sha: string }>(cfg, 'GET', caminhoApi(cfg, arquivo)).catch(() => null);
    st.shaSobre = (await tentar(atual?.sha)).content.sha;
  }
}

let enviando: Promise<{ ok: boolean; arquivos: number; erro?: string }> | null = null;

export function enviarDiagnostico() {
  enviando ??= (async () => {
    const cfg = configEnvio();
    if (!cfg) return { ok: false, arquivos: 0, erro: 'Envio automático não configurado neste instalador.' };
    if (!envioAtivo()) return { ok: false, arquivos: 0, erro: 'Envio automático desligado nas configurações.' };
    const st = ler();
    const agora = new Date();
    const dia = agora.toISOString().slice(0, 10);
    const hora = agora.toISOString().slice(11, 19).replace(/:/g, '');
    let arquivos = 0;
    try {
      await atualizarSobre(cfg, JSON.stringify(await montarSobre(), null, 2));
      arquivos++;
      const { conteudo, novos } = coletarLogs();
      if (conteudo) {
        await criarArquivo(cfg, `${pastaRemota()}/${dia}/${hora}-atividade.jsonl`, conteudo, `Logs da instalação ${idInstalacao().slice(0, 8)}`);
        Object.assign(st.offsets, novos);
        arquivos++;
      }
      for (const d of dumpsPendentes().slice(0, 3)) {
        const nome = path.basename(d);
        const tam = fs.statSync(d).size;
        if (tam <= LIMITE_DUMP) await criarArquivo(cfg, `${pastaRemota()}/${dia}/travamento-${nome}`, fs.readFileSync(d), `Travamento nativo na instalação ${idInstalacao().slice(0, 8)}`);
        st.dumpsEnviados = [...st.dumpsEnviados, nome].slice(-200);
        arquivos++;
      }
      st.ultimoEnvio = agora.toISOString();
      st.ultimaFalha = undefined;
      log.info('diagnostico', `Diagnóstico enviado (${arquivos} arquivo(s))`);
      return { ok: true, arquivos };
    } catch (e) {
      st.ultimaFalha = `${agora.toISOString()} — ${(e as Error).message}`;
      log.aviso('diagnostico', `Falha ao enviar diagnóstico: ${(e as Error).message}`);
      return { ok: false, arquivos, erro: (e as Error).message };
    } finally {
      gravar();
    }
  })().finally(() => {
    enviando = null;
  });
  return enviando;
}

/* ------------------------------- Integração ------------------------------- */

/** Precisa ser chamado antes do app ficar pronto (o coletor de travamentos nativos começa cedo). */
export function registrarDiagnostico() {
  crashReporter.start({ uploadToServer: false, compress: false });

  ipcMain.handle('diagnostico:resumo', (_e, r: Record<string, unknown>) => {
    // configuração do app enviada pela tela (já sem dados pessoais); limita o tamanho
    resumoTela = JSON.parse(limparDadosPessoais(JSON.stringify(r ?? {})).slice(0, 60_000) || '{}');
    return true;
  });
  ipcMain.handle('diagnostico:log', (_e, eventos: { nivel: 'info' | 'aviso' | 'erro'; cat: string; msg: string; dados?: Record<string, unknown> }[]) => {
    for (const ev of (Array.isArray(eventos) ? eventos : []).slice(0, 50)) if (ev && ev.msg) log[ev.nivel === 'erro' ? 'erro' : ev.nivel === 'aviso' ? 'aviso' : 'info'](`tela:${String(ev.cat || 'geral')}`, String(ev.msg), ev.dados);
    return true;
  });
  ipcMain.handle('diagnostico:enviarAgora', () => enviarDiagnostico());
  ipcMain.handle('diagnostico:estado', () => {
    const st = ler();
    const cfg = configEnvio();
    return { instalacao: idInstalacao().slice(0, 8), ultimoEnvio: st.ultimoEnvio, ultimaFalha: st.ultimaFalha, pasta: cfg ? `${cfg.repo}/${pastaRemota()}` : null };
  });

  app.whenReady().then(() => {
    const st = ler();
    // a última sessão não terminou normalmente (travou, faltou energia, foi finalizada pelo Gerenciador de Tarefas)
    if (st.sessaoAberta) {
      log.aviso('app', 'A última sessão terminou de forma inesperada', { inicio: st.sessaoInicio });
      registrarOcorrencia({ tipo: 'erro', origem: 'principal', mensagem: 'O app fechou de forma inesperada na última vez que foi usado (travamento, queda de energia ou finalizado à força)' });
    }
    if (dumpsPendentes().length) registrarOcorrencia({ tipo: 'erro', origem: 'principal', mensagem: 'Travamento nativo do app (crash dump enviado junto com o diagnóstico)' });
    st.sessaoAberta = true;
    st.sessaoInicio = new Date().toISOString();
    gravar();
    limparLogsAtividade();
    log.info('app', 'App iniciado', {
      versao: app.getVersion(),
      sistema: nomeSistema(),
      nucleos: os.cpus().length,
      memoriaMB: Math.round(os.totalmem() / 1024 / 1024),
      empacotado: app.isPackaged,
    });
    const primeira = Number(process.env.CELLTECH_DIAGNOSTICO_ATRASO_MS ?? 120_000);
    setTimeout(() => void enviarDiagnostico().catch(() => undefined), primeira);
    setInterval(() => void enviarDiagnostico().catch(() => undefined), 6 * 60 * 60 * 1000);
  });
  app.on('before-quit', () => {
    const st = ler();
    st.sessaoAberta = false;
    log.info('app', 'App fechado normalmente', { abertoMin: Math.round((Date.now() - inicio) / 60000) });
    try {
      gravar();
    } catch {
      /* ignora */
    }
  });
}
