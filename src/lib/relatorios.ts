import { desktop, type EstadoRelatorios, type GrupoRelatorio, type OcorrenciaEntrada } from './bridge';

/**
 * Captura de erros da interface e relatos de problemas para o desenvolvedor.
 * No app desktop tudo vai para o processo principal (log local + envio ao GitHub);
 * na versão web fica só neste navegador (últimos 50), para consulta em Configurações.
 */

const trilha: string[] = [];
const recentes = new Map<string, number>();
const LS = 'ct-relatorios-web';

const telaAtual = () => (window.location.hash.replace(/^#/, '') || '/').split('?')[0];

/** Anota a navegação/ação para contar "o que aconteceu antes" do erro. */
export function anotar(evento: string) {
  trilha.push(`${new Date().toLocaleTimeString('pt-BR')} ${evento}`);
  if (trilha.length > 20) trilha.shift();
}

function lerWeb(): GrupoRelatorio[] {
  try {
    return JSON.parse(localStorage.getItem(LS) || '[]');
  } catch {
    return [];
  }
}

function gravarWeb(o: OcorrenciaEntrada) {
  try {
    const lista = lerWeb();
    const titulo = (o.titulo || o.mensagem).split('\n')[0].slice(0, 160);
    const g = lista.find((x) => x.titulo === titulo && x.tipo === o.tipo);
    if (g) {
      g.vezes++;
      g.ultima = new Date().toISOString();
    } else lista.unshift({ codigo: '', tipo: o.tipo, titulo, origem: o.origem || 'interface', tela: o.tela, vezes: 1, ultima: new Date().toISOString(), enviado: false });
    localStorage.setItem(LS, JSON.stringify(lista.slice(0, 50)));
  } catch {
    /* armazenamento indisponível */
  }
}

async function enviar(o: OcorrenciaEntrada): Promise<string | null> {
  const d = desktop();
  if (d) return d.relatorios.registrar(o).catch(() => null);
  gravarWeb(o);
  return null;
}

/** Registra uma falha do programa (deduplica rajadas da mesma mensagem). */
export function registrarErro(err: unknown, extra: Partial<OcorrenciaEntrada> = {}) {
  const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : JSON.stringify(err));
  const mensagem = `${e.name && e.name !== 'Error' ? e.name + ': ' : ''}${e.message || String(err)}`;
  const agora = Date.now();
  if (agora - (recentes.get(mensagem) || 0) < 3000) return Promise.resolve(null);
  recentes.set(mensagem, agora);
  return enviar({ tipo: 'erro', mensagem, pilha: e.stack, tela: telaAtual(), trilha: [...trilha], ...extra });
}

/** Problema descrito por uma pessoa (ou pelo assistente de IA). */
export function relatarProblema(r: { titulo: string; descricao: string; passos?: string; gravidade?: 'baixa' | 'media' | 'alta'; origem?: 'usuario' | 'assistente' }) {
  return enviar({ tipo: 'relato', origem: r.origem || 'usuario', mensagem: r.titulo, titulo: r.titulo, descricao: r.descricao, passos: r.passos, gravidade: r.gravidade, tela: telaAtual(), trilha: [...trilha] });
}

/** Situação dos relatórios (desktop: fila e envio; web: lista local). */
export async function estadoRelatorios(): Promise<EstadoRelatorios> {
  const d = desktop();
  if (d) return d.relatorios.estado();
  return { configurado: false, ativo: false, pendentes: 0, pastaLogs: '', grupos: lerWeb() };
}

let instalado = false;

/** Captura erros não tratados da interface (chamado uma vez ao iniciar). */
export function instalarCapturaErros() {
  if (instalado) return;
  instalado = true;
  instalarObservadores();
  window.addEventListener('error', (ev) => {
    // erros de carregamento de imagem etc. não têm "error"
    if (!ev.error && !ev.message) return;
    void registrarErro(ev.error || new Error(ev.message), ev.filename ? { pilha: (ev.error as Error | undefined)?.stack || `at ${ev.filename}:${ev.lineno}:${ev.colno}` } : {});
  });
  window.addEventListener('unhandledrejection', (ev) => {
    const r = ev.reason;
    void registrarErro(r instanceof Error ? r : new Error(`Promessa rejeitada: ${typeof r === 'string' ? r : JSON.stringify(r)}`));
  });
  // cliques em botões entram na trilha (só o rótulo curto, nunca conteúdo digitado)
  document.addEventListener(
    'click',
    (ev) => {
      const b = (ev.target as HTMLElement | null)?.closest?.('button, [role="tab"], a');
      if (!b) return;
      const rotulo = (b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent || '').replace(/\s+/g, ' ').trim();
      if (rotulo && rotulo.length <= 40) anotar(`clique: ${rotulo}`);
    },
    { capture: true, passive: true },
  );
}

/* ------------------------- Registro de atividade da tela ------------------------- */

type NivelLog = 'info' | 'aviso' | 'erro';
const filaLog: { nivel: NivelLog; cat: string; msg: string; dados?: Record<string, unknown> }[] = [];
let timerLog: ReturnType<typeof setTimeout> | null = null;

/** Evento para o registro de atividade do app desktop (enviado em lotes; na web é ignorado). */
export function logTela(nivel: NivelLog, cat: string, msg: string, dados?: Record<string, unknown>) {
  const d = desktop();
  if (!d) return;
  filaLog.push({ nivel, cat, msg: String(msg).slice(0, 800), dados });
  if (filaLog.length > 200) filaLog.splice(0, filaLog.length - 200);
  timerLog ??= setTimeout(() => {
    timerLog = null;
    void d.diagnostico.log(filaLog.splice(0, 50)).catch(() => undefined);
  }, 2000);
}

/** Envia já o que está esperando no lote (antes de um envio manual de diagnóstico). */
export async function descarregarLogTela() {
  const d = desktop();
  if (!d) return;
  if (timerLog) clearTimeout(timerLog);
  timerLog = null;
  while (filaLog.length) await d.diagnostico.log(filaLog.splice(0, 50)).catch(() => undefined);
}

/** Avisos e erros do console e travadas de tela (tarefas longas) vão para o registro. */
function instalarObservadores() {
  for (const nivel of ['warn', 'error'] as const) {
    const original = console[nivel].bind(console);
    let dentro = false;
    console[nivel] = (...args: unknown[]) => {
      original(...args);
      if (dentro) return;
      dentro = true;
      try {
        const msg = args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })())).join(' ');
        logTela(nivel === 'error' ? 'erro' : 'aviso', 'console', msg.slice(0, 600), { tela: telaAtual() });
      } finally {
        dentro = false;
      }
    };
  }
  // tarefas longas = momentos em que a tela "engasga"; resumo por tela a cada minuto
  const lentidao = new Map<string, { vezes: number; maxMs: number; totalMs: number }>();
  try {
    new PerformanceObserver((lista) => {
      for (const e of lista.getEntries()) {
        if (e.duration < 150) continue;
        const t = telaAtual();
        const x = lentidao.get(t) || { vezes: 0, maxMs: 0, totalMs: 0 };
        x.vezes++;
        x.maxMs = Math.max(x.maxMs, Math.round(e.duration));
        x.totalMs += Math.round(e.duration);
        lentidao.set(t, x);
      }
    }).observe({ type: 'longtask', buffered: true });
  } catch {
    /* navegador sem suporte */
  }
  setInterval(() => {
    for (const [tela, x] of lentidao) logTela(x.maxMs > 1000 ? 'aviso' : 'info', 'lentidao', `Tela ${tela} engasgou ${x.vezes}× (máx. ${x.maxMs} ms)`, { tela, ...x, nucleos: navigator.hardwareConcurrency, efeitosLeves: document.documentElement.classList.contains('fx-leve') });
    lentidao.clear();
  }, 60_000);
}

/** Retrato da configuração do app para o diagnóstico (sem clientes, senhas, chaves ou logo). */
export function resumoParaDiagnostico(s: {
  settings: import('./types').Settings;
  usuarios: import('./types').Usuario[];
  clientes: unknown[];
  produtos: unknown[];
  vendas: unknown[];
  ordens: { status: string }[];
  lancamentos: unknown[];
  impressoras: import('./types').Impressora[];
}) {
  const st = s.settings;
  const porStatus: Record<string, number> = {};
  for (const o of s.ordens) porStatus[o.status] = (porStatus[o.status] || 0) + 1;
  const porPerfil: Record<string, number> = {};
  for (const u of s.usuarios) porPerfil[u.role] = (porPerfil[u.role] || 0) + 1;
  let host = '';
  try {
    host = new URL(st.ia.baseUrl).host;
  } catch {
    /* sem URL */
  }
  return {
    loja: { nome: st.loja.nome, cidade: st.loja.cidade, uf: st.loja.uf },
    visual: { tema: st.tema, efeitos: st.efeitos || 'auto', cor: st.corPrimaria, temLogo: !!st.logo, efeitosLevesAtivos: document.documentElement.classList.contains('fx-leve') },
    os: { prazoPadraoDias: st.os.prazoPadraoDias, vias: st.os.vias, itensChecklist: st.os.checklist.length, imprimirSenha: st.os.imprimirSenha },
    garantia: { diasServico: st.garantia.diasServico, diasAparelhoNovo: st.garantia.diasAparelhoNovo, diasSeminovo: st.garantia.diasSeminovo, diasAcessorio: st.garantia.diasAcessorio },
    pdv: st.pdv,
    ia: { ativo: st.ia.ativo, provedor: st.ia.provedor, protocolo: st.ia.protocolo, servidor: host, modelo: st.ia.modelo, esforco: st.ia.esforco, maxTokens: st.ia.maxTokens, permitirAcoes: st.ia.permitirAcoes, confirmarAcoes: st.ia.confirmarAcoes, anonimizar: st.ia.anonimizar, recursos: st.ia.recursos },
    ferramentas: { libimobiledevice: !!st.ferramentas.libimobiledevicePath, adb: !!st.ferramentas.adbPath },
    avisosDispositivos: st.avisosDispositivos !== false,
    firmware: { autoDownload: st.firmware.autoDownload, modelosMonitorados: st.firmware.modelosMonitorados.length },
    licenca: { ativada: !!st.licenca.chave, instaladoEm: st.licenca.instaladoEm },
    usuarios: porPerfil,
    registros: { clientes: s.clientes.length, produtos: s.produtos.length, vendas: s.vendas.length, ordens: s.ordens.length, lancamentos: s.lancamentos.length, ordensPorStatus: porStatus },
    impressoras: s.impressoras.map((i) => ({ apelido: i.apelido, tipo: i.tipo, larguraMm: i.larguraMm, alturaMm: i.alturaMm, documentos: i.documentos, impressoraDoSistema: i.deviceName || '(diálogo)', silenciosa: i.silenciosa, copias: i.copias, ativa: i.ativa })),
    tela: { largura: window.innerWidth, altura: window.innerHeight, escala: window.devicePixelRatio, nucleos: navigator.hardwareConcurrency, memoriaGB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory },
  };
}
