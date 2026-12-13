import type { Categoria, PedidoPeca, Produto } from './types';
import { normalize, onlyDigits } from './format';
import { TIPOS_PECA, precoPorMargem } from './pecas';

/** Item de uma nota/pedido de compra do fornecedor (lido pela IA de um PDF ou foto). */
export interface ItemCompra {
  descricao: string;
  quantidade: number;
  custo_unitario: number;
  codigo?: string;
  produto_id?: string;
  categoria?: Extract<Categoria, 'peca' | 'acessorio' | 'aparelho'>;
  tipo_peca?: string;
  qualidade?: string;
  modelo?: string;
  preco_venda?: number;
}

export type Casamento =
  | { item: ItemCompra; acao: 'somar'; produto: Produto }
  | { item: ItemCompra; acao: 'cadastrar'; preco: number; categoria: Extract<Categoria, 'peca' | 'acessorio' | 'aparelho'> }
  | { item: ItemCompra; acao: 'duvida'; candidatos: Produto[] };

const palavras = (t: string) => normalize(t).split(/[^a-z0-9]+/).filter((w) => w.length > 1);

/**
 * Para cada item da compra, decide: somar a um produto do estoque (por id, código/SKU/código de barras, nome igual
 * ou um único produto parecido), cadastrar como novo (preço pela margem) ou perguntar (mais de um parecido).
 * Função pura: usada tanto no resumo que o usuário aprova quanto na gravação.
 */
export function casarItensCompra(produtos: Produto[], itens: ItemCompra[], margemPct: number): Casamento[] {
  const ativos = produtos.filter((p) => p.ativo && p.categoria !== 'servico');
  return itens.map((item) => {
    const porId = item.produto_id && ativos.find((p) => p.id === item.produto_id);
    if (porId) return { item, acao: 'somar', produto: porId };
    const cod = (item.codigo || '').trim();
    if (cod) {
      const c = ativos.find((p) => p.sku.toUpperCase() === cod.toUpperCase() || (p.codigoBarras && onlyDigits(p.codigoBarras) === onlyDigits(cod) && onlyDigits(cod).length >= 8));
      if (c) return { item, acao: 'somar', produto: c };
    }
    const nome = normalize(item.descricao);
    const igual = ativos.filter((p) => normalize(p.nome) === nome);
    if (igual.length === 1) return { item, acao: 'somar', produto: igual[0] };
    // parecido: todas as palavras do produto estão na descrição da compra (ou o contrário), mesmo tipo/qualidade
    const pi = new Set(palavras(item.descricao));
    const parecidos = ativos.filter((p) => {
      const pp = palavras(p.nome);
      if (!pp.length) return false;
      const cobre = pp.every((w) => pi.has(w)) || [...pi].every((w) => pp.includes(w));
      const tipoOk = !item.tipo_peca || !p.tipoPeca || p.tipoPeca === item.tipo_peca;
      const qualOk = !item.qualidade || !p.qualidade || normalize(p.qualidade) === normalize(item.qualidade);
      return cobre && tipoOk && qualOk;
    });
    if (parecidos.length === 1) return { item, acao: 'somar', produto: parecidos[0] };
    if (parecidos.length > 1) return { item, acao: 'duvida', candidatos: parecidos.slice(0, 5) };
    const categoria = item.categoria || (TIPOS_PECA.find((t) => t.id === item.tipo_peca)?.categoria ?? 'peca');
    return { item, acao: 'cadastrar', categoria, preco: item.preco_venda && item.preco_venda > 0 ? item.preco_venda : precoPorMargem(item.custo_unitario, margemPct) };
  });
}

/** Pedidos em aberto (já pedidos primeiro, mais antigos primeiro) que esta compra atende. */
export function pedidosDoProduto(pedidos: PedidoPeca[], produtoId: string | undefined, descricao: string): PedidoPeca[] {
  const n = normalize(descricao);
  return pedidos
    .filter((p) => p.status !== 'recebido' && ((produtoId && p.produtoId === produtoId) || (!p.produtoId && normalize(p.descricao) === n)))
    .sort((a, b) => (a.status === b.status ? a.criadoEm.localeCompare(b.criadoEm) : a.status === 'pedido' ? -1 : 1));
}
