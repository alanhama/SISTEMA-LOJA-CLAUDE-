import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../../src/lib/store';
import { emptyDB } from '../../src/lib/defaults';
import { casarItensCompra } from '../../src/lib/compras';
import { precoPorMargem, servePara } from '../../src/lib/pecas';
import { FERRAMENTAS } from '../../src/ai/tools';
import type { OS, Produto, Usuario } from '../../src/lib/types';
import { nowISO, todayISO, uid } from '../../src/lib/format';

const admin: Usuario = { id: 'u1', nome: 'Admin', pin: '1234', role: 'admin', comissaoVenda: 0, comissaoServico: 0, ativo: true };
const S = () => useStore.getState();
const prod = (p: Partial<Produto>): Produto => ({
  id: uid(), sku: 'PC00001', codigoBarras: '', nome: 'Tela iPhone 11 (Incell)', categoria: 'peca', tipoPeca: 'tela', qualidade: 'Incell', marca: '', modelo: 'iPhone 11',
  custo: 100, preco: 250, estoque: 2, estoqueMin: 0, localizacao: '', fotos: [], descricao: '', noCatalogo: false, destaque: false, ativo: true, criadoEm: nowISO(), ...p,
});
const os = (p: Partial<OS> = {}): OS => ({
  id: uid(), numero: 0, criadaEm: nowISO(), atualizadaEm: nowISO(), clienteId: 'c1',
  aparelho: { tipo: 'celular', marca: 'Samsung', modelo: 'Galaxy A32', cor: '', imei: '', serial: '', senhaTipo: 'nenhuma', senha: '', padrao: [], acessorios: '', estado: '' },
  checklist: {}, defeito: '', laudo: '', observacoes: '', itens: [], desconto: 0, status: 'aberta', prioridade: 'normal', previsao: todayISO(),
  garantiaDias: 90, pagamentos: [], sinal: 0, historico: [], fotos: [], ...p,
});

beforeEach(() => {
  S().replaceAll({ ...emptyDB(), usuarios: [admin] });
  useStore.setState({ hydrated: true });
  S().login('u1');
});

describe('peça certa para o modelo', () => {
  it('iPhone 11 não pega peça de iPhone 11 Pro; acentos e maiúsculas não importam', () => {
    expect(servePara({ nome: 'Tela iPhone 11 (Incell)', modelo: 'iPhone 11' }, 'iphone 11')).toBe(true);
    expect(servePara({ nome: 'Tela iPhone 11 Pro OLED', modelo: 'iPhone 11 Pro' }, 'iPhone 11')).toBe(false);
    expect(servePara({ nome: 'Tela iPhone 11 Pro OLED', modelo: 'iPhone 11 Pro' }, 'iPhone 11 Pro')).toBe(true);
    expect(servePara({ nome: 'Câmera Galaxy A32', modelo: '' }, 'Galaxy A32')).toBe(true);
    expect(servePara({ nome: 'Bateria Galaxy A325', modelo: '' }, 'Galaxy A32')).toBe(false);
  });
  it('preço pela margem arredonda para cima', () => {
    expect(precoPorMargem(100, 100)).toBe(200);
    expect(precoPorMargem(33.3, 50)).toBe(50);
    expect(precoPorMargem(0, 100)).toBe(0);
  });
});

describe('compra do fornecedor', () => {
  it('soma no que existe, cadastra o novo pela margem e quita a lista de pedidos', () => {
    const tela = prod({ estoque: 2, custo: 100 });
    S().upsert('produtos', tela);
    S().setSettings((s) => ({ ...s, estoque: { margemPadraoPct: 80 } }));
    const o = S().salvarOS(os({ itens: [{ id: 'i1', tipo: 'peca', descricao: 'Bateria Galaxy A32', qtd: 1, preco: 150, custo: 0 }] }));
    expect(S().pedidos).toHaveLength(1);
    const r = S().registrarCompraFornecedor({
      fornecedor: 'Distribuidora Nova', documento: 'NF 123',
      itens: [
        { descricao: 'TELA IPHONE 11 INCELL', quantidade: 3, custo_unitario: 120, tipo_peca: 'tela', qualidade: 'Incell' },
        { descricao: 'Bateria Galaxy A32', quantidade: 2, custo_unitario: 50, tipo_peca: 'bateria', modelo: 'Galaxy A32' },
      ],
    });
    expect(r.duvidas).toHaveLength(0);
    expect(r.somados[0]).toMatchObject({ nome: 'Tela iPhone 11 (Incell)', quantidade: 3, estoque_atual: 5, custo_medio: 112, preco: 250 });
    expect(r.cadastrados[0]).toMatchObject({ nome: 'Bateria Galaxy A32', quantidade: 2, preco: 90 });
    const bat = S().produtos.find((p) => p.nome === 'Bateria Galaxy A32')!;
    expect(bat).toMatchObject({ estoque: 2, tipoPeca: 'bateria', categoria: 'peca' });
    expect(r.pedidos_quitados).toEqual([{ descricao: 'Bateria Galaxy A32', os: o.numero }]);
    expect(S().ordens.find((x) => x.id === o.id)!.itens[0].produtoId).toBe(bat.id); // a peça da OS agora é a do estoque
    expect(S().fornecedores.map((f) => f.nome)).toContain('Distribuidora Nova');
    expect(S().pedidos.filter((p) => p.status !== 'recebido')).toHaveLength(0);
  });

  it('item parecido com dois produtos: não grava nada e pergunta', () => {
    S().upsert('produtos', prod({ nome: 'Película 3D iPhone 13', tipoPeca: 'pelicula', categoria: 'acessorio', qualidade: undefined }));
    S().upsert('produtos', prod({ nome: 'Película iPhone 13 Privacidade', tipoPeca: 'pelicula', categoria: 'acessorio', qualidade: undefined }));
    const antes = JSON.stringify(S().produtos);
    const r = S().registrarCompraFornecedor({ itens: [{ descricao: 'Película iPhone 13', quantidade: 10, custo_unitario: 3 }] });
    expect(r.duvidas[0].candidatos).toHaveLength(2);
    expect(JSON.stringify(S().produtos)).toBe(antes);
    expect(casarItensCompra(S().produtos, [{ descricao: 'Película iPhone 13', quantidade: 10, custo_unitario: 3, produto_id: S().produtos[0].id }], 100)[0].acao).toBe('somar');
  });

  it('ferramenta da IA: resumo para aprovar e gravação', () => {
    S().upsert('produtos', prod({}));
    const f = FERRAMENTAS.find((x) => x.name === 'dar_entrada_compra_fornecedor')!;
    const input = { fornecedor: 'Peças Express', itens: [{ descricao: 'Tela iPhone 11 (Incell)', quantidade: 1, custo_unitario: 90 }, { descricao: 'Capinha anti-impacto A32', quantidade: 5, custo_unitario: 8, tipo_peca: 'capinha' }] };
    expect(f.resumo!(input)).toMatch(/soma em "Tela iPhone 11 \(Incell\)"[\s\S]*novo → venda R\$\s16,00/);
    const r = f.run(input, { usuario: admin, navegar: () => {} } as never) as { ok: boolean; cadastrados: { nome: string }[] };
    expect(r.ok).toBe(true);
    expect(S().produtos.find((p) => p.nome === 'Capinha anti-impacto A32')).toMatchObject({ categoria: 'acessorio', estoque: 5, preco: 16 });
  });
});
