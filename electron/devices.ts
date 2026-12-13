import fs from 'node:fs';
import path from 'node:path';
import { ChildProcess } from 'node:child_process';
import { available, parseKV, plistInts, run, spawnTool, tmpDir } from './tools';

export interface DeviceInfo {
  id: string;
  plataforma: 'ios' | 'android';
  modo: 'normal' | 'recovery' | 'dfu' | 'adb' | 'nao_autorizado' | 'fastboot';
  nome: string;
  modelo: string;
  productType: string;
  versao: string;
  build: string;
  serial: string;
  imei: string;
  ecid: string;
  ativacao: string;
  bateriaPct?: number;
  extra: Record<string, string>;
}

const blank = (p: Partial<DeviceInfo>): DeviceInfo => ({
  id: '',
  plataforma: 'ios',
  modo: 'normal',
  nome: '',
  modelo: '',
  productType: '',
  versao: '',
  build: '',
  serial: '',
  imei: '',
  ecid: '',
  ativacao: '',
  extra: {},
  ...p,
});

export async function toolsStatus() {
  const [idevice, restore, irecovery, adb, fastboot] = await Promise.all([
    available('idevice_id'),
    available('idevicerestore'),
    available('irecovery'),
    available('adb', 'adb'),
    available('fastboot', 'adb'),
  ]);
  return { idevice, restore, irecovery, adb, fastboot };
}

async function listIOS(): Promise<DeviceInfo[]> {
  const out: DeviceInfo[] = [];
  const ids = await run('idevice_id', ['-l']);
  if (ids.code === 0) {
    const udids = ids.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    for (const udid of [...new Set(udids)]) {
      const info = await run('ideviceinfo', ['-u', udid]);
      const kv = parseKV(info.stdout);
      const bat = parseKV((await run('ideviceinfo', ['-u', udid, '-q', 'com.apple.mobile.battery'])).stdout);
      const locked = /pair|trust|lockdown/i.test(info.stderr) && !kv.ProductType;
      out.push(
        blank({
          id: udid,
          plataforma: 'ios',
          modo: locked ? 'nao_autorizado' : 'normal',
          nome: kv.DeviceName || 'iPhone',
          productType: kv.ProductType || '',
          modelo: kv.ProductType || '',
          versao: kv.ProductVersion || '',
          build: kv.BuildVersion || '',
          serial: kv.SerialNumber || '',
          imei: kv.InternationalMobileEquipmentIdentity || '',
          ecid: kv.UniqueChipID ? '0x' + Number(kv.UniqueChipID).toString(16).toUpperCase() : '',
          ativacao: kv.ActivationState || '',
          bateriaPct: bat.BatteryCurrentCapacity ? Number(bat.BatteryCurrentCapacity) : undefined,
          extra: {
            Modelo: kv.ModelNumber ? kv.ModelNumber + (kv.RegionInfo || '') : '',
            'Cor (código)': kv.DeviceColor || '',
            'Wi-Fi MAC': kv.WiFiAddress || '',
            'Bluetooth MAC': kv.BluetoothAddress || '',
            'Baseband': kv.BasebandVersion || '',
            'IMEI 2': kv.InternationalMobileEquipmentIdentity2 || '',
            'Número': kv.PhoneNumber || '',
            'Carregando': bat.BatteryIsCharging || '',
          },
        }),
      );
    }
  }
  // Aparelhos em modo Recovery/DFU
  const rec = await run('irecovery', ['-q'], { timeout: 5000 });
  if (rec.code === 0 && rec.stdout.trim()) {
    const kv = parseKV(rec.stdout);
    const mode = (kv.MODE || '').toLowerCase();
    out.push(
      blank({
        id: kv.ECID || 'recovery',
        plataforma: 'ios',
        modo: mode.includes('dfu') ? 'dfu' : 'recovery',
        nome: mode.includes('dfu') ? 'Aparelho em modo DFU' : 'Aparelho em modo Recovery',
        productType: kv.PRODUCT || '',
        modelo: kv.PRODUCT || '',
        ecid: kv.ECID || '',
        serial: kv.SRNM || '',
        extra: { CPID: kv.CPID || '', BDID: kv.BDID || '', 'Modelo da placa': kv.MODEL || '' },
      }),
    );
  }
  return out;
}

async function adbProp(serial: string, prop: string) {
  return (await run('adb', ['-s', serial, 'shell', 'getprop', prop], { kind: 'adb' })).stdout.trim();
}

async function listAndroid(): Promise<DeviceInfo[]> {
  const out: DeviceInfo[] = [];
  const r = await run('adb', ['devices', '-l'], { kind: 'adb' });
  if (r.code === 0) {
    const lines = r.stdout.split(/\r?\n/).slice(1).map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      const [serial, state] = line.split(/\s+/);
      if (state === 'unauthorized') {
        out.push(blank({ id: serial, plataforma: 'android', modo: 'nao_autorizado', nome: 'Android (autorize a depuração USB)' }));
        continue;
      }
      if (state !== 'device') continue;
      const [fab, modelo, versao, build, sn] = await Promise.all([
        adbProp(serial, 'ro.product.manufacturer'),
        adbProp(serial, 'ro.product.model'),
        adbProp(serial, 'ro.build.version.release'),
        adbProp(serial, 'ro.build.display.id'),
        adbProp(serial, 'ro.serialno'),
      ]);
      const bat = parseKV((await run('adb', ['-s', serial, 'shell', 'dumpsys', 'battery'], { kind: 'adb' })).stdout);
      const healthMap: Record<string, string> = { '2': 'Boa', '3': 'Superaquecida', '4': 'Morta', '5': 'Sobretensão', '7': 'Fria' };
      out.push(
        blank({
          id: serial,
          plataforma: 'android',
          modo: 'adb',
          nome: `${fab} ${modelo}`.trim(),
          modelo,
          versao: `Android ${versao}`,
          build,
          serial: sn || serial,
          bateriaPct: bat.level ? Number(bat.level) : undefined,
          extra: {
            Fabricante: fab,
            'Saúde da bateria': healthMap[bat.health] || bat.health || '',
            'Temperatura bateria': bat.temperature ? `${Number(bat.temperature) / 10} °C` : '',
            'Tensão': bat.voltage ? `${bat.voltage} mV` : '',
            Patch: await adbProp(serial, 'ro.build.version.security_patch'),
          },
        }),
      );
    }
  }
  const fb = await run('fastboot', ['devices'], { kind: 'adb', timeout: 5000 });
  if (fb.code === 0)
    for (const line of fb.stdout.split(/\r?\n/).filter((l) => l.trim())) {
      const [serial] = line.trim().split(/\s+/);
      out.push(blank({ id: serial, plataforma: 'android', modo: 'fastboot', nome: 'Android em modo Fastboot', serial }));
    }
  return out;
}

export async function listDevices() {
  const [ios, android] = await Promise.all([listIOS().catch(() => []), listAndroid().catch(() => [])]);
  return [...ios, ...android];
}

/** Lê dados de saúde da bateria do iPhone (ciclos e capacidade). */
export async function iosBattery(udid: string) {
  for (const entry of ['AppleSmartBattery', 'AppleARMPMUCharger']) {
    const r = await run('idevicediagnostics', ['-u', udid, 'ioregentry', entry]);
    if (r.code !== 0 || !r.stdout.includes('<key>')) continue;
    const v = plistInts(r.stdout);
    const design = v.DesignCapacity || 0;
    const max = v.AppleRawMaxCapacity || v.NominalChargeCapacity || v.MaxCapacity || 0;
    return {
      ciclos: v.CycleCount ?? null,
      capacidadeProjeto: design || null,
      capacidadeAtual: max || null,
      saudePct: design && max ? Math.min(100, Math.round((max / design) * 100)) : null,
      temperatura: v.Temperature ? v.Temperature / 100 : null,
    };
  }
  return null;
}

/** Copia os relatórios de pane (panic-full) do iPhone para análise. */
export async function iosPanics(udid: string) {
  const dir = tmpDir('celltech-crash-');
  await run('idevicecrashreport', ['-u', udid, '-k', '-e', dir], { timeout: 120000 });
  const files: { nome: string; data: number; conteudo: string }[] = [];
  const walk = (d: string) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (/panic/i.test(f.name)) {
        const st = fs.statSync(p);
        files.push({ nome: f.name, data: st.mtimeMs, conteudo: fs.readFileSync(p, 'utf8').slice(0, 200000) });
      }
    }
  };
  try {
    walk(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return files.sort((a, b) => b.data - a.data).slice(0, 15);
}

export async function enterRecovery(udid: string) {
  return run('ideviceenterrecovery', [udid], { timeout: 30000 });
}

export async function exitRecovery() {
  return run('irecovery', ['-n'], { timeout: 30000 });
}

export async function androidReboot(serial: string, mode: '' | 'recovery' | 'bootloader') {
  return run('adb', ['-s', serial, 'reboot', ...(mode ? [mode] : [])], { kind: 'adb' });
}

let restoreProc: ChildProcess | null = null;

export function restore(
  opts: { ipsw: string; erase: boolean; ecid?: string; udid?: string },
  onLog: (line: string, progress?: number) => void,
): Promise<{ ok: boolean; code: number }> {
  return new Promise((resolve) => {
    if (restoreProc) return resolve({ ok: false, code: -2 });
    const args: string[] = [];
    if (opts.erase) args.push('-e');
    if (opts.udid) args.push('-u', opts.udid);
    else if (opts.ecid) args.push('-i', opts.ecid);
    args.push('-y', opts.ipsw);
    onLog(`> idevicerestore ${args.join(' ')}`);
    const p = spawnTool('idevicerestore', args);
    restoreProc = p;
    const handle = (buf: Buffer) => {
      for (const raw of buf.toString().split(/\r|\n/)) {
        const line = raw.trim();
        if (!line) continue;
        const m = line.match(/(\d{1,3}(?:\.\d+)?)%/);
        onLog(line, m ? Number(m[1]) : undefined);
      }
    };
    p.stdout?.on('data', handle);
    p.stderr?.on('data', handle);
    p.on('error', (e) => {
      onLog(`Erro ao iniciar idevicerestore: ${e.message}`);
      restoreProc = null;
      resolve({ ok: false, code: 127 });
    });
    p.on('close', (code) => {
      restoreProc = null;
      onLog(code === 0 ? '✔ Restauração concluída com sucesso.' : `✖ Restauração finalizada com código ${code}.`);
      resolve({ ok: code === 0, code: code ?? 1 });
    });
  });
}

export function cancelRestore() {
  if (restoreProc) {
    restoreProc.kill();
    restoreProc = null;
    return true;
  }
  return false;
}
