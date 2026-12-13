import { create } from 'zustand';
import type { Caixa, Cliente, CompraUsado, DB, ID, Lancamento, Movimento, OS, PedidoPeca, Produto, Settings, StatusOS, TipoMovimento, Venda } from './types';
import { ajusteEstoqueOS, precoPorMargem, recalcularPedidos, tiposDa } from './pecas';
import { casarItensCompra, pedidosDoProduto, type ItemCompra } from './compras';
import { normalize } from './format';
import { emptyDB, defaultSettings, STATUS_OS } from './defaults';
import { addDays, nowISO, todayISO, uid } from './format';
import { desktop } from './bridge';

type Collection = Exclude<keyof DB, 'settings' | 'seq'>;
type ItemOf<K extends Collection> = DB[K][number];

const DB_KEYS: (keyof DB)[] = [
  'settings', 'usuarios', 'clientes', 'produtos', 'movimentos', 'fornecedores',
  'vendas', 'ordens', 'lancamentos', 'caixas', 'impressoras', 'kbCustom', 'compras', 'pedidos', 'seq',
];
const LS_KEY = 'celltech-db-v1';

/** Ajustes únicos nas configurações de lojas que já usam o programa (cada um roda uma vez só). */
function migrarSettings(st: Settings): Settings {
  const feitas = st.migracoes || [];
  let out = st;
  if (!feitas.includes('gaveta-chip')) {
    const lista = out.os.checklist;
    if (!lista.includes('Gaveta de chip')) {
      const i = lista.indexOf('Sinal / Chip');
      const nova = i >= 0 ? [...lista.slice(0, i + 1), 'Gaveta de chip', ...lista.slice(i + 1)] : [...lista, 'Gaveta de chip'];
      out = { ...out, os: { ...out.os, checklist: nova } };
    }
    out = { ...out, migracoes: [...feitas, 'gaveta-chip'] };
  }
  return out;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function deepMerge<T>(base: T, over: unknown): T {
  if (!isObj(base) || !isObj(over)) return (over === undefined ? base : (over as T));
  const out: Record<string, unknown> = { ...base };
  for (const k of Object.keys(over)) out[k] = k in out ? deepMerge(out[k], over[k]) : over[k];
  return out as T;
}

export const totalItensOS = (os: Pick<OS, 'itens'>) => os.itens.reduce((s, i) => s + i.qtd * i.preco, 0);
export const totalOS = (os: Pick<OS, 'itens' | 'desconto'>) => Math.max(0, totalItensOS(os) - (os.desconto || 0));
export const custoOS = (os: Pick<OS, 'itens'>) => os.itens.reduce((s, i) => s + i.qtd * (i.custo || 0), 0);
export const pagoOS = (os: Pick<OS, 'pagamentos' | 'sinal'>) =>
  (os.sinal || 0) + os.pagamentos.reduce((s, p) => s + p.valor - (p.acrescimo || 0), 0);

export interface State extends DB {
  hydrated: boolean;
  usuarioId: ID | null;
  hydrate: () => Promise<void>;
  replaceAll: (db: Partial<DB>) => void;
  exportJSON: () => string;
  login: (id: ID) => void;
  logout: () => void;
  upsert: <K extends Collection>(k: K, item: ItemOf<K>) => void;
  remove: <K extends Collection>(k: K, id: ID) => void;
  setSettings: (patch: Partial<Settings> | ((s: Settings) => Settings)) => void;
  nextSeq: (k: keyof DB['seq']) => number;
  movimentar: (produtoId: ID, qtd: number, tipo: TipoMovimento, extra?: Partial<Movimento>) => void;
  registrarVenda: (draft: Omit<Venda, 'id' | 'numero' | 'data' | 'status'>) => Venda;
  cancelarVenda: (id: ID) => void;
  salvarOS: (os: OS) => OS;
  statusOS: (id: ID, status: StatusOS, texto?: string) => void;
  entregarOS: (id: ID, pagamentos: OS['pagamentos']) => void;
  abrirCaixa: (valor: number) => void;
  fecharCaixa: (valor: number) => void;
  movCaixa: (tipo: 'sangria' | 'suprimento', valor: number, motivo: string) => void;
  addInteracao: (clienteId: ID, i: Omit<Cliente['interacoes'][number], 'id' | 'data'>) => void;
  /** compra de aparelho usado: entra no estoque uma única vez e lança a despesa no financeiro */
  registrarCompraUsado: (draft: Omit<CompraUsado, 'id' | 'numero' | 'data' | 'status' | 'produtoId'> & { produto: Partial<Produto> & { nome: string } }) => CompraUsado;
  /** lista de pedidos: acrescentar à mão, marcar como pedido, dar entrada quando chega, tirar da lista */
  addPedido: (p: Pick<PedidoPeca, 'descricao' | 'qtd'> & Partial<PedidoPeca>) => PedidoPeca;
  marcarPedido: (ids: ID[], fornecedorId?: ID) => void;
  receberPedido: (id: ID, r: { qtd: number; custo: number; produtoId?: ID }) => Produto | undefined;
  /** compra do fornecedor (lida de PDF/foto pela IA): soma ao estoque, cadastra o que é novo e quita a lista de pedidos */
  registrarCompraFornecedor: (c: { fornecedor?: string; documento?: string; itens: ItemCompra[]; margemPct?: number }) => ResultadoCompra;
}

export interface ResultadoCompra {
  duvidas: { descricao: string; candidatos: { produto_id: string; nome: string; estoque: number }[] }[];
  somados: { nome: string; sku: string; quantidade: number; estoque_atual: number; custo_medio: number; preco: number }[];
  cadastrados: { nome: string; sku: string; quantidade: number; custo: number; preco: number }[];
  pedidos_quitados: { descricao: string; os?: number }[];
}

export const useStore = create<State>()((set, get) => ({
  ...emptyDB(),
  hydrated: false,
  usuarioId: null,

  hydrate: async () => {
    let raw: string | null = null;
    try {
      raw = desktop() ? await desktop()!.db.load() : localStorage.getItem(LS_KEY);
    } catch (e) {
      console.error('Falha ao carregar banco', e);
    }
    const base = emptyDB();
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<DB>;
        get().replaceAll(parsed);
      } catch (e) {
        console.error('Banco corrompido', e);
        set({ ...base });
      }
    }
    set({ hydrated: true });
  },

  replaceAll: (parsed) => {
    const base = emptyDB();
    const next: Partial<DB> = {};
    for (const k of DB_KEYS) {
      if (k === 'settings') next.settings = migrarSettings(deepMerge(defaultSettings(), parsed.settings));
      else if (k === 'seq') next.seq = { ...base.seq, ...(parsed.seq || {}) };
      else (next as Record<string, unknown>)[k] = Array.isArray(parsed[k]) ? parsed[k] : base[k];
    }
    set(next as DB);
  },

  exportJSON: () => {
    const s = get();
    const out: Record<string, unknown> = { __app: 'celltech-pro', __versao: 1, __exportadoEm: nowISO() };
    for (const k of DB_KEYS) out[k] = s[k];
    return JSON.stringify(out);
  },

  login: (id) => set({ usuarioId: id }),
  logout: () => set({ usuarioId: null }),

  upsert: (k, item) =>
    set((s) => {
      const list = s[k] as { id: ID }[];
      const idx = list.findIndex((x) => x.id === (item as { id: ID }).id);
      const next = idx >= 0 ? list.map((x, i) => (i === idx ? item : x)) : [item, ...list];
      return { [k]: next } as Partial<State>;
    }),

  remove: (k, id) => set((s) => ({ [k]: (s[k] as { id: ID }[]).filter((x) => x.id !== id) }) as Partial<State>),

  setSettings: (patch) =>
    set((s) => ({ settings: typeof patch === 'function' ? patch(s.settings) : { ...s.settings, ...patch } })),

  nextSeq: (k) => {
    const n = get().seq[k];
    set((s) => ({ seq: { ...s.seq, [k]: n + 1 } }));
    return n;
  },

  movimentar: (produtoId, qtd, tipo, extra = {}) =>
    set((s) => ({
      produtos: s.produtos.map((p) => (p.id === produtoId ? { ...p, estoque: p.estoque + qtd } : p)),
      movimentos: [
        { id: uid(), produtoId, tipo, qtd, data: nowISO(), usuarioId: s.usuarioId ?? undefined, ...extra },
        ...s.movimentos,
      ],
    })),

  registrarVenda: (draft) => {
    const s = get();
    const numero = s.nextSeq('venda');
    const venda: Venda = { ...draft, id: uid(), numero, data: nowISO(), status: 'concluida' };
    // baixa de estoque
    for (const it of venda.itens) if (it.produtoId) s.movimentar(it.produtoId, -it.qtd, 'venda', { ref: venda.id });
    // aparelho recebido na troca entra no estoque como seminovo
    if (venda.troca && venda.troca.valor > 0) {
      const p: Produto = {
        id: uid(),
        sku: 'TR' + String(s.nextSeq('sku')).padStart(5, '0'),
        codigoBarras: '',
        nome: venda.troca.descricao || 'Aparelho recebido na troca',
        categoria: 'aparelho',
        marca: '',
        modelo: venda.troca.descricao,
        custo: venda.troca.valor,
        preco: Math.round(venda.troca.valor * 1.35),
        estoque: 0,
        estoqueMin: 0,
        localizacao: 'Triagem',
        condicao: 'seminovo',
        imei: venda.troca.imei,
        fotos: [],
        descricao: `Recebido na troca — venda nº ${numero}. Revisar, precificar e fotografar antes de publicar.`,
        noCatalogo: false,
        destaque: false,
        ativo: true,
        criadoEm: nowISO(),
      };
      get().upsert('produtos', p);
      get().movimentar(p.id, 1, 'troca', { custoUnit: venda.troca.valor, ref: venda.id });
      venda.troca = { ...venda.troca, produtoId: p.id };
    }
    // financeiro
    const lancs: Lancamento[] = venda.pagamentos
      .filter((p) => p.forma !== 'troca' && p.valor > 0)
      .map((p) => ({
        id: uid(),
        tipo: 'receita',
        descricao: `Venda nº ${numero}${p.parcelas && p.parcelas > 1 ? ` (${p.parcelas}x)` : ''}`,
        categoria: 'Vendas',
        valor: p.valor,
        data: todayISO(),
        vencimento: p.forma === 'crediario' ? addDays(`${todayISO()}T12:00:00`, 30).slice(0, 10) : todayISO(), // dia da loja + 30
        pago: p.forma !== 'crediario',
        forma: p.forma,
        ref: venda.id,
      }));
    set((st) => ({ vendas: [venda, ...st.vendas], lancamentos: [...lancs, ...st.lancamentos] }));
    // CRM: evolui a etapa do cliente
    if (venda.clienteId) {
      const c = get().clientes.find((x) => x.id === venda.clienteId);
      if (c) {
        const compras = get().vendas.filter((v) => v.clienteId === c.id && v.status === 'concluida').length;
        const etapa = c.etapa === 'vip' ? 'vip' : compras >= 3 ? 'recorrente' : 'cliente';
        get().upsert('clientes', { ...c, etapa });
      }
    }
    return venda;
  },

  cancelarVenda: (id) => {
    const v = get().vendas.find((x) => x.id === id);
    if (!v || v.status === 'cancelada') return;
    for (const it of v.itens) if (it.produtoId) get().movimentar(it.produtoId, it.qtd, 'devolucao', { ref: v.id, obs: 'Cancelamento de venda' });
    if (v.troca?.produtoId) get().movimentar(v.troca.produtoId, -1, 'ajuste', { ref: v.id, obs: 'Cancelamento de venda (troca)' });
    set((s) => ({
      vendas: s.vendas.map((x) => (x.id === id ? { ...x, status: 'cancelada' } : x)),
      lancamentos: s.lancamentos.filter((l) => l.ref !== id),
    }));
  },

  salvarOS: (os) => {
    const s = get();
    const isNew = !s.ordens.some((o) => o.id === os.id);
    let next = { ...os, atualizadaEm: nowISO() };
    if (isNew) {
      next = {
        ...next,
        numero: s.nextSeq('os'),
        criadaEm: nowISO(),
        historico: [{ data: nowISO(), status: next.status, texto: 'Ordem de serviço aberta', usuarioId: s.usuarioId ?? undefined }],
      };
      if (next.sinal > 0) {
        get().upsert('lancamentos', {
          id: uid(),
          tipo: 'receita',
          descricao: `Sinal OS nº ${next.numero}`,
          categoria: 'Serviços',
          valor: next.sinal,
          data: todayISO(),
          vencimento: todayISO(),
          pago: true,
          forma: 'dinheiro',
          ref: next.id,
        });
      }
    }
    // peças: baixa do estoque quando a OS está pronta/entregue, devolve o que saiu da OS ou se ela for cancelada
    const ajuste = ajusteEstoqueOS(next, s.ordens.find((o) => o.id === os.id));
    for (const m of ajuste.movimentos) get().movimentar(m.produtoId, m.qtd, m.tipo, { ref: next.id, obs: `OS nº ${next.numero}` });
    next = ajuste.os;
    get().upsert('ordens', next);
    return next;
  },

  statusOS: (id, status, texto) => {
    const s = get();
    const os = s.ordens.find((o) => o.id === id);
    if (!os) return;
    // peças saem do estoque quando a OS fica pronta/entregue e voltam se ela for cancelada ou ficar sem reparo
    const ajuste = ajusteEstoqueOS({ ...os, status }, os);
    for (const m of ajuste.movimentos) s.movimentar(m.produtoId, m.qtd, m.tipo, { ref: os.id, obs: `OS nº ${os.numero}` });
    get().upsert('ordens', {
      ...ajuste.os,
      atualizadaEm: nowISO(),
      historico: [
        ...os.historico,
        { data: nowISO(), status, texto: texto || `Status alterado para "${STATUS_OS[status].label}"`, usuarioId: s.usuarioId ?? undefined },
      ],
    });
  },

  entregarOS: (id, pagamentos) => {
    const os = get().ordens.find((o) => o.id === id);
    if (!os) return;
    get().statusOS(id, 'entregue', 'Aparelho entregue ao cliente');
    const atual = get().ordens.find((o) => o.id === id)!;
    get().upsert('ordens', { ...atual, pagamentos: [...atual.pagamentos, ...pagamentos], entregueEm: nowISO() });
    const lancs: Lancamento[] = pagamentos
      .filter((p) => p.valor > 0)
      .map((p) => ({
        id: uid(),
        tipo: 'receita',
        descricao: `OS nº ${os.numero} — ${os.aparelho.marca} ${os.aparelho.modelo}`,
        categoria: 'Serviços',
        valor: p.valor,
        data: todayISO(),
        vencimento: todayISO(),
        pago: p.forma !== 'crediario',
        forma: p.forma,
        ref: os.id,
      }));
    set((s) => ({ lancamentos: [...lancs, ...s.lancamentos] }));
  },

  abrirCaixa: (valor) => {
    const c: Caixa = { id: uid(), abertoEm: nowISO(), valorAbertura: valor, usuarioId: get().usuarioId ?? undefined, movimentos: [] };
    set((s) => ({ caixas: [c, ...s.caixas] }));
  },
  fecharCaixa: (valor) =>
    set((s) => ({ caixas: s.caixas.map((c) => (!c.fechadoEm ? { ...c, fechadoEm: nowISO(), valorFechamento: valor } : c)) })),
  movCaixa: (tipo, valor, motivo) =>
    set((s) => ({
      caixas: s.caixas.map((c) => (!c.fechadoEm ? { ...c, movimentos: [...c.movimentos, { id: uid(), tipo, valor, motivo, data: nowISO() }] } : c)),
    })),

  registrarCompraUsado: ({ produto, ...draft }) => {
    const s = get();
    const numero = s.nextSeq('compra');
    const p: Produto = {
      id: uid(),
      sku: 'US' + String(s.nextSeq('sku')).padStart(5, '0'),
      codigoBarras: '',
      categoria: 'aparelho',
      marca: '',
      modelo: '',
      custo: draft.valor,
      preco: Math.round(draft.valor * 1.35),
      estoque: 0,
      estoqueMin: 0,
      localizacao: 'Triagem',
      condicao: 'seminovo',
      imei: draft.imei,
      fotos: [],
      descricao: `Comprado de pessoa física — compra nº ${numero}. Revisar, precificar e fotografar antes de publicar.`,
      noCatalogo: false,
      destaque: false,
      ativo: true,
      criadoEm: nowISO(),
      ...produto,
    };
    const compra: CompraUsado = { ...draft, id: uid(), numero, data: nowISO(), produtoId: p.id, status: 'concluida', usuarioId: s.usuarioId ?? undefined };
    get().upsert('produtos', p);
    get().movimentar(p.id, 1, 'compra', { custoUnit: draft.valor, ref: compra.id, obs: `Compra de usado nº ${numero}` });
    const desp: Lancamento = { id: uid(), tipo: 'despesa', descricao: `Compra de usado nº ${numero} — ${draft.descricao}`, categoria: 'Compra de aparelhos', valor: draft.valor, data: todayISO(), vencimento: todayISO(), pago: true, forma: draft.forma, ref: compra.id };
    set((st) => ({ compras: [compra, ...st.compras], lancamentos: [desp, ...st.lancamentos] }));
    return compra;
  },

  addPedido: (p) => {
    const ped: PedidoPeca = { id: uid(), origem: 'manual', status: 'falta', criadoEm: nowISO(), ...p, qtd: Math.max(1, Math.round(p.qtd || 1)) };
    set((s) => ({ pedidos: [ped, ...s.pedidos] }));
    return ped;
  },

  marcarPedido: (ids, fornecedorId) =>
    set((s) => ({
      pedidos: s.pedidos.map((p) => (ids.includes(p.id) && p.status === 'falta' ? { ...p, status: 'pedido', pedidoEm: nowISO(), fornecedorId: fornecedorId || p.fornecedorId } : p)),
    })),

  receberPedido: (id, r) => {
    const s = get();
    const ped = s.pedidos.find((p) => p.id === id);
    if (!ped || ped.status === 'recebido') return undefined;
    const qtd = Math.max(1, Math.round(r.qtd));
    let prod = s.produtos.find((p) => p.id === (r.produtoId || ped.produtoId));
    if (!prod) {
      // peça que não estava cadastrada: entra no estoque como produto novo
      const categoria = tiposDa('acessorio').some((t) => t.id === ped.tipoPeca) ? 'acessorio' : 'peca';
      prod = {
        id: uid(), sku: `${categoria === 'peca' ? 'PC' : 'AC'}${String(s.nextSeq('sku')).padStart(5, '0')}`, codigoBarras: '', nome: ped.descricao, categoria,
        marca: '', modelo: ped.modelo || '', custo: r.custo, preco: 0, estoque: 0, estoqueMin: 0, localizacao: '', fornecedorId: ped.fornecedorId,
        qualidade: ped.qualidade, tipoPeca: ped.tipoPeca, fotos: [], descricao: '', noCatalogo: false, destaque: false, ativo: true, criadoEm: nowISO(),
      };
      get().upsert('produtos', prod);
    } else if (r.custo > 0) {
      // custo médio
      const total = Math.max(0, prod.estoque) + qtd;
      const custo = Math.round(((Math.max(0, prod.estoque) * prod.custo + qtd * r.custo) / total) * 100) / 100;
      get().upsert('produtos', { ...prod, custo });
    }
    const produtoId = prod.id;
    // a peça da OS passa a apontar para o produto do estoque (é dele que ela sai quando a OS ficar pronta)
    if (ped.osId && ped.itemId) {
      const os = get().ordens.find((o) => o.id === ped.osId);
      if (os && os.itens.some((it) => it.id === ped.itemId && !it.produtoId))
        get().upsert('ordens', { ...os, itens: os.itens.map((it) => (it.id === ped.itemId ? { ...it, produtoId, custo: it.custo || r.custo } : it)) });
    }
    set((st) => ({ pedidos: st.pedidos.map((p) => (p.id === id ? { ...p, status: 'recebido', recebidoEm: nowISO(), produtoId, qtd } : p)) }));
    get().movimentar(produtoId, qtd, 'compra', { custoUnit: r.custo || undefined, ref: id, obs: ped.osNumero ? `Pedido — OS nº ${ped.osNumero}` : 'Pedido ao fornecedor' });
    return get().produtos.find((p) => p.id === produtoId);
  },

  registrarCompraFornecedor: (c) => {
    const s0 = get();
    const margem = c.margemPct ?? s0.settings.estoque?.margemPadraoPct ?? 100;
    const casos = casarItensCompra(s0.produtos, c.itens, margem);
    const r: ResultadoCompra = { duvidas: [], somados: [], cadastrados: [], pedidos_quitados: [] };
    // item parecido com mais de um produto: não grava nada, a IA pergunta qual é
    for (const k of casos) if (k.acao === 'duvida') r.duvidas.push({ descricao: k.item.descricao, candidatos: k.candidatos.map((p) => ({ produto_id: p.id, nome: p.nome, estoque: p.estoque })) });
    if (r.duvidas.length) return r;
    let fornecedorId: string | undefined;
    const nomeForn = (c.fornecedor || '').trim();
    if (nomeForn) {
      const achado = s0.fornecedores.find((f) => normalize(f.nome) === normalize(nomeForn) || (!!f.cnpj && f.cnpj.replace(/\D/g, '') === nomeForn.replace(/\D/g, '')));
      fornecedorId = achado?.id;
      if (!achado) {
        fornecedorId = uid();
        get().upsert('fornecedores', { id: fornecedorId, nome: nomeForn, contato: '', telefone: '', cnpj: '', obs: 'Cadastrado pela compra lida pelo assistente' });
      }
    }
    const obs = `Compra${c.documento ? ` ${c.documento}` : ''}${nomeForn ? ` — ${nomeForn}` : ''}`;
    for (const k of casos) {
      if (k.acao === 'duvida') continue;
      const qtd = Math.max(1, Math.round(k.item.quantidade));
      const custo = Math.max(0, k.item.custo_unitario);
      let prod: Produto;
      if (k.acao === 'cadastrar') {
        const st = get();
        prod = {
          id: uid(), sku: `${k.categoria === 'aparelho' ? 'AP' : k.categoria === 'peca' ? 'PC' : 'AC'}${String(st.nextSeq('sku')).padStart(5, '0')}`, codigoBarras: /^\d{8,14}$/.test(k.item.codigo || '') ? k.item.codigo! : '',
          nome: k.item.descricao.trim(), categoria: k.categoria, marca: '', modelo: k.item.modelo || '', custo, preco: k.preco, estoque: 0, estoqueMin: 0, localizacao: '', fornecedorId,
          tipoPeca: k.item.tipo_peca, qualidade: k.item.qualidade, fotos: [], descricao: '', noCatalogo: false, destaque: false, ativo: true, criadoEm: nowISO(),
        };
        get().upsert('produtos', prod);
      } else prod = k.produto;
      // primeiro quita o que estava na lista de pedidos (a peça fica reservada para a OS)
      let resta = qtd;
      for (const ped of pedidosDoProduto(get().pedidos, prod.id, k.item.descricao)) {
        if (resta <= 0) break;
        const q = Math.min(resta, ped.qtd);
        get().receberPedido(ped.id, { qtd: q, custo, produtoId: prod.id });
        r.pedidos_quitados.push({ descricao: ped.descricao, os: ped.osNumero });
        resta -= q;
      }
      if (resta > 0) {
        const atual = get().produtos.find((p) => p.id === prod.id)!;
        if (custo > 0 && k.acao === 'somar') {
          const total = Math.max(0, atual.estoque) + resta;
          get().upsert('produtos', { ...atual, custo: Math.round(((Math.max(0, atual.estoque) * atual.custo + resta * custo) / total) * 100) / 100 });
        }
        get().movimentar(prod.id, resta, 'compra', { custoUnit: custo || undefined, obs });
      }
      const fim = get().produtos.find((p) => p.id === prod.id)!;
      // produto sem preço (ou com preço abaixo do custo novo) recebe o preço pela margem
      if (k.acao === 'somar' && (fim.preco <= 0 || (custo > 0 && fim.preco < custo))) get().upsert('produtos', { ...fim, preco: k.item.preco_venda || precoPorMargem(Math.max(fim.custo, custo), margem) });
      if (fornecedorId && !fim.fornecedorId) get().upsert('produtos', { ...get().produtos.find((p) => p.id === prod.id)!, fornecedorId });
      const f = get().produtos.find((p) => p.id === prod.id)!;
      if (k.acao === 'cadastrar') r.cadastrados.push({ nome: f.nome, sku: f.sku, quantidade: qtd, custo, preco: f.preco });
      else r.somados.push({ nome: f.nome, sku: f.sku, quantidade: qtd, estoque_atual: f.estoque, custo_medio: f.custo, preco: f.preco });
    }
    return r;
  },

  addInteracao: (clienteId, i) =>
    set((s) => ({
      clientes: s.clientes.map((c) => (c.id === clienteId ? { ...c, interacoes: [{ ...i, id: uid(), data: nowISO() }, ...(c.interacoes || [])] } : c)),
    })),
}));

/* ------------------------- Lista de pedidos sempre em dia ------------------------- */
// qualquer mudança nas OS ou no estoque (tela, PDV, assistente, demonstração) refaz os "falta pedir"
useStore.subscribe((s, prev) => {
  if (!s.hydrated || (s.ordens === prev.ordens && s.produtos === prev.produtos && s.hydrated === prev.hydrated)) return;
  const pedidos = recalcularPedidos(s.ordens, s.produtos, s.pedidos, nowISO());
  if (pedidos !== s.pedidos) useStore.setState({ pedidos });
});

/* ---------------------------- Persistência automática ---------------------------- */

let timer: ReturnType<typeof setTimeout> | undefined;
let lastJSON = '';
let pendente = false;

const snapshot = () => useStore.getState().exportJSON().replace(/"__exportadoEm":"[^"]+",?/, '');

async function salvarAgora() {
  pendente = false;
  const json = snapshot();
  if (json === lastJSON) return;
  lastJSON = json;
  try {
    if (desktop()) await desktop()!.db.save(json);
    else localStorage.setItem(LS_KEY, json);
  } catch (e) {
    lastJSON = '';
    console.error('Falha ao salvar', e);
    window.dispatchEvent(new CustomEvent('celltech:save-error', { detail: String(e) }));
  }
}

/** Grava imediatamente (de forma síncrona) — usado ao fechar ou recarregar a janela. */
export function flushSave() {
  if (!pendente || !useStore.getState().hydrated) return;
  clearTimeout(timer);
  pendente = false;
  const json = snapshot();
  if (json === lastJSON) return;
  lastJSON = json;
  try {
    const d = desktop();
    if (d) d.db.saveSync(json);
    else localStorage.setItem(LS_KEY, json);
  } catch (e) {
    console.error('Falha ao salvar', e);
  }
}

export function startAutoSave() {
  const unsub = useStore.subscribe((s) => {
    if (!s.hydrated) return;
    pendente = true;
    clearTimeout(timer);
    timer = setTimeout(salvarAgora, 250);
  });
  const onHide = () => flushSave();
  window.addEventListener('pagehide', onHide);
  window.addEventListener('beforeunload', onHide);
  return () => {
    unsub();
    window.removeEventListener('pagehide', onHide);
    window.removeEventListener('beforeunload', onHide);
  };
}

export const useUsuario = () => {
  const id = useStore((s) => s.usuarioId);
  const usuarios = useStore((s) => s.usuarios);
  return usuarios.find((u) => u.id === id) || null;
};

export const caixaAberto = (s: Pick<DB, 'caixas'>) => s.caixas.find((c) => !c.fechadoEm) || null;
