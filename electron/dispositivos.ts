import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { app, ipcMain, shell, BrowserWindow } from 'electron';
import { log } from './registro';
import { DispositivoUSB, DriverIncluido, Identificacao, driverPara, identificar, lerPnpWindows, lerSysfsLinux, lerSystemProfiler } from './dispositivos-catalogo';

/**
 * Monitor de dispositivos: percebe o que é conectado (impressoras, iPhones, Androids),
 * avisa o app, indica o driver e instala os drivers incluídos no instalador.
 *
 * Testes: CELLTECH_DISPOSITIVOS_SIMULADOS e CELLTECH_IMPRESSORAS_SIMULADAS apontam para arquivos JSON
 * lidos a cada varredura no lugar do sistema operacional (e a instalação de driver é apenas simulada).
 */

export interface DispositivoVisto extends DispositivoUSB {
  ident: Identificacao;
  driverIncluido?: { id: string; nome: string };
}

export type EventoDispositivo =
  | { tipo: 'conectado'; dispositivo: DispositivoVisto }
  | { tipo: 'desconectado'; dispositivo: DispositivoVisto }
  | { tipo: 'impressora-sistema'; nome: string };

const SIM_USB = process.env.CELLTECH_DISPOSITIVOS_SIMULADOS;
const SIM_IMP = process.env.CELLTECH_IMPRESSORAS_SIMULADAS;
const simulado = !!(SIM_USB || SIM_IMP);

const pastaDrivers = () => (app.isPackaged ? path.join(process.resourcesPath, 'drivers') : path.join(app.getAppPath(), 'resources', 'drivers'));

function driversIncluidos(): DriverIncluido[] {
  try {
    const lista = JSON.parse(fs.readFileSync(path.join(pastaDrivers(), 'drivers.json'), 'utf8'));
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

const exec = (cmd: string, args: string[], timeout = 15000) =>
  new Promise<{ code: number; stdout: string }>((resolve) => {
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout || '') }));
  });

async function listarUSB(): Promise<DispositivoUSB[]> {
  if (SIM_USB) {
    try {
      return JSON.parse(fs.readFileSync(SIM_USB, 'utf8'));
    } catch {
      return [];
    }
  }
  if (process.platform === 'win32') {
    const ps =
      "Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -like 'USB\\VID_*' -and $_.InstanceId -notlike '*MI_*' } | " +
      'Select-Object InstanceId,FriendlyName,Class,Status,Problem | ConvertTo-Json -Compress';
    const r = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]);
    return r.code === 0 ? lerPnpWindows(r.stdout) : [];
  }
  if (process.platform === 'darwin') {
    const r = await exec('system_profiler', ['SPUSBDataType', '-json']);
    return r.code === 0 ? lerSystemProfiler(r.stdout) : [];
  }
  // Linux
  const base = '/sys/bus/usb/devices';
  let nomes: string[] = [];
  try {
    nomes = fs.readdirSync(base).filter((n) => /^\d+-[\d.]+$/.test(n));
  } catch {
    return [];
  }
  const ler = (p: string) => {
    try {
      return fs.readFileSync(p, 'utf8');
    } catch {
      return undefined;
    }
  };
  return lerSysfsLinux(
    nomes.map((n) => {
      const dir = path.join(base, n);
      const interfaces = fs.readdirSync(base).filter((x) => x.startsWith(`${n}:`));
      return {
        caminho: dir,
        idVendor: ler(path.join(dir, 'idVendor')),
        idProduct: ler(path.join(dir, 'idProduct')),
        product: ler(path.join(dir, 'product'))?.trim(),
        manufacturer: ler(path.join(dir, 'manufacturer'))?.trim(),
        interfaceClass: interfaces.length ? ler(path.join(base, interfaces[0], 'bInterfaceClass')) : undefined,
        temDriver: interfaces.length ? interfaces.some((i) => fs.existsSync(path.join(base, i, 'driver'))) : undefined,
      };
    }),
  );
}

async function listarImpressorasSistema(win: BrowserWindow | null): Promise<string[]> {
  if (SIM_IMP) {
    try {
      return JSON.parse(fs.readFileSync(SIM_IMP, 'utf8'));
    } catch {
      return [];
    }
  }
  if (!win || win.isDestroyed()) return [];
  return (await win.webContents.getPrintersAsync()).map((p) => p.name);
}

function enriquecer(d: DispositivoUSB, drivers: DriverIncluido[]): DispositivoVisto {
  const inc = driverPara(d, drivers);
  return { ...d, ident: identificar(d), driverIncluido: inc ? { id: inc.id, nome: inc.nome } : undefined };
}

/** Instala um .inf com o pnputil, pedindo permissão de administrador (UAC). */
async function instalarInf(inf: string) {
  const r = await instalarInfSemLog(inf);
  (r.ok ? log.info : log.aviso)('drivers', r.ok ? 'Driver instalado' : `Instalação de driver falhou: ${r.erro}`, { inf: path.basename(inf), reiniciar: 'reiniciar' in r ? r.reiniciar : undefined });
  return r;
}

async function instalarInfSemLog(inf: string): Promise<{ ok: boolean; erro?: string; reiniciar?: boolean; simulado?: boolean }> {
  if (simulado) return { ok: true, simulado: true };
  if (process.platform !== 'win32') return { ok: false, erro: 'A instalação automática de drivers está disponível no Windows. No macOS/Linux use o instalador do fabricante.' };
  const ps = `$p = Start-Process -FilePath pnputil.exe -ArgumentList '/add-driver', '"${inf.replace(/'/g, "''")}"', '/subdirs', '/install' -Verb RunAs -Wait -PassThru; exit $p.ExitCode`;
  const r = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], 180000);
  // 0 = instalado; 3010 = instalado, requer reinicialização; 259 = nenhum dispositivo atualizado (driver já presente)
  if ([0, 3010, 259].includes(r.code)) return { ok: true, reiniciar: r.code === 3010 };
  return { ok: false, erro: r.code === 1223 ? 'Permissão de administrador negada.' : `pnputil terminou com código ${r.code}.` };
}

/** Pede ao Windows para procurar drivers (repositório do sistema / Windows Update) para os dispositivos sem driver. */
async function procurarNoWindows() {
  const r = await procurarNoWindowsSemLog();
  (r.ok ? log.info : log.aviso)('drivers', r.ok ? 'Busca de drivers no Windows concluída' : `Busca de drivers falhou: ${r.erro}`);
  return r;
}

async function procurarNoWindowsSemLog(): Promise<{ ok: boolean; erro?: string; simulado?: boolean }> {
  if (simulado) return { ok: true, simulado: true };
  if (process.platform !== 'win32') return { ok: false, erro: 'Disponível no Windows.' };
  const r = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "$p = Start-Process -FilePath pnputil.exe -ArgumentList '/scan-devices' -Verb RunAs -Wait -PassThru; exit $p.ExitCode"], 180000);
  return r.code === 0 ? { ok: true } : { ok: false, erro: r.code === 1223 ? 'Permissão de administrador negada.' : `pnputil terminou com código ${r.code}.` };
}

let vistos = new Map<string, DispositivoVisto>();
let impressoras: Set<string> | null = null;
let timer: NodeJS.Timeout | null = null;
let inicio: Promise<void> | null = null;
let varrendo = false;

export function registrarDispositivos(getWin: () => BrowserWindow | null) {
  const enviar = (ev: EventoDispositivo) => {
    if (ev.tipo === 'impressora-sistema') log.info('dispositivos', 'Nova impressora no sistema', { nome: ev.nome });
    else log.info('dispositivos', ev.tipo === 'conectado' ? 'Dispositivo conectado' : 'Dispositivo desconectado', { titulo: ev.dispositivo.ident.titulo, usb: `${ev.dispositivo.vid}:${ev.dispositivo.pid}`, classe: ev.dispositivo.classe, driverOk: ev.dispositivo.driverOk, nome: ev.dispositivo.nome });
    const w = getWin();
    if (w && !w.isDestroyed()) w.webContents.send('dispositivos:evento', ev);
  };

  const varrer = async () => {
    const drivers = driversIncluidos();
    const agora = new Map((await listarUSB()).map((d) => [d.id, enriquecer(d, drivers)] as const));
    for (const [id, d] of agora) {
      const antes = vistos.get(id);
      if (!antes) enviar({ tipo: 'conectado', dispositivo: d });
      else if (antes.driverOk === false && d.driverOk) enviar({ tipo: 'conectado', dispositivo: d }); // driver acabou de ser instalado
    }
    for (const [id, d] of vistos) if (!agora.has(id)) enviar({ tipo: 'desconectado', dispositivo: d });
    vistos = agora;

    const lista = await listarImpressorasSistema(getWin());
    if (impressoras) for (const nome of lista) if (!impressoras.has(nome)) enviar({ tipo: 'impressora-sistema', nome });
    impressoras = new Set(lista);
  };

  // uma varredura por vez (a do Windows pode levar mais que o intervalo)
  const tick = async () => {
    if (varrendo) return;
    varrendo = true;
    try {
      await varrer();
    } catch {
      /* tenta de novo no próximo ciclo */
    } finally {
      varrendo = false;
    }
  };

  ipcMain.handle('dispositivos:iniciar', async () => {
    // primeira leitura sem avisos (o que já estava conectado ao abrir o app não gera pop-up)
    inicio ??= (async () => {
      const drivers = driversIncluidos();
      vistos = new Map((await listarUSB()).map((d) => [d.id, enriquecer(d, drivers)] as const));
      impressoras = new Set(await listarImpressorasSistema(getWin()));
      timer = setInterval(() => void tick(), simulado ? 700 : 4000);
    })();
    await inicio;
    return [...vistos.values()];
  });
  ipcMain.handle('dispositivos:listar', async () => {
    const drivers = driversIncluidos();
    return (await listarUSB()).map((d) => enriquecer(d, drivers));
  });
  ipcMain.handle('dispositivos:drivers', () => ({ pasta: pastaDrivers(), drivers: driversIncluidos(), plataforma: process.platform, simulado }));
  ipcMain.handle('dispositivos:instalarDriver', async (_e, id: string) => {
    const d = driversIncluidos().find((x) => x.id === id);
    if (!d) return { ok: false, erro: 'Driver não encontrado no pacote.' };
    const inf = path.resolve(pastaDrivers(), d.inf);
    if (!inf.startsWith(path.resolve(pastaDrivers()) + path.sep)) return { ok: false, erro: 'Caminho de driver inválido.' };
    if (!simulado && !fs.existsSync(inf)) return { ok: false, erro: `Arquivo ${d.inf} não encontrado.` };
    return instalarInf(inf);
  });
  ipcMain.handle('dispositivos:instalarTodos', async () => {
    const dir = pastaDrivers();
    if (!driversIncluidos().length) return { ok: false, erro: 'Nenhum driver incluído no instalador.' };
    return instalarInf(path.join(dir, '*.inf'));
  });
  ipcMain.handle('dispositivos:procurarWindows', () => procurarNoWindows());
  ipcMain.handle('dispositivos:abrirDownload', (_e, url: string) => {
    if (/^https:\/\//.test(url)) return shell.openExternal(url);
  });

  app.on('before-quit', () => {
    if (timer) clearInterval(timer);
  });
}
