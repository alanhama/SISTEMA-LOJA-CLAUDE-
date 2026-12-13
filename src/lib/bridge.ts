/**
 * Ponte entre a interface e o processo principal do Electron.
 * No navegador (modo demonstração/web) as funções caem em alternativas seguras.
 */

export interface EventoLog {
  nivel: 'info' | 'aviso' | 'erro';
  cat: string;
  msg: string;
  dados?: Record<string, unknown>;
}

export interface EstadoAtualizacao {
  fase: 'indisponivel' | 'ocioso' | 'verificando' | 'atualizado' | 'disponivel' | 'baixando' | 'pronto' | 'instalando' | 'erro';
  versaoAtual: string;
  nova?: { versao: string; notas: string; data?: string };
  progresso?: { porcento: number; mbps: number; baixadoMB: number; totalMB: number };
  erro?: string;
  ultimaVerificacao?: string;
}

/** Erro ou problema relatado (o processo principal completa data, limpa dados pessoais e agrupa). */
export interface OcorrenciaEntrada {
  tipo: 'erro' | 'relato';
  origem?: 'interface' | 'usuario' | 'assistente';
  mensagem: string;
  pilha?: string;
  tela?: string;
  trilha?: string[];
  titulo?: string;
  descricao?: string;
  passos?: string;
  gravidade?: 'baixa' | 'media' | 'alta';
}

export interface GrupoRelatorio {
  codigo: string;
  tipo: 'erro' | 'relato';
  titulo: string;
  origem: string;
  tela?: string;
  vezes: number;
  ultima: string;
  enviado: boolean;
  issue?: number;
}

export interface EstadoRelatorios {
  configurado: boolean;
  repo?: string;
  ativo: boolean;
  pendentes: number;
  ultimoEnvio?: string;
  ultimaFalha?: string;
  pastaLogs: string;
  grupos: GrupoRelatorio[];
}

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

export interface FirmwareInfo {
  identifier: string;
  version: string;
  buildid: string;
  url: string;
  filesize: number;
  sha1sum?: string;
  signed: boolean;
  releasedate?: string;
}

export interface LocalFirmware extends Partial<FirmwareInfo> {
  arquivo: string;
  nome: string;
  tamanho: number;
}

export interface DownloadProgress {
  key: string;
  identifier: string;
  version: string;
  buildid: string;
  received: number;
  total: number;
  status: 'baixando' | 'verificando' | 'concluido' | 'erro' | 'cancelado';
  erro?: string;
  arquivo?: string;
}

export interface SystemPrinter {
  name: string;
  displayName: string;
  isDefault: boolean;
  description?: string;
}

export interface BatteryHealth {
  ciclos: number | null;
  capacidadeProjeto: number | null;
  capacidadeAtual: number | null;
  saudePct: number | null;
  temperatura: number | null;
}

export interface PrintJob {
  html: string;
  deviceName?: string;
  silent?: boolean;
  copies?: number;
  widthMm: number;
  heightMm?: number;
  landscape?: boolean;
}

/** Dispositivo USB identificado pelo monitor do app desktop. */
export interface DispositivoVisto {
  id: string;
  vid: string;
  pid: string;
  nome: string;
  classe?: string;
  driverOk?: boolean;
  ident: { tipo: 'impressora' | 'iphone' | 'android' | 'outro'; fabricante: string; titulo: string; modo?: 'normal' | 'dfu' | 'recovery' | 'edl' | 'download'; urlDriver?: string; rotuloDriver?: string };
  driverIncluido?: { id: string; nome: string };
}
export type EventoDispositivo =
  | { tipo: 'conectado'; dispositivo: DispositivoVisto }
  | { tipo: 'desconectado'; dispositivo: DispositivoVisto }
  | { tipo: 'impressora-sistema'; nome: string };
export type ResultadoDriver = { ok: boolean; erro?: string; reiniciar?: boolean; simulado?: boolean };

interface CelltechAPI {
  isDesktop: true;
  assistenteInicial?: boolean;
  db: {
    load(): Promise<string | null>;
    save(json: string): Promise<boolean>;
    saveSync(json: string): boolean;
    exportBackup(json: string): Promise<string | null>;
    importBackup(): Promise<string | null>;
  };
  app: {
    info(): Promise<{ version: string; platform: string; hostname: string; userData: string }>;
    openPath(which: 'dados' | 'backups' | 'firmwares'): Promise<string>;
    openExternal(url: string): Promise<void>;
    zoom?(f: number): void;
  };
  printers: {
    list(): Promise<SystemPrinter[]>;
    print(job: PrintJob): Promise<{ ok: boolean; erro?: string }>;
    pdf(job: PrintJob & { nome: string }): Promise<string | null>;
  };
  devices: {
    setTools(p: { libimobiledevice: string; adb: string }): Promise<boolean>;
    toolsStatus(): Promise<{ idevice: boolean; restore: boolean; irecovery: boolean; adb: boolean; fastboot: boolean }>;
    list(): Promise<DeviceInfo[]>;
    battery(udid: string): Promise<BatteryHealth | null>;
    panics(udid: string): Promise<{ nome: string; data: number; conteudo: string }[]>;
    enterRecovery(udid: string): Promise<{ code: number; stdout: string; stderr: string }>;
    exitRecovery(): Promise<{ code: number; stdout: string; stderr: string }>;
    androidReboot(serial: string, mode: '' | 'recovery' | 'bootloader'): Promise<unknown>;
    restore(opts: { ipsw: string; erase: boolean; ecid?: string; udid?: string }): Promise<{ ok: boolean; code: number }>;
    cancelRestore(): Promise<boolean>;
    pickIpsw(): Promise<string | null>;
    onLog(cb: (d: { line: string; progress?: number }) => void): () => void;
  };
  secrets: {
    get(key: string): Promise<string>;
    set(key: string, value: string): Promise<boolean>;
    encrypted(): Promise<boolean>;
  };
  ai: {
    fetch(req: { id: string; url: string; method?: string; headers?: Record<string, string>; body?: string; bodyBase64?: string }): Promise<{ status?: number; statusText?: string; headers?: Record<string, string>; error?: string }>;
    abort(id: string): Promise<boolean>;
    onData(cb: (m: { id: string; chunk?: string; done?: boolean; error?: string }) => void): () => void;
  };
  /** "Entrar com a conta" (OAuth oficial); versões antigas do app não têm */
  oauth?: {
    openrouter(): Promise<{ ok: boolean; erro?: string }>;
  };
  diagnostico: {
    resumo(r: Record<string, unknown>): Promise<boolean>;
    log(eventos: EventoLog[]): Promise<boolean>;
    enviarAgora(): Promise<{ ok: boolean; arquivos: number; erro?: string }>;
    estado(): Promise<{ instalacao: string; ultimoEnvio?: string; ultimaFalha?: string; pasta: string | null }>;
  };
  atualizacao: {
    estado(): Promise<EstadoAtualizacao>;
    verificar(): Promise<boolean>;
    baixar(): Promise<boolean>;
    instalar(): Promise<boolean>;
    onEvento(cb: (e: EstadoAtualizacao) => void): () => void;
  };
  relatorios: {
    registrar(o: OcorrenciaEntrada): Promise<string | null>;
    estado(): Promise<EstadoRelatorios>;
    enviarAgora(): Promise<{ ok: boolean; enviados: number; erro?: string }>;
    ativo(v: boolean): Promise<boolean>;
    abrirPasta(): Promise<string>;
  };
  dispositivos: {
    iniciar(): Promise<DispositivoVisto[]>;
    listar(): Promise<DispositivoVisto[]>;
    drivers(): Promise<{ pasta: string; drivers: { id: string; nome: string; vids: string[]; inf: string }[]; plataforma: string; simulado: boolean }>;
    instalarDriver(id: string): Promise<ResultadoDriver>;
    instalarTodos(): Promise<ResultadoDriver>;
    procurarWindows(): Promise<ResultadoDriver>;
    abrirDownload(url: string): Promise<void>;
    onEvento(cb: (ev: EventoDispositivo) => void): () => void;
  };
  /** notas fiscais — o processo principal guarda as credenciais e fala com o emissor */
  fiscal?: import('./fiscal').FiscalAPI;
  firmware: {
    devices(): Promise<{ identifier: string; name: string }[]>;
    list(identifier: string): Promise<FirmwareInfo[]>;
    local(): Promise<LocalFirmware[]>;
    remove(file: string): Promise<void>;
    download(fw: FirmwareInfo): Promise<boolean>;
    cancel(key: string): Promise<void>;
    onProgress(cb: (p: DownloadProgress) => void): () => void;
  };
}

declare global {
  interface Window {
    celltech?: CelltechAPI;
  }
}

export const desktop = (): CelltechAPI | undefined => window.celltech;
export const isDesktop = () => !!window.celltech?.isDesktop;

const IPSW_API = 'https://api.ipsw.me/v4';

/** Consulta de firmwares que também funciona no navegador (a API do ipsw.me permite CORS). */
export const fw = {
  async devices(): Promise<{ identifier: string; name: string }[]> {
    const d = desktop();
    if (d) return d.firmware.devices();
    const r = await fetch(`${IPSW_API}/devices`);
    const all = (await r.json()) as { identifier: string; name: string }[];
    return all.filter((x) => /^(iPhone|iPad|iPod)/.test(x.identifier));
  },
  async list(identifier: string): Promise<FirmwareInfo[]> {
    const d = desktop();
    if (d) return d.firmware.list(identifier);
    const r = await fetch(`${IPSW_API}/device/${encodeURIComponent(identifier)}?type=ipsw`);
    const j = (await r.json()) as { firmwares: FirmwareInfo[] };
    return (j.firmwares || []).map((f) => ({ ...f, identifier }));
  },
};

export const openExternal = (url: string) => {
  const d = desktop();
  if (d) d.app.openExternal(url);
  else window.open(url, '_blank', 'noopener');
};
