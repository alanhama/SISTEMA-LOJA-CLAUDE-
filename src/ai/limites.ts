import { create } from 'zustand';
import type { ProvedorIA } from '../lib/types';
import { PROVEDORES } from './providers';

/**
 * Limite de uso de cada conta conectada. Os provedores informam o limite nos cabeçalhos de cada resposta
 * (pedidos e tokens por minuto/dia); OpenRouter e DeepSeek também informam crédito e saldo da conta.
 * Fica guardado só neste computador (não vai para o banco nem para os backups).
 */

export interface JanelaLimite {
  id: string;
  nome: string;
  limite: number;
  restante: number;
  /** quando o limite renova (ISO) */
  renova?: string;
}

export interface LimiteConta {
  janelas: JanelaLimite[];
  /** crédito da conta (OpenRouter): usado e limite em dólares; limite null = sem limite */
  credito?: { usado: number; limite: number | null; gratis?: boolean; rotulo?: string };
  /** saldo pré-pago (DeepSeek) */
  saldo?: { valor: number; moeda: string };
  atualizadoEm: string;
}

const NOMES: Record<string, string> = {
  requests: 'Pedidos',
  tokens: 'Tokens',
  'input-tokens': 'Tokens de entrada',
  'output-tokens': 'Tokens de saída',
  'requests-day': 'Pedidos por dia',
  'requests-minute': 'Pedidos por minuto',
  'tokens-minute': 'Tokens por minuto',
  'tokens-day': 'Tokens por dia',
  'tokens-month': 'Tokens no mês',
  'tokens-query-cost': 'Custo de tokens',
  '': 'Pedidos',
};

/** "6m0s", "1.5s", "20ms", "2h", número (segundos ou milissegundos desde 1970) ou data → data ISO. */
export function quandoRenova(valor: string | null | undefined, agora = Date.now()): string | undefined {
  const v = (valor || '').trim();
  if (!v) return undefined;
  if (/^\d{4}-\d{2}-\d{2}T/.test(v)) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
  }
  if (/^\d+(\.\d+)?$/.test(v)) {
    const n = Number(v);
    if (n > 1e12) return new Date(n).toISOString(); // milissegundos desde 1970
    if (n > 1e9) return new Date(n * 1000).toISOString(); // segundos desde 1970
    return new Date(agora + n * 1000).toISOString(); // segundos a partir de agora
  }
  let ms = 0;
  let achou = false;
  for (const m of v.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)) {
    achou = true;
    const n = Number(m[1]);
    ms += m[2] === 'h' ? n * 3600_000 : m[2] === 'm' ? n * 60_000 : m[2] === 's' ? n * 1000 : n;
  }
  return achou ? new Date(agora + ms).toISOString() : undefined;
}

/** Lê os limites dos cabeçalhos da resposta (Anthropic, OpenAI, Groq, xAI, Mistral, OpenRouter…). */
export function janelasDosCabecalhos(h: Record<string, string>, agora = Date.now()): JanelaLimite[] {
  const cab: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) cab[k.toLowerCase()] = v;
  const out: JanelaLimite[] = [];
  const num = (v?: string) => (v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  for (const k of Object.keys(cab)) {
    // Anthropic: anthropic-ratelimit-<tipo>-limit / -remaining / -reset
    let m = /^anthropic-ratelimit-(.+)-limit$/.exec(k);
    if (m) {
      const tipo = m[1];
      const limite = num(cab[k]);
      const restante = num(cab[`anthropic-ratelimit-${tipo}-remaining`]);
      if (limite !== null && restante !== null) out.push({ id: tipo, nome: NOMES[tipo] || tipo, limite, restante, renova: quandoRenova(cab[`anthropic-ratelimit-${tipo}-reset`], agora) });
      continue;
    }
    // OpenAI e compatíveis: x-ratelimit-limit-<tipo> / x-ratelimit-remaining-<tipo> / x-ratelimit-reset-<tipo>; OpenRouter sem tipo
    m = /^x-ratelimit-limit(?:-(.+))?$/.exec(k);
    if (m) {
      const tipo = m[1] || '';
      const suf = tipo ? `-${tipo}` : '';
      const limite = num(cab[k]);
      const restante = num(cab[`x-ratelimit-remaining${suf}`]);
      if (limite !== null && restante !== null) out.push({ id: tipo || 'requests', nome: NOMES[tipo] || tipo, limite, restante, renova: quandoRenova(cab[`x-ratelimit-reset${suf}`], agora) });
    }
  }
  const ordem = ['requests', 'requests-minute', 'requests-day', 'tokens', 'tokens-minute', 'tokens-day', 'input-tokens', 'output-tokens', 'tokens-month'];
  const pos = (id: string) => (ordem.includes(id) ? ordem.indexOf(id) : 99);
  return out.sort((a, b) => pos(a.id) - pos(b.id));
}

/** Provedor dono do endereço (pelo endereço oficial de cada um). */
export function provedorDaUrl(url: string): ProvedorIA | undefined {
  let host = '';
  try {
    host = new URL(url).host;
  } catch {
    return undefined;
  }
  return PROVEDORES.find((p) => {
    if (!p.baseUrl || p.local) return false;
    try {
      return new URL(p.baseUrl).host === host;
    } catch {
      return false;
    }
  })?.id;
}

const CHAVE_LS = 'ct-ia-limites';
function carregar(): Partial<Record<ProvedorIA, LimiteConta>> {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_LS) || '{}');
  } catch {
    return {};
  }
}

export const useLimites = create<{ porProvedor: Partial<Record<ProvedorIA, LimiteConta>>; atualizar: (p: ProvedorIA, parte: Partial<LimiteConta>) => void; limpar: (p: ProvedorIA) => void }>((set, get) => ({
  porProvedor: carregar(),
  atualizar: (p, parte) => {
    const atual = get().porProvedor[p];
    const novo: LimiteConta = { janelas: [], ...atual, ...parte, atualizadoEm: new Date().toISOString() };
    const porProvedor = { ...get().porProvedor, [p]: novo };
    set({ porProvedor });
    try {
      localStorage.setItem(CHAVE_LS, JSON.stringify(porProvedor));
    } catch {
      /* sem armazenamento: fica só na memória */
    }
  },
  limpar: (p) => {
    const porProvedor = { ...get().porProvedor };
    delete porProvedor[p];
    set({ porProvedor });
    try {
      localStorage.setItem(CHAVE_LS, JSON.stringify(porProvedor));
    } catch {
      /* ignora */
    }
  },
}));

/** Chamado pelo transporte a cada resposta de um provedor: guarda o limite que veio nos cabeçalhos. */
export function registrarCabecalhos(url: string, headers: Headers | Record<string, string> | undefined) {
  if (!headers) return;
  const prov = provedorDaUrl(url);
  if (!prov) return;
  const h: Record<string, string> = {};
  if (headers instanceof Headers) headers.forEach((v, k) => (h[k] = v));
  else Object.assign(h, headers);
  const janelas = janelasDosCabecalhos(h);
  if (janelas.length) useLimites.getState().atualizar(prov, { janelas });
}
