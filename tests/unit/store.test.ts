import { beforeEach, describe, expect, it } from 'vitest';
import { useStore, totalOS, pagoOS, startAutoSave, caixaAberto } from '../../src/lib/store';
import { emptyDB } from '../../src/lib/defaults';
import { calcularAlertas } from '../../src/lib/alertas';
import { gerarDemo } from '../../src/lib/seed';
import type { OS, Produto, Usuario } from '../../src/lib/types';
import { nowISO, todayISO, uid } from '../../src/lib/format';

const admin: Usuario = { id: 'u1', nome: 'Admin', pin: '1234', role: 'admin', comissaoVenda: 0, comissaoServico: 0, ativo: true };
const S = () => useStore.getState();

const prod = (p: Partial<Produto>): Produto => ({
  id: uid(), sku: 'X', codigoBarras: '', nome: 'Item', categoria: 'acessorio', marca: '', modelo: '', custo: 10, preco: 50, estoque: 10, estoqueMin: 0,
  localizacao: '', fotos: [], descricao: '', noCatalogo: false, destaque: false, ativo: true, criadoEm: nowISO(), ...p,
});

const os = (p: Partial<OS> = {}): OS => ({
  id: uid(), numero: 0, criadaEm: nowISO(), atualizadaEm: nowISO(), clienteId: 'c1',
  aparelho: { tipo: 'celular', marca: 'Apple', modelo: 'iPhone 11', cor: '', imei: '', serial: '', senhaTipo: 'nenhuma', senha: '', padrao: [], acessorios: '', estado: '' },
  checklist: {}, defeito: 'Tela', laudo: '', observacoes: '', itens: [], desconto: 0, status: 'aberta', prioridade: 'normal', previsao: todayISO(),
  garantiaDias: 90, pagamentos: [], sinal: 0, historico: [], fotos: [], ...p,
});

beforeEach(() => {
  localStorage.clear();
  S().replaceAll({ ...emptyDB(), usuarios: [admin], clientes: [{ id: 'c1', nome: 'Ana', cpf: '', telefone: '11999990000', email: '', nascimento: '', endereco: '', cidade: '', observacoes: '', tags: [], origem: '', etapa: 'lead', criadoEm: nowISO(), interacoes: [] }] });
  S().login('u1');
});

describe('vendas', () => {
  it('baixa estoque, gera lançamentos por forma e evolui o cliente no funil', () => {
    const p = prod({ estoque: 5 });
    S().upsert('produtos', p);
    const v = S().registrarVenda({ clienteId: 'c1', vendedorId: 'u1', itens: [{ produtoId: p.id, descricao: p.nome, qtd: 2, preco: 50, custo: 10, garantiaDias: 90 }], subtotal: 100, desconto: 0, acrescimo: 0, total: 100, pagamentos: [{ forma: 'pix', valor: 60 }, { forma: 'crediario', valor: 40 }], obs: '' });
    expect(v.numero).toBe(1);
    expect(S().produtos[0].estoque).toBe(3);
    expect(S().movimentos[0]).toMatchObject({ tipo: 'venda', qtd: -2, ref: v.id });
    const lancs = S().lancamentos.filter((l) => l.ref === v.id);
    expect(lancs).toHaveLength(2);
    expect(lancs.find((l) => l.forma === 'crediario')).toMatchObject({ pago: false });
    expect(lancs.find((l) => l.forma === 'pix')).toMatchObject({ pago: true, valor: 60 });
    expect(S().clientes[0].etapa).toBe('cliente');
    S().registrarVenda({ clienteId: 'c1', itens: [], subtotal: 0, desconto: 0, acrescimo: 0, total: 0, pagamentos: [], obs: '' });
    S().registrarVenda({ clienteId: 'c1', itens: [], subtotal: 0, desconto: 0, acrescimo: 0, total: 0, pagamentos: [], obs: '' });
    expect(S().clientes[0].etapa).toBe('recorrente');
    expect(S().seq.venda).toBe(4);
  });

  it('aparelho na troca entra no estoque e o cancelamento estorna tudo', () => {
    const p = prod({ estoque: 1, categoria: 'aparelho', imei: '356789123456780' });
    S().upsert('produtos', p);
    const v = S().registrarVenda({ itens: [{ produtoId: p.id, descricao: 'iPhone', qtd: 1, preco: 3000, custo: 2000, garantiaDias: 90, imei: p.imei }], subtotal: 3000, desconto: 0, acrescimo: 0, total: 2000, pagamentos: [{ forma: 'pix', valor: 2000 }], troca: { descricao: 'iPhone 11 usado', imei: '', valor: 1000 }, obs: '' });
    const troca = S().produtos.find((x) => x.id === v.troca!.produtoId)!;
    expect(troca).toMatchObject({ estoque: 1, custo: 1000, condicao: 'seminovo' });
    expect(S().vendas[0].pagamentos.some((x) => x.forma === 'troca')).toBe(false); // troca é registrada no objeto troca
    S().cancelarVenda(v.id);
    expect(S().produtos.find((x) => x.id === p.id)!.estoque).toBe(1);
    expect(S().produtos.find((x) => x.id === troca.id)!.estoque).toBe(0);
    expect(S().lancamentos.filter((l) => l.ref === v.id)).toHaveLength(0);
    expect(S().vendas[0].status).toBe('cancelada');
    S().cancelarVenda(v.id); // idempotente
    expect(S().produtos.find((x) => x.id === p.id)!.estoque).toBe(1);
  });
});

describe('ordens de serviço', () => {
  it('numera, registra histórico e lança o sinal', () => {
    const a = S().salvarOS(os({ sinal: 50 }));
    const b = S().salvarOS(os());
    expect(a.numero).toBe(1000);
    expect(b.numero).toBe(1001);
    expect(a.historico).toHaveLength(1);
    expect(S().lancamentos.find((l) => l.ref === a.id)).toMatchObject({ valor: 50, categoria: 'Serviços' });
    expect(pagoOS(S().ordens.find((o) => o.id === a.id)!)).toBe(50);
  });

  it('baixa peças uma única vez e registra a entrega com pagamento', () => {
    const peca = prod({ categoria: 'peca', estoque: 4, custo: 100 });
    S().upsert('produtos', peca);
    const o = S().salvarOS(os({ itens: [{ id: 'i1', tipo: 'peca', produtoId: peca.id, descricao: 'Tela', qtd: 1, preco: 400, custo: 100 }, { id: 'i2', tipo: 'servico', descricao: 'MO', qtd: 1, preco: 100, custo: 0 }], desconto: 50 }));
    expect(totalOS(o)).toBe(450);
    S().statusOS(o.id, 'pronta');
    expect(S().produtos[0].estoque).toBe(3);
    S().statusOS(o.id, 'em_reparo');
    S().statusOS(o.id, 'pronta');
    expect(S().produtos[0].estoque).toBe(3);
    S().entregarOS(o.id, [{ forma: 'dinheiro', valor: 450 }]);
    const fim = S().ordens.find((x) => x.id === o.id)!;
    expect(fim.status).toBe('entregue');
    expect(fim.entregueEm).toBeTruthy();
    expect(fim.historico.map((h) => h.status)).toEqual(['aberta', 'pronta', 'em_reparo', 'pronta', 'entregue']);
    expect(S().lancamentos.find((l) => l.ref === o.id && l.forma === 'dinheiro')).toMatchObject({ valor: 450, pago: true });
  });
});

describe('caixa, CRM e alertas', () => {
  it('abre, movimenta e fecha o caixa', () => {
    S().abrirCaixa(100);
    expect(caixaAberto(S())).toMatchObject({ valorAbertura: 100 });
    S().movCaixa('sangria', 30, 'banco');
    S().movCaixa('suprimento', 10, 'troco');
    expect(caixaAberto(S())!.movimentos).toHaveLength(2);
    S().fecharCaixa(80);
    expect(caixaAberto(S())).toBeNull();
    expect(S().caixas[0]).toMatchObject({ valorFechamento: 80 });
  });

  it('registra interações e gera alertas de lembrete, OS atrasada e estoque baixo', () => {
    S().addInteracao('c1', { tipo: 'lembrete', texto: 'Ligar', lembreteEm: todayISO() });
    S().upsert('produtos', prod({ estoque: 1, estoqueMin: 3, nome: 'Cabo' }));
    S().salvarOS(os({ previsao: '2000-01-01' }));
    const a = calcularAlertas(S());
    expect(a.map((x) => x.tipo)).toEqual(expect.arrayContaining(['crm', 'estoque', 'os']));
  });
});

describe('persistência', () => {
  it('salva automaticamente e restaura com padrões novos mesclados', async () => {
    const parar = startAutoSave();
    useStore.setState({ hydrated: true });
    S().upsert('produtos', prod({ nome: 'Persistido' }));
    await new Promise((r) => setTimeout(r, 500));
    parar();
    const raw = JSON.parse(localStorage.getItem('celltech-db-v1')!);
    expect(raw.produtos[0].nome).toBe('Persistido');
    // simula banco antigo sem as configurações de IA
    delete raw.settings.ia;
    localStorage.setItem('celltech-db-v1', JSON.stringify(raw));
    S().replaceAll(emptyDB());
    await S().hydrate();
    expect(S().produtos[0].nome).toBe('Persistido');
    expect(S().settings.ia.modelo).toBe('claude-opus-5-5');
  });

  it('dados de demonstração são consistentes', () => {
    const d = gerarDemo(S(), admin);
    expect(d.clientes!.length).toBeGreaterThan(5);
    expect(d.ordens!.every((o) => d.clientes!.some((c) => c.id === o.clienteId))).toBe(true);
    expect(d.vendas!.every((v) => v.total >= 0)).toBe(true);
    expect(new Set(d.ordens!.map((o) => o.numero)).size).toBe(d.ordens!.length);
  });
});
