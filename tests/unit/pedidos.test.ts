import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../../src/lib/store';
import { emptyDB } from '../../src/lib/defaults';
import { recalcularPedidos } from '../../src/lib/pecas';
import type { OS, Produto, Usuario } from '../../src/lib/types';
import { nowISO, todayISO, uid } from '../../src/lib/format';

const admin: Usuario = { id: 'u1', nome: 'Admin', pin: '1234', role: 'admin', comissaoVenda: 0, comissaoServico: 0, ativo: true };
const S = () => useStore.getState();
const prod = (p: Partial<Produto>): Produto => ({
  id: uid(), sku: 'X', codigoBarras: '', nome: 'Tela iPhone 11', categoria: 'peca', marca: '', modelo: '', custo: 100, preco: 0, estoque: 1, estoqueMin: 0,
  localizacao: '', fotos: [], descricao: '', noCatalogo: false, destaque: false, ativo: true, criadoEm: nowISO(), ...p,
});
const os = (p: Partial<OS> = {}): OS => ({
  id: uid(), numero: 0, criadaEm: nowISO(), atualizadaEm: nowISO(), clienteId: 'c1',
  aparelho: { tipo: 'celular', marca: 'Apple', modelo: 'iPhone 11', cor: '', imei: '', serial: '', senhaTipo: 'nenhuma', senha: '', padrao: [], acessorios: '', estado: '' },
  checklist: {}, defeito: 'Tela', laudo: '', observacoes: '', itens: [], desconto: 0, status: 'aberta', prioridade: 'normal', previsao: todayISO(),
  garantiaDias: 90, pagamentos: [], sinal: 0, historico: [], fotos: [], ...p,
});
const peca = (produtoId: string | undefined, descricao = 'Tela iPhone 11', qtd = 1) => ({ id: uid(), tipo: 'peca' as const, produtoId, descricao, qtd, preco: 300, custo: 100 });
const est = (id: string) => S().produtos.find((p) => p.id === id)!.estoque;

beforeEach(() => {
  S().replaceAll({ ...emptyDB(), usuarios: [admin] });
  useStore.setState({ hydrated: true });
  S().login('u1');
});

describe('estoque de peças da OS', () => {
  it('baixa ao ficar pronta, devolve ao cancelar e ao tirar a peça da OS', () => {
    const tela = prod({ estoque: 3 });
    S().upsert('produtos', tela);
    const o = S().salvarOS(os({ itens: [peca(tela.id)] }));
    expect(est(tela.id)).toBe(3); // em aberto: ainda não sai
    S().statusOS(o.id, 'pronta');
    expect(est(tela.id)).toBe(2);
    S().statusOS(o.id, 'em_reparo');
    S().statusOS(o.id, 'pronta');
    expect(est(tela.id)).toBe(2); // não baixa duas vezes
    S().statusOS(o.id, 'cancelada');
    expect(est(tela.id)).toBe(3); // cancelou: volta
    // OS pronta que perde a peça devolve ao estoque; peça nova numa OS pronta já sai na hora
    const o2 = S().salvarOS(os({ itens: [peca(tela.id)] }));
    S().statusOS(o2.id, 'pronta');
    expect(est(tela.id)).toBe(2);
    const atual = S().ordens.find((x) => x.id === o2.id)!;
    S().salvarOS({ ...atual, itens: [] });
    expect(est(tela.id)).toBe(3);
    S().salvarOS({ ...S().ordens.find((x) => x.id === o2.id)!, itens: [peca(tela.id, 'Tela iPhone 11', 2)] });
    expect(est(tela.id)).toBe(1);
  });

  it('OS antiga (marcada como baixada na OS inteira) não baixa de novo', () => {
    const tela = prod({ estoque: 5 });
    S().upsert('produtos', tela);
    const velha = os({ status: 'pronta', estoqueBaixado: true, itens: [{ ...peca(tela.id), baixado: undefined }] });
    S().upsert('ordens', velha);
    S().statusOS(velha.id, 'entregue');
    expect(est(tela.id)).toBe(5);
  });
});

describe('lista de pedidos', () => {
  it('peça sem estoque ou não cadastrada entra sozinha na lista; o estoque vai para a OS mais antiga', () => {
    const tela = prod({ estoque: 1, fornecedorId: 'f1' });
    S().upsert('produtos', tela);
    const a = S().salvarOS(os({ numero: 1, criadaEm: '2026-01-01T10:00:00Z', itens: [peca(tela.id)] }));
    expect(S().pedidos).toHaveLength(0); // tem 1 no estoque
    const b = S().salvarOS(os({ criadaEm: '2026-01-02T10:00:00Z', itens: [peca(tela.id), peca(undefined, 'Bateria Moto G54')] }));
    const lista = S().pedidos;
    expect(lista).toHaveLength(2);
    expect(lista.every((p) => p.status === 'falta' && p.osId === b.id)).toBe(true);
    expect(lista.find((p) => p.produtoId === tela.id)).toMatchObject({ qtd: 1, fornecedorId: 'f1', modelo: 'Apple iPhone 11' });
    expect(lista.find((p) => !p.produtoId)?.descricao).toBe('Bateria Moto G54');
    // a OS mais antiga foi cancelada: a tela dela fica livre e deixa de faltar para a outra
    S().statusOS(a.id, 'cancelada');
    expect(S().pedidos.map((p) => p.descricao)).toEqual(['Bateria Moto G54']);
  });

  it('pedido feito e peça que chegou: entra no estoque, vincula a OS e sai da lista de falta', () => {
    const o = S().salvarOS(os({ itens: [peca(undefined, 'Tela Galaxy A32 Incell')] }));
    const [ped] = S().pedidos;
    S().marcarPedido([ped.id], 'f9');
    expect(S().pedidos[0]).toMatchObject({ status: 'pedido', fornecedorId: 'f9' });
    const novo = S().receberPedido(ped.id, { qtd: 1, custo: 120 })!;
    expect(novo).toMatchObject({ nome: 'Tela Galaxy A32 Incell', categoria: 'peca', estoque: 1, custo: 120 });
    expect(S().ordens.find((x) => x.id === o.id)!.itens[0].produtoId).toBe(novo.id);
    expect(S().pedidos).toHaveLength(1);
    expect(S().pedidos[0].status).toBe('recebido');
    // pronta: a peça recebida sai do estoque
    S().statusOS(o.id, 'pronta');
    expect(est(novo.id)).toBe(0);
    expect(S().pedidos.filter((p) => p.status !== 'recebido')).toHaveLength(0);
  });

  it('entrada no estoque resolve a falta sem pedido; item manual fica até tirar', () => {
    const tela = prod({ estoque: 0 });
    S().upsert('produtos', tela);
    S().salvarOS(os({ itens: [peca(tela.id)] }));
    expect(S().pedidos).toHaveLength(1);
    S().movimentar(tela.id, 2, 'entrada');
    expect(S().pedidos).toHaveLength(0);
    const m = S().addPedido({ descricao: 'Película 3D iPhone 13', qtd: 10 });
    S().movimentar(tela.id, 1, 'entrada');
    expect(S().pedidos.map((p) => p.id)).toEqual([m.id]);
    S().remove('pedidos', m.id);
    expect(S().pedidos).toHaveLength(0);
  });

  it('nada mudou: devolve a mesma lista (não regrava)', () => {
    const lista = S().pedidos;
    expect(recalcularPedidos(S().ordens, S().produtos, lista, nowISO())).toBe(lista);
  });
});
