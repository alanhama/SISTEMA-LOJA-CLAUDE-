/**
 * Identificação de dispositivos USB (impressoras e aparelhos) e de qual driver eles precisam.
 * Sem dependências do Electron: usado pelo monitor do processo principal e pelos testes unitários.
 */

export type TipoDispositivo = 'impressora' | 'iphone' | 'android' | 'outro';
export type ModoAparelho = 'normal' | 'dfu' | 'recovery' | 'edl' | 'download';

export interface DispositivoUSB {
  /** identificador estável enquanto conectado (InstanceId no Windows, caminho no Linux) */
  id: string;
  vid: string; // 4 dígitos hexa, minúsculos
  pid: string;
  nome: string; // nome informado pelo sistema
  classe?: string; // classe do Windows (Printer, WPD, USB...) ou classe USB
  /** false = o sistema não tem driver funcionando para ele; undefined = não dá para saber */
  driverOk?: boolean;
}

export interface Identificacao {
  tipo: TipoDispositivo;
  fabricante: string;
  titulo: string;
  modo?: ModoAparelho;
  /** onde baixar o driver oficial (página do fabricante ou busca) */
  urlDriver?: string;
  rotuloDriver?: string;
}

const FABRICANTES: Record<string, { nome: string; tipo: TipoDispositivo }> = {
  // impressoras
  '04b8': { nome: 'Epson', tipo: 'impressora' },
  '0a5f': { nome: 'Zebra', tipo: 'impressora' },
  '04f9': { nome: 'Brother', tipo: 'impressora' },
  '03f0': { nome: 'HP', tipo: 'impressora' },
  '04a9': { nome: 'Canon', tipo: 'impressora' },
  '0b1b': { nome: 'Bematech', tipo: 'impressora' },
  '1664': { nome: 'Argox', tipo: 'impressora' },
  // celulares
  '05ac': { nome: 'Apple', tipo: 'iphone' },
  '04e8': { nome: 'Samsung', tipo: 'android' },
  '22b8': { nome: 'Motorola', tipo: 'android' },
  '2717': { nome: 'Xiaomi', tipo: 'android' },
  '18d1': { nome: 'Google', tipo: 'android' },
  '1004': { nome: 'LG', tipo: 'android' },
  '12d1': { nome: 'Huawei', tipo: 'android' },
  '05c6': { nome: 'Qualcomm', tipo: 'android' },
  '0e8d': { nome: 'MediaTek', tipo: 'android' },
};

const busca = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

/**
 * Modelos comuns em lojas de celular: nome amigável e onde está o driver oficial.
 * O nome vem do Windows (ex.: "EPSON TM-T20X Receipt", "EPSON L3250 Series", "ELGIN L42PRO FULL").
 */
const MODELOS: { re: RegExp; fabricante: string; modelo: string; uso: string; driver: string }[] = [
  { re: /tm-?t20\s?x/i, fabricante: 'Epson', modelo: 'TM-T20X', uso: 'cupom / OS (térmica 80 mm)', driver: busca('Epson TM-T20X Advanced Printer Driver APD download site:epson.com.br OR site:download.epson-biz.com') },
  { re: /tm-?t20/i, fabricante: 'Epson', modelo: 'TM-T20', uso: 'cupom / OS (térmica 80 mm)', driver: busca('Epson TM-T20 Advanced Printer Driver APD download site:download.epson-biz.com') },
  { re: /\bl3250\b/i, fabricante: 'Epson', modelo: 'L3250', uso: 'garantia / OS em folha A4', driver: busca('Epson L3250 driver download site:epson.com.br') },
  { re: /\bl3\d{3}\b/i, fabricante: 'Epson', modelo: 'EcoTank', uso: 'folha A4', driver: busca('Epson EcoTank driver download site:epson.com.br') },
  { re: /l42\s?-?pro/i, fabricante: 'Elgin', modelo: 'L42 Pro', uso: 'etiquetas (adesivo do aparelho)', driver: busca('Elgin L42 Pro Full driver download site:elgin.com.br') },
  { re: /\bl42\b/i, fabricante: 'Elgin', modelo: 'L42', uso: 'etiquetas', driver: busca('Elgin L42 driver download site:elgin.com.br') },
  { re: /elgin\s?i\d/i, fabricante: 'Elgin', modelo: 'i9 / i8', uso: 'cupom (térmica)', driver: busca('Elgin i9 driver download site:elgin.com.br') },
];

/** Modelo conhecido pelo nome (para mostrar "Epson TM-T20X — cupom / OS" e o driver oficial). */
export function modeloConhecido(nome: string) {
  return MODELOS.find((m) => m.re.test(nome || '')) || null;
}

const hex4 = (v: string | number) => (typeof v === 'number' ? v.toString(16) : v.replace(/^0x/i, '')).toLowerCase().padStart(4, '0').slice(-4);

/** Identifica o dispositivo pelo fabricante (VID), modelo (PID) e classe informada pelo sistema. */
export function identificar(d: Pick<DispositivoUSB, 'vid' | 'pid' | 'nome' | 'classe'>): Identificacao {
  const vid = hex4(d.vid);
  const pid = hex4(d.pid);
  const f = FABRICANTES[vid];
  const classe = (d.classe || '').toLowerCase();
  const nome = (d.nome || '').trim();

  if (vid === '05ac') {
    // Apple: DFU 0x1227, Recovery 0x1281; iPhone/iPad/iPod em uso normal na faixa 0x1290–0x12af
    const n = parseInt(pid, 16);
    const modo: ModoAparelho | undefined = pid === '1227' ? 'dfu' : pid === '1281' ? 'recovery' : n >= 0x1290 && n <= 0x12af ? 'normal' : undefined;
    if (modo)
      return {
        tipo: 'iphone',
        fabricante: 'Apple',
        modo,
        titulo: modo === 'dfu' ? 'iPhone em modo DFU' : modo === 'recovery' ? 'iPhone em modo Recovery' : 'iPhone / iPad conectado',
        urlDriver: 'https://apps.microsoft.com/search?query=Apple%20Devices',
        rotuloDriver: 'Instalar "Apple Devices" (drivers do iPhone)',
      };
  }
  if (vid === '05c6' && pid === '9008')
    return { tipo: 'android', fabricante: 'Qualcomm', modo: 'edl', titulo: 'Aparelho em modo EDL (Qualcomm 9008)', urlDriver: busca('Qualcomm HS-USB QDLoader 9008 driver'), rotuloDriver: 'Baixar driver QDLoader 9008' };
  if (vid === '0e8d' && (pid === '0003' || pid === '2000'))
    return { tipo: 'android', fabricante: 'MediaTek', modo: 'download', titulo: 'Aparelho MediaTek em modo download', urlDriver: busca('MediaTek preloader USB VCOM driver'), rotuloDriver: 'Baixar driver MediaTek VCOM' };

  const conhecido = modeloConhecido(nome);
  const ehImpressora = !!conhecido || f?.tipo === 'impressora' || classe === 'printer' || classe === '07' || /printer|impressora|thermal|t[eé]rmica|label|etiqueta|elgin/i.test(nome);
  if (conhecido) return { tipo: 'impressora', fabricante: conhecido.fabricante, titulo: `Impressora ${conhecido.fabricante} ${conhecido.modelo} — ${conhecido.uso}`, urlDriver: conhecido.driver, rotuloDriver: `Baixar driver oficial ${conhecido.fabricante} ${conhecido.modelo}` };
  if (ehImpressora) {
    const fab = f?.nome || nome.split(/\s+/)[0] || 'Impressora';
    return { tipo: 'impressora', fabricante: fab, titulo: `Impressora ${nome || fab}`.replace(/^Impressora Impressora/i, 'Impressora'), urlDriver: busca(`driver ${nome || fab} windows download`), rotuloDriver: `Baixar driver ${fab}` };
  }
  if (f?.tipo === 'android' || classe === 'androidusbdeviceclass' || /android|adb interface/i.test(nome)) {
    const fab = f?.nome || 'Android';
    const url = fab === 'Samsung' ? 'https://developer.samsung.com/android-usb-driver' : 'https://developer.android.com/studio/run/win-usb';
    return { tipo: 'android', fabricante: fab, modo: 'normal', titulo: `Celular ${fab} conectado`, urlDriver: url, rotuloDriver: `Driver USB ${fab === 'Samsung' ? 'Samsung' : 'Android (Google)'}` };
  }
  return { tipo: 'outro', fabricante: f?.nome || '', titulo: nome || 'Dispositivo USB' };
}

/** Lê a saída JSON de `Get-PnpDevice -PresentOnly ... | ConvertTo-Json` (Windows). */
export function lerPnpWindows(json: string): DispositivoUSB[] {
  if (!json.trim()) return [];
  let dados: unknown;
  try {
    dados = JSON.parse(json);
  } catch {
    return [];
  }
  const lista = (Array.isArray(dados) ? dados : [dados]) as { InstanceId?: string; FriendlyName?: string; Class?: string; Status?: string; Problem?: number | string }[];
  const out: DispositivoUSB[] = [];
  for (const x of lista) {
    const m = /VID_([0-9A-F]{4})&PID_([0-9A-F]{4})/i.exec(x.InstanceId || '');
    if (!m) continue;
    const problema = typeof x.Problem === 'number' ? x.Problem : String(x.Problem || '').replace(/^CM_PROB_/i, '');
    const semProblema = problema === 0 || problema === '' || problema === 'NONE';
    out.push({
      id: x.InstanceId!,
      vid: m[1].toLowerCase(),
      pid: m[2].toLowerCase(),
      nome: x.FriendlyName || '',
      classe: x.Class || '',
      driverOk: x.Status === 'OK' && semProblema,
    });
  }
  return out;
}

/** Lê dispositivos do sysfs do Linux (/sys/bus/usb/devices/<porta>/{idVendor,idProduct,product,manufacturer}). */
export function lerSysfsLinux(entradas: { caminho: string; idVendor?: string; idProduct?: string; product?: string; manufacturer?: string; interfaceClass?: string; temDriver?: boolean }[]): DispositivoUSB[] {
  return entradas
    .filter((e) => e.idVendor && e.idProduct && e.idVendor.trim() !== '1d6b') // ignora hubs raiz do kernel
    .map((e) => ({
      id: e.caminho,
      vid: hex4(e.idVendor!.trim()),
      pid: hex4(e.idProduct!.trim()),
      nome: [e.manufacturer, e.product].filter(Boolean).join(' ').trim(),
      classe: e.interfaceClass?.trim(),
      driverOk: e.temDriver,
    }));
}

/** Lê a saída de `system_profiler SPUSBDataType -json` (macOS). */
export function lerSystemProfiler(json: string): DispositivoUSB[] {
  let dados: { SPUSBDataType?: unknown[] };
  try {
    dados = JSON.parse(json);
  } catch {
    return [];
  }
  const out: DispositivoUSB[] = [];
  const visitar = (no: Record<string, unknown>) => {
    const vid = typeof no.vendor_id === 'string' ? /0x([0-9a-f]{4})/i.exec(no.vendor_id)?.[1] : undefined;
    const pid = typeof no.product_id === 'string' ? /0x([0-9a-f]{4})/i.exec(no.product_id)?.[1] : undefined;
    if (vid && pid) out.push({ id: `${no.location_id || ''}-${vid}-${pid}`, vid: vid.toLowerCase(), pid: pid.toLowerCase(), nome: String(no._name || '') });
    for (const filho of (no._items as Record<string, unknown>[] | undefined) || []) visitar(filho);
  };
  for (const raiz of (dados.SPUSBDataType as Record<string, unknown>[] | undefined) || []) visitar(raiz);
  return out;
}

/** Drivers incluídos no instalador (resources/drivers/drivers.json). */
export interface DriverIncluido {
  id: string;
  nome: string;
  vids: string[];
  pids?: string[];
  /** caminho do .inf relativo à pasta de drivers */
  inf: string;
}

export function driverPara(d: Pick<DispositivoUSB, 'vid' | 'pid'>, drivers: DriverIncluido[]) {
  const vid = hex4(d.vid);
  const pid = hex4(d.pid);
  return drivers.find((x) => x.vids.map(hex4).includes(vid) && (!x.pids?.length || x.pids.map(hex4).includes(pid)));
}
