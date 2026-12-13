import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, ipcMain } from 'electron';
import { autoUpdater, type UpdateInfo } from 'electron-updater';
import { log } from './registro';

/**
 * Atualização automática (electron-updater): procura versões novas publicadas no repositório
 * alanhama/celltech-pro-atualizacoes (GitHub Releases, configurado em package.json › build.publish),
 * avisa a tela, baixa com progresso e instala ao reiniciar. Se o download terminar e a pessoa só
 * fechar o app, a instalação acontece ao fechar.
 *
 * Testes: CELLTECH_ATUALIZACAO_URL usa um servidor "generic" (latest*.yml) mesmo fora do instalador;
 * CELLTECH_ATUALIZACAO_SIMULADA=<versão> simula todo o ciclo sem baixar nada.
 */

export type Fase = 'indisponivel' | 'ocioso' | 'verificando' | 'atualizado' | 'disponivel' | 'baixando' | 'pronto' | 'instalando' | 'erro';

export interface EstadoAtualizacao {
  fase: Fase;
  versaoAtual: string;
  nova?: { versao: string; notas: string; data?: string };
  progresso?: { porcento: number; mbps: number; baixadoMB: number; totalMB: number };
  erro?: string;
  ultimaVerificacao?: string;
}

const SIMULADA = process.env.CELLTECH_ATUALIZACAO_SIMULADA;
const URL_TESTE = process.env.CELLTECH_ATUALIZACAO_URL;

let estado: EstadoAtualizacao = { fase: 'ocioso', versaoAtual: app.getVersion() };
let getWin: () => BrowserWindow | null = () => null;

function mudar(p: Partial<EstadoAtualizacao>) {
  estado = { ...estado, ...p };
  const w = getWin();
  if (w && !w.isDestroyed()) w.webContents.send('atualizacao:evento', estado);
}

/** Notas da versão (o GitHub entrega em HTML): texto simples, curto. */
function notasDe(info: UpdateInfo) {
  const n = info.releaseNotes;
  const bruto = Array.isArray(n) ? n.map((x) => `${x.version}: ${x.note ?? ''}`).join('\n') : n || '';
  return bruto
    .replace(/<\/(p|li|h\d)>/gi, '\n')
    .replace(/<li>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 4000);
}

const ativo = () => !!SIMULADA || app.isPackaged || !!URL_TESTE;

/* ------------------------------ Modo simulado ------------------------------ */

const simulado = {
  verificar() {
    mudar({ fase: 'verificando', erro: undefined });
    setTimeout(() => mudar({ fase: 'disponivel', nova: { versao: SIMULADA!, notas: '• Correções de erros relatados pelas lojas\n• Melhorias de desempenho', data: new Date().toISOString() }, ultimaVerificacao: new Date().toISOString() }), 300);
  },
  baixar() {
    let p = 0;
    const t = setInterval(() => {
      p = Math.min(100, p + 20);
      mudar({ fase: 'baixando', progresso: { porcento: p, mbps: 4.2, baixadoMB: (85 * p) / 100, totalMB: 85 } });
      if (p >= 100) {
        clearInterval(t);
        mudar({ fase: 'pronto' });
      }
    }, 150);
  },
  instalar() {
    mudar({ fase: 'instalando' });
    fs.writeFileSync(path.join(app.getPath('userData'), 'atualizacao-simulada.txt'), `instalaria ${SIMULADA}`);
    log.info('atualizacao', `Instalação simulada da versão ${SIMULADA}`);
  },
};

/* --------------------------------- Real --------------------------------- */

function configurarReal() {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = {
    info: (m: unknown) => log.info('atualizacao', String(m)),
    warn: (m: unknown) => log.aviso('atualizacao', String(m)),
    error: (m: unknown) => log.erro('atualizacao', String(m)),
    debug: () => undefined,
  };
  if (URL_TESTE) {
    autoUpdater.forceDevUpdateConfig = true;
    autoUpdater.setFeedURL({ provider: 'generic', url: URL_TESTE });
  }
  autoUpdater.on('checking-for-update', () => mudar({ fase: 'verificando', erro: undefined }));
  autoUpdater.on('update-not-available', () => mudar({ fase: 'atualizado', nova: undefined, ultimaVerificacao: new Date().toISOString() }));
  autoUpdater.on('update-available', (info) => {
    log.info('atualizacao', `Versão ${info.version} disponível`);
    mudar({ fase: 'disponivel', nova: { versao: info.version, notas: notasDe(info), data: info.releaseDate }, ultimaVerificacao: new Date().toISOString() });
  });
  autoUpdater.on('download-progress', (p) =>
    mudar({ fase: 'baixando', progresso: { porcento: Math.round(p.percent), mbps: Math.round((p.bytesPerSecond / 1024 / 1024) * 10) / 10, baixadoMB: Math.round(p.transferred / 1024 / 1024), totalMB: Math.round(p.total / 1024 / 1024) } }),
  );
  autoUpdater.on('update-downloaded', (info) => {
    log.info('atualizacao', `Versão ${info.version} baixada`);
    mudar({ fase: 'pronto' });
  });
  autoUpdater.on('error', (e) => {
    log.aviso('atualizacao', `Erro na atualização: ${e?.message || e}`);
    mudar({ fase: estado.fase === 'baixando' ? 'disponivel' : 'erro', erro: traduzirErro(e?.message || String(e)) });
  });
}

function traduzirErro(m: string) {
  if (/net::|ENOTFOUND|ETIMEDOUT|ECONNRE|getaddrinfo/i.test(m)) return 'Sem conexão com a internet para procurar atualizações.';
  if (/404|Cannot find latest|No published versions/i.test(m)) return 'Nenhuma versão publicada ainda.';
  if (/sha512 checksum mismatch/i.test(m)) return 'O download chegou corrompido. Tente de novo.';
  return m.slice(0, 200);
}

export function verificar() {
  if (!ativo()) return mudar({ fase: 'indisponivel' });
  if (SIMULADA) return simulado.verificar();
  autoUpdater.checkForUpdates().catch((e) => mudar({ fase: 'erro', erro: traduzirErro((e as Error).message) }));
}

export function registrarAtualizacoes(win: () => BrowserWindow | null) {
  getWin = win;
  if (!ativo()) estado = { fase: 'indisponivel', versaoAtual: app.getVersion() };
  else if (!SIMULADA) configurarReal();

  ipcMain.handle('atualizacao:estado', () => estado);
  ipcMain.handle('atualizacao:verificar', () => {
    verificar();
    return true;
  });
  ipcMain.handle('atualizacao:baixar', () => {
    if (estado.fase !== 'disponivel') return false;
    mudar({ fase: 'baixando', progresso: { porcento: 0, mbps: 0, baixadoMB: 0, totalMB: 0 }, erro: undefined });
    if (SIMULADA) simulado.baixar();
    else autoUpdater.downloadUpdate().catch((e) => mudar({ fase: 'disponivel', erro: traduzirErro((e as Error).message) }));
    return true;
  });
  ipcMain.handle('atualizacao:instalar', () => {
    if (estado.fase !== 'pronto') return false;
    log.info('atualizacao', `Instalando a versão ${estado.nova?.versao}`);
    if (SIMULADA) simulado.instalar();
    else {
      mudar({ fase: 'instalando' });
      // fecha o app (a tela grava o banco ao fechar), instala sem perguntas e abre a nova versão
      setTimeout(() => autoUpdater.quitAndInstall(true, true), 400);
    }
    return true;
  });

  if (ativo())
    app.whenReady().then(() => {
      setTimeout(verificar, Number(process.env.CELLTECH_ATUALIZACAO_ATRASO_MS ?? 30_000));
      setInterval(verificar, 4 * 60 * 60 * 1000);
    });
}
