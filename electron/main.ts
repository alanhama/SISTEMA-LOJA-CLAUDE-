import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import * as devices from './devices';
import * as firmware from './firmware';
import { toolPaths } from './tools';
import { registrarIA } from './ai';
import { registrarOAuth } from './oauth';
import { registrarDispositivos } from './dispositivos';
import { registrarRelatorios } from './relatorios';
import { registrarDiagnostico } from './diagnostico';
import { registrarAtualizacoes } from './atualizacoes';
import { registrarFiscal } from './fiscal';
import * as armazemFiscal from './fiscal/armazem';
import { log } from './registro';
import { migrarDadosAntigos, raizDados } from './pastas';

let win: BrowserWindow | null = null;

// sistema brasileiro: datas (dd/mm/aaaa), números e textos do navegador em português, qualquer que seja
// o idioma do Windows
app.commandLine.appendSwitch('lang', 'pt-BR');
// testes automatizados: microfone simulado (mensagens de voz)
if (process.env.CELLTECH_TESTE_MIDIA) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
}

// pasta de dados alternativa (instalações portáteis e testes automatizados)
if (process.env.CELLTECH_USER_DATA) app.setPath('userData', path.resolve(process.env.CELLTECH_USER_DATA));
// dados da loja numa pasta própria (Documentos\CellTech Pro); quem já usava o AppData tem os dados copiados
migrarDadosAntigos();

const dataDir = () => {
  const d = path.join(raizDados(), 'dados');
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const dbFile = () => path.join(dataDir(), 'celltech-db.json');
const backupDir = () => {
  const d = path.join(raizDados(), 'backups');
  fs.mkdirSync(d, { recursive: true });
  return d;
};

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: 'CellTech Pro',
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // travamentos da tela e falhas de carregamento vão para o registro de atividade
  win.on('unresponsive', () => log.aviso('janela', 'A janela parou de responder'));
  win.on('responsive', () => log.info('janela', 'A janela voltou a responder'));
  win.webContents.on('did-fail-load', (_e, codigo, descricao) => log.erro('janela', `Falha ao carregar a interface: ${descricao} (${codigo})`));
  win.webContents.on('preload-error', (_e, _p, erro) => log.erro('janela', `Erro no preload: ${erro.message}`));

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

registrarRelatorios();
registrarDiagnostico();
registrarAtualizacoes(() => win);
registrarIA();
registrarOAuth();
registrarDispositivos(() => win);
registrarFiscal(() => win);

/* ------------------------------ Banco de dados ------------------------------ */

ipcMain.handle('db:load', () => {
  const f = dbFile();
  if (!fs.existsSync(f)) return null;
  const texto = fs.readFileSync(f, 'utf8');
  try {
    JSON.parse(texto);
    return texto;
  } catch (e) {
    // arquivo danificado (queda de energia, disco): guarda o estragado e volta a cópia automática mais recente
    const guardado = f.replace(/\.json$/, `.danificado-${Date.now()}.json`);
    fs.renameSync(f, guardado);
    for (const b of fs.readdirSync(backupDir()).filter((x) => x.startsWith('backup-')).sort().reverse()) {
      try {
        const copia = fs.readFileSync(path.join(backupDir(), b), 'utf8');
        JSON.parse(copia);
        fs.writeFileSync(f, copia);
        log.erro('banco', `Banco danificado: restaurada a cópia automática ${b}`, { erro: (e as Error).message, guardado: path.basename(guardado) });
        return copia;
      } catch {
        /* cópia também danificada: tenta a anterior */
      }
    }
    log.erro('banco', 'Banco danificado e sem cópia automática válida', { erro: (e as Error).message });
    return null;
  }
});

let lastBackupDay = '';
function gravarBanco(json: string) {
  const f = dbFile();
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, json);
  fs.renameSync(tmp, f); // escrita atômica
  // cópia automática diária (últimos 30 dias) e mensal (últimos 12 meses), pelo dia do computador
  const agora = new Date();
  const day = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
  if (day !== lastBackupDay) {
    lastBackupDay = day;
    for (const [nome, manter, prefixo] of [[`backup-${day}.json`, 30, 'backup-'], [`mensal-${day.slice(0, 7)}.json`, 12, 'mensal-']] as const) {
      const bf = path.join(backupDir(), nome);
      if (!fs.existsSync(bf)) {
        fs.writeFileSync(bf + '.tmp', json);
        fs.renameSync(bf + '.tmp', bf);
      }
      const all = fs.readdirSync(backupDir()).filter((x) => x.startsWith(prefixo) && x.endsWith('.json')).sort();
      for (const old of all.slice(0, Math.max(0, all.length - manter))) fs.rmSync(path.join(backupDir(), old), { force: true });
    }
  }
  return true;
}
ipcMain.handle('db:save', (_e, json: string) => {
  try {
    return gravarBanco(json);
  } catch (e) {
    log.erro('banco', `Falha ao gravar o banco: ${(e as Error).message}`, { tamanhoKB: Math.round(json.length / 1024) });
    throw e;
  }
});
// gravação síncrona usada ao fechar a janela (garante que nada se perde)
ipcMain.on('db:saveSync', (e, json: string) => {
  try {
    e.returnValue = gravarBanco(json);
  } catch (err) {
    log.erro('banco', `Falha ao gravar o banco ao fechar: ${(err as Error).message}`);
    e.returnValue = false;
  }
});

ipcMain.handle('db:export', async (_e, json: string) => {
  const r = await dialog.showSaveDialog(win!, {
    title: 'Salvar backup',
    defaultPath: `celltech-backup-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'Backup CellTech', extensions: ['json'] }],
  });
  if (r.canceled || !r.filePath) return null;
  // o backup leva também as notas fiscais e a configuração fiscal (sem tokens nem senhas, que ficam no cofre)
  let conteudo = json;
  try {
    const dados = JSON.parse(json);
    dados.__fiscal = armazemFiscal.ler();
    conteudo = JSON.stringify(dados);
  } catch (e) {
    log.aviso('banco', `Backup sem as notas fiscais: ${(e as Error).message}`);
  }
  fs.writeFileSync(r.filePath, conteudo);
  return r.filePath;
});

ipcMain.handle('db:import', async () => {
  const r = await dialog.showOpenDialog(win!, {
    title: 'Restaurar backup',
    properties: ['openFile'],
    filters: [{ name: 'Backup CellTech', extensions: ['json'] }],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const texto = fs.readFileSync(r.filePaths[0], 'utf8');
  // notas fiscais do backup: só acrescenta o que falta (nunca apaga nem troca notas deste computador)
  try {
    const fiscal = JSON.parse(texto).__fiscal;
    if (fiscal) {
      const m = armazemFiscal.mesclar(fiscal);
      log.info('banco', 'Notas fiscais do backup juntadas', m);
    }
  } catch (e) {
    log.aviso('banco', `Notas fiscais do backup não restauradas: ${(e as Error).message}`);
  }
  return texto;
});

ipcMain.handle('app:openPath', (_e, which: 'dados' | 'backups' | 'firmwares') => {
  const p = which === 'dados' ? dataDir() : which === 'backups' ? backupDir() : firmware.firmwareDir();
  return shell.openPath(p);
});

ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  platform: process.platform,
  hostname: os.hostname(),
  userData: app.getPath('userData'),
  pastaDados: raizDados(),
}));

ipcMain.handle('app:openExternal', (_e, url: string) => {
  if (/^https?:/.test(url)) return shell.openExternal(url);
});

/* -------------------------------- Impressão --------------------------------- */

interface PrintOpts {
  html: string;
  deviceName?: string;
  silent?: boolean;
  copies?: number;
  widthMm: number;
  heightMm?: number; // vazio = altura automática (bobina térmica)
  landscape?: boolean;
}

async function renderHidden(html: string) {
  const w = new BrowserWindow({ show: false, width: 900, height: 1200, webPreferences: { sandbox: true } });
  const tmp = path.join(os.tmpdir(), `celltech-print-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
  fs.writeFileSync(tmp, html);
  await w.loadFile(tmp);
  // aguarda imagens (logo, código de barras) e fontes
  await w.webContents.executeJavaScript(
    `Promise.all([document.fonts ? document.fonts.ready : 0, ...Array.from(document.images).map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))]).then(() => document.documentElement.scrollHeight)`,
  );
  const heightPx: number = await w.webContents.executeJavaScript('document.documentElement.scrollHeight');
  return { w, tmp, heightPx };
}

ipcMain.handle('print:list', async () => {
  // testes: lista de impressoras simulada (a mesma usada pelo monitor de dispositivos)
  if (process.env.CELLTECH_IMPRESSORAS_SIMULADAS) {
    try {
      return (JSON.parse(fs.readFileSync(process.env.CELLTECH_IMPRESSORAS_SIMULADAS, 'utf8')) as string[]).map((name, i) => ({ name, displayName: name, isDefault: i === 0, description: '' }));
    } catch {
      return [];
    }
  }
  if (!win) return [];
  const list = await win.webContents.getPrintersAsync();
  return list.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!(p as { isDefault?: boolean }).isDefault, description: p.description }));
});

ipcMain.handle('print:html', async (_e, o: PrintOpts) => {
  const { w, tmp, heightPx } = await renderHidden(o.html);
  const heightMm = o.heightMm || Math.max(40, Math.ceil((heightPx * 25.4) / 96) + 4);
  return new Promise<{ ok: boolean; erro?: string }>((resolve) => {
    w.webContents.print(
      {
        silent: !!o.silent && !!o.deviceName,
        deviceName: o.deviceName || undefined,
        copies: Math.max(1, o.copies || 1),
        printBackground: true,
        landscape: !!o.landscape,
        margins: { marginType: 'none' },
        pageSize: { width: Math.round(o.widthMm * 1000), height: Math.round(heightMm * 1000) },
      },
      (ok, reason) => {
        w.destroy();
        fs.rmSync(tmp, { force: true });
        (ok ? log.info : log.aviso)('impressao', ok ? 'Impressão enviada' : `Impressão falhou: ${reason}`, { impressora: o.deviceName || 'padrão', larguraMm: o.widthMm, silenciosa: !!o.silent, copias: o.copies || 1 });
        resolve({ ok, erro: ok ? undefined : reason });
      },
    );
  });
});

ipcMain.handle('print:pdf', async (_e, o: PrintOpts & { nome: string }) => {
  const { w, tmp, heightPx } = await renderHidden(o.html);
  try {
    const heightMm = o.heightMm || Math.max(40, Math.ceil((heightPx * 25.4) / 96) + 4);
    const pdf = await w.webContents.printToPDF({
      printBackground: true,
      landscape: !!o.landscape,
      margins: { marginType: 'none' },
      pageSize: { width: o.widthMm / 25.4, height: heightMm / 25.4 },
    });
    const r = await dialog.showSaveDialog(win!, { defaultPath: o.nome || 'documento.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, pdf);
    log.info('impressao', 'PDF salvo', { larguraMm: o.widthMm, tamanhoKB: Math.round(pdf.length / 1024) });
    shell.openPath(r.filePath);
    return r.filePath;
  } finally {
    w.destroy();
    fs.rmSync(tmp, { force: true });
  }
});

/* ------------------------- Aparelhos / restauração -------------------------- */

ipcMain.handle('dev:setTools', (_e, p: { libimobiledevice: string; adb: string }) => {
  toolPaths.libimobiledevice = p.libimobiledevice || '';
  toolPaths.adb = p.adb || '';
  return true;
});
ipcMain.handle('dev:toolsStatus', () => devices.toolsStatus());
ipcMain.handle('dev:list', () => devices.listDevices());
ipcMain.handle('dev:battery', (_e, udid: string) => devices.iosBattery(udid));
ipcMain.handle('dev:panics', (_e, udid: string) => devices.iosPanics(udid));
ipcMain.handle('dev:enterRecovery', (_e, udid: string) => devices.enterRecovery(udid));
ipcMain.handle('dev:exitRecovery', () => devices.exitRecovery());
ipcMain.handle('dev:androidReboot', (_e, serial: string, mode: '' | 'recovery' | 'bootloader') => devices.androidReboot(serial, mode));
ipcMain.handle('dev:restore', (e, opts: { ipsw: string; erase: boolean; ecid?: string; udid?: string }) =>
  devices.restore(opts, (line, progress) => e.sender.send('dev:log', { line, progress })),
);
ipcMain.handle('dev:cancelRestore', () => devices.cancelRestore());
ipcMain.handle('dev:pickIpsw', async () => {
  const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Firmware Apple', extensions: ['ipsw'] }] });
  return r.canceled ? null : r.filePaths[0];
});

/* -------------------------------- Firmwares --------------------------------- */

ipcMain.handle('fw:devices', () => firmware.listDevices());
ipcMain.handle('fw:list', (_e, id: string) => firmware.listFirmwares(id));
ipcMain.handle('fw:local', () => firmware.localFirmwares());
ipcMain.handle('fw:remove', (_e, file: string) => firmware.removeFirmware(file));
ipcMain.handle('fw:cancel', (_e, key: string) => firmware.cancelDownload(key));
ipcMain.handle('fw:download', (e, fw: firmware.FirmwareInfo) => {
  // não aguarda: o progresso é enviado por eventos
  firmware.download(fw, (p) => {
    if (!e.sender.isDestroyed()) e.sender.send('fw:progress', p);
  });
  return true;
});

/* ---------------------------------- Ciclo ----------------------------------- */

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  devices.cancelRestore();
  if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
