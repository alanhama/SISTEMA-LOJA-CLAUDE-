import type { Categoria, ItemOS, OS, PedidoPeca, Produto, StatusOS } from './types';
import { uid } from './format';

/** Tipos de peça e de acessório (filtro do estoque, cadastro e lista de pedidos). */
export const TIPOS_PECA: { id: string; label: string; plural: string; categoria: Extract<Categoria, 'peca' | 'acessorio'> }[] = [
  { id: 'tela', label: 'Tela', plural: 'Telas', categoria: 'peca' },
  { id: 'bateria', label: 'Bateria', plural: 'Baterias', categoria: 'peca' },
  { id: 'conector', label: 'Conector de carga', plural: 'Conectores', categoria: 'peca' },
  { id: 'camera', label: 'Câmera', plural: 'Câmeras', categoria: 'peca' },
  { id: 'flex', label: 'Flex', plural: 'Flex', categoria: 'peca' },
  { id: 'tampa', label: 'Tampa traseira', plural: 'Tampas', categoria: 'peca' },
  { id: 'audio', label: 'Alto-falante / microfone', plural: 'Áudio', categoria: 'peca' },
  { id: 'botao', label: 'Botão', plural: 'Botões', categoria: 'peca' },
  { id: 'outra_peca', label: 'Outra peça', plural: 'Outras peças', categoria: 'peca' },
  { id: 'pelicula', label: 'Película', plural: 'Películas', categoria: 'acessorio' },
  { id: 'capinha', label: 'Capinha', plural: 'Capinhas', categoria: 'acessorio' },
  { id: 'carregador', label: 'Carregador', plural: 'Carregadores', categoria: 'acessorio' },
  { id: 'cabo', label: 'Cabo', plural: 'Cabos', categoria: 'acessorio' },
  { id: 'fone', label: 'Fone', plural: 'Fones', categoria: 'acessorio' },
  { id: 'suporte', label: 'Suporte', plural: 'Suportes', categoria: 'acessorio' },
  { id: 'outro_acessorio', label: 'Outro acessório', plural: 'Outros acessórios', categoria: 'acessorio' },
];
export const nomeTipo = (id?: string) => TIPOS_PECA.find((t) => t.id === id)?.label || '';
export const tiposDa = (c: Categoria) => TIPOS_PECA.filter((t) => t.categoria === c);

/** Preço de venda pela margem da loja (custo + margem %), arredondado para cima ao real inteiro. */
export const precoPorMargem = (custo: number, margemPct: number) => (custo > 0 ? Math.ceil(custo * (1 + Math.max(0, margemPct) / 100)) : 0);

/** Serviços que aparecem como botões na OS nova (um clique já traz a peça do estoque para o modelo do aparelho). */
export const SERVICOS_RAPIDOS: { id: string; label: string; tipoPeca?: string; semPeca?: boolean }[] = [
  { id: 'tela', label: 'Tela', tipoPeca: 'tela' },
  { id: 'bateria', label: 'Bateria', tipoPeca: 'bateria' },
  { id: 'conector', label: 'Conector de carga', tipoPeca: 'conector' },
  { id: 'camera', label: 'Câmera', tipoPeca: 'camera' },
  { id: 'tampa', label: 'Tampa traseira', tipoPeca: 'tampa' },
  { id: 'audio', label: 'Alto-falante / microfone', tipoPeca: 'audio' },
  { id: 'software', label: 'Software / atualização', semPeca: true },
  { id: 'placa', label: 'Reparo de placa', semPeca: true },
];

const normalizar = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const VARIANTES = /^(pro|max|plus|mini|ultra|lite|e|s|se|xr|xs|fe|5g)\b/;
/** A peça serve no modelo do aparelho? ("iPhone 11" não pega peça de "iPhone 11 Pro"). */
export function servePara(p: Pick<Produto, 'modelo' | 'nome'>, modelo: string): boolean {
  const m = normalizar(modelo);
  if (!m) return false;
  for (const alvo of [p.modelo, p.nome]) {
    const t = normalizar(alvo || '');
    let i = t.indexOf(m);
    while (i >= 0) {
      const antes = i === 0 ? ' ' : t[i - 1];
      const depois = t.slice(i + m.length).trim();
      if (!/[a-z0-9]/.test(antes) && !/^[a-z0-9]/.test(t.slice(i + m.length)) && !VARIANTES.test(depois)) return true;
      i = t.indexOf(m, i + 1);
    }
  }
  return false;
}

/** Quantidade desta peça já baixada do estoque (OS antigas só tinham a marca "estoqueBaixado" na OS inteira). */
export function qtdBaixada(os: Pick<OS, 'estoqueBaixado'>, it: ItemOS): number {
  if (it.baixado !== undefined) return it.baixado;
  return os.estoqueBaixado && it.tipo === 'peca' && it.produtoId ? it.qtd : 0;
}

/** A peça sai do estoque quando a OS fica pronta ou é entregue; volta se a OS for cancelada ou ficar sem reparo. */
const BAIXA: StatusOS[] = ['pronta', 'entregue'];
const DEVOLVE: StatusOS[] = ['cancelada', 'sem_reparo'];

/**
 * Movimentos de estoque que deixam a OS em dia com a situação dela (e com itens removidos ou alterados depois da
 * baixa). Devolve a OS com a quantidade baixada de cada item e a lista de movimentos (negativo = sai do estoque).
 */
export function ajusteEstoqueOS(os: OS, anterior?: OS): { os: OS; movimentos: { produtoId: string; qtd: number; tipo: 'os' | 'devolucao' }[] } {
  const movimentos: { produtoId: string; qtd: number; tipo: 'os' | 'devolucao' }[] = [];
  const itens = os.itens.map((it) => {
    if (it.tipo !== 'peca' || !it.produtoId) return it;
    const velho = anterior?.itens.find((x) => x.id === it.id);
    const ja = velho ? qtdBaixada(anterior!, velho) : (it.baixado ?? 0);
    const alvo = BAIXA.includes(os.status) ? it.qtd : DEVOLVE.includes(os.status) ? 0 : ja;
    if (alvo !== ja) movimentos.push({ produtoId: it.produtoId, qtd: -(alvo - ja), tipo: alvo > ja ? 'os' : 'devolucao' });
    return alvo === (it.baixado ?? -1) ? it : { ...it, baixado: alvo };
  });
  // peças tiradas da OS depois de baixadas voltam para o estoque
  for (const velho of anterior?.itens || []) {
    if (velho.tipo !== 'peca' || !velho.produtoId || os.itens.some((x) => x.id === velho.id)) continue;
    const ja = qtdBaixada(anterior!, velho);
    if (ja > 0) movimentos.push({ produtoId: velho.produtoId, qtd: ja, tipo: 'devolucao' });
  }
  const baixou = itens.some((it) => (it.baixado ?? 0) > 0);
  return { os: { ...os, itens, estoqueBaixado: baixou }, movimentos };
}

/** OS que ainda vão usar peças (as entregues, canceladas e sem reparo não pedem mais nada). */
const ATIVA = (o: OS) => !['entregue', 'cancelada', 'sem_reparo'].includes(o.status);

/**
 * Lista de pedidos em dia com as OS e o estoque: cada peça de OS em aberto que não tem no estoque (ou nem está
 * cadastrada) vira um item "falta pedir". O estoque é reservado para as OS mais antigas primeiro. Itens já
 * pedidos ou recebidos ficam como estão; os "falta pedir" que deixaram de faltar saem da lista.
 * Devolve a mesma lista (mesma referência) quando nada mudou.
 */
export function recalcularPedidos(ordens: OS[], produtos: Produto[], pedidos: PedidoPeca[], agora: string): PedidoPeca[] {
  const porId = new Map(produtos.map((p) => [p.id, p]));
  const livre = new Map(produtos.map((p) => [p.id, Math.max(0, p.estoque)]));
  const faltas = new Map<string, { os: OS; it: ItemOS; qtd: number; p?: Produto }>();
  const ativas = ordens.filter(ATIVA).sort((a, b) => a.criadaEm.localeCompare(b.criadaEm) || a.numero - b.numero);
  for (const os of ativas) {
    for (const it of os.itens) {
      if (it.tipo !== 'peca' || !it.descricao.trim()) continue;
      const falta = it.qtd - qtdBaixada(os, it);
      if (falta <= 0) continue;
      const p = it.produtoId ? porId.get(it.produtoId) : undefined;
      let resta = falta;
      if (p) {
        const usa = Math.min(livre.get(p.id) || 0, falta);
        livre.set(p.id, (livre.get(p.id) || 0) - usa);
        resta -= usa;
      }
      if (resta > 0) faltas.set(`${os.id}|${it.id}`, { os, it, qtd: resta, p });
    }
  }
  let mudou = false;
  const usadas = new Set<string>();
  const out: PedidoPeca[] = [];
  for (const ped of pedidos) {
    if (ped.origem !== 'os' || ped.status === 'recebido') {
      out.push(ped);
      continue;
    }
    const k = `${ped.osId}|${ped.itemId}`;
    const f = faltas.get(k);
    if (!f || usadas.has(k)) {
      // deixou de faltar: some se ainda não foi pedido; o que já foi pedido continua (vai para o estoque ao chegar)
      if (ped.status === 'falta') mudou = true;
      else out.push(ped);
      continue;
    }
    usadas.add(k);
    if (ped.status === 'pedido') {
      out.push(ped);
      continue;
    }
    const novo: PedidoPeca = { ...ped, qtd: f.qtd, descricao: f.it.descricao, produtoId: f.it.produtoId, qualidade: f.it.qualidade || f.p?.qualidade, osNumero: f.os.numero };
    if (novo.qtd !== ped.qtd || novo.descricao !== ped.descricao || novo.produtoId !== ped.produtoId || novo.qualidade !== ped.qualidade || novo.osNumero !== ped.osNumero) {
      mudou = true;
      out.push(novo);
    } else out.push(ped);
  }
  const novos: PedidoPeca[] = [];
  for (const [k, f] of faltas) {
    if (usadas.has(k)) continue;
    mudou = true;
    novos.push({
      id: uid(), origem: 'os', osId: f.os.id, itemId: f.it.id, osNumero: f.os.numero, produtoId: f.it.produtoId, descricao: f.it.descricao,
      tipoPeca: f.p?.tipoPeca, qualidade: f.it.qualidade || f.p?.qualidade, modelo: `${f.os.aparelho.marca} ${f.os.aparelho.modelo}`.trim() || f.p?.modelo,
      qtd: f.qtd, status: 'falta', fornecedorId: f.p?.fornecedorId, criadoEm: agora,
    });
  }
  return mudou ? [...novos, ...out] : pedidos;
}
