import type { CompraUsado, OS, Produto, Venda } from '../lib/types';
import { useStore, pagoOS, totalOS } from '../lib/store';
import { toast } from '../components/ui';
import { padNum } from '../lib/format';
import { imprimir, imprimirDireto } from './engine';
import * as T from './templates';

const ctx = () => {
  const s = useStore.getState();
  return { settings: s.settings, clientes: s.clientes, usuarios: s.usuarios };
};
const osAtual = (os: OS) => useStore.getState().ordens.find((o) => o.id === os.id) || os;

// direto = imprime na impressora configurada em Impressoras, sem pré-visualização nem perguntas
export const imprimirOS = (os: OS, direto = false) =>
  (direto ? imprimirDireto : imprimir)('os', `OS ${padNum(os.numero)}`, (fmt, pg) => T.docOS(ctx(), osAtual(os), fmt, pg), ['a4', 'termica']);

export const imprimirEtiquetaOS = (os: OS, direto = false) =>
  (direto ? imprimirDireto : imprimir)('etiqueta', `Etiqueta OS ${padNum(os.numero)}`, (_f, pg) => T.docEtiquetaOS(ctx(), osAtual(os), pg), ['etiqueta']);

export const imprimirGarantiaOS = (os: OS, direto = false) =>
  (direto ? imprimirDireto : imprimir)('garantia', `Garantia OS ${padNum(os.numero)}`, (fmt, pg) => T.docGarantiaOS(ctx(), osAtual(os), fmt, pg), ['a4', 'termica']);

export const imprimirCupom = (v: Venda, direto = false) =>
  (direto ? imprimirDireto : imprimir)('cupom', `Cupom ${padNum(v.numero)}`, (_f, pg) => T.docCupom(ctx(), v, pg));

export const imprimirRecibo = (v: Venda) =>
  imprimir('recibo', `Recibo ${padNum(v.numero)}`, (_f, pg) => T.docRecibo(ctx(), v, pg), ['a4']);

export const imprimirGarantiaVenda = (v: Venda) =>
  imprimir('garantia', `Garantia venda ${padNum(v.numero)}`, (fmt, pg) => T.docGarantiaVenda(ctx(), v, fmt, pg), ['a4', 'termica']);

export const imprimirEtiquetaProduto = (p: Produto) =>
  imprimir('etiquetaProduto', `Etiqueta ${p.sku}`, (_f, pg) => T.docEtiquetaProduto(ctx(), p, pg), ['etiqueta']);

export const imprimirCatalogo = (produtos: Produto[]) =>
  imprimir('catalogo', 'Catálogo de produtos', (_f, pg) => T.docCatalogo(ctx(), produtos, pg), ['a4']);

export const imprimirTermoCompra = (c: CompraUsado) =>
  imprimir('recibo', `Termo de compra ${padNum(c.numero)}`, (_f, pg) => T.docTermoCompra(ctx(), c, useStore.getState().produtos.find((p) => p.id === c.produtoId), pg), ['a4']);

/**
 * Botão "Garantia" da OS: imprimir a garantia é o fim do atendimento — a OS vira ENTREGUE e o que faltava pagar é
 * registrado como pago (dinheiro), sem perguntar nada; depois a garantia sai direto na impressora configurada.
 */
export function entregarEImprimirGarantia(os: OS) {
  const s = useStore.getState();
  const atual = osAtual(os);
  if (atual.status === 'cancelada') return toast.error('OS cancelada não tem garantia.');
  if (atual.status !== 'entregue') {
    const restante = Math.max(0, Math.round((totalOS(atual) - pagoOS(atual)) * 100) / 100);
    s.entregarOS(atual.id, restante > 0 ? [{ forma: 'dinheiro', valor: restante }] : []);
    toast.success(`OS ${padNum(atual.numero)} entregue${restante > 0 ? ' e paga' : ''}.`);
  }
  return imprimirGarantiaOS(osAtual(os), true);
}
