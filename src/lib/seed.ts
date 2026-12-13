import type { Cliente, DB, ItemVenda, Lancamento, OS, Produto, Usuario, Venda } from './types';
import { addDays, uid } from './format';
import { CHECKLIST_PADRAO } from './defaults';

/** Dados de demonstração para apresentar o sistema a clientes/compradores. */
export function gerarDemo(base: DB, admin: Usuario): Partial<DB> {
  const now = new Date();
  const ago = (d: number, h = 10) => {
    const x = new Date(now);
    x.setDate(x.getDate() - d);
    x.setHours(h, Math.floor(Math.random() * 59));
    return x.toISOString();
  };
  const usuarios: Usuario[] = [
    admin,
    { id: uid(), nome: 'Carla Mendes', pin: '1111', role: 'vendedor', comissaoVenda: 2, comissaoServico: 0, ativo: true },
    { id: uid(), nome: 'Rafael Souza', pin: '2222', role: 'tecnico', comissaoVenda: 0, comissaoServico: 10, ativo: true },
  ];
  const [, vend, tec] = usuarios;

  /** CPF fictício porém válido (dígitos verificadores certos) para a demonstração das notas fiscais. */
  const cpfDemo = (i: number) => {
    const b = String(100000000 + i * 12345679).slice(0, 9).split('').map(Number);
    const dv = (n: number[]) => {
      const r = (n.reduce((t, d, k) => t + d * (n.length + 1 - k), 0) * 10) % 11;
      return r === 10 ? 0 : r;
    };
    const d1 = dv(b);
    return [...b, d1, dv([...b, d1])].join('');
  };
  const nomes = [
    ['Ana Beatriz Lima', '11987654321'], ['Bruno Carvalho', '11976543210'], ['Juliana Rocha', '11965432109'],
    ['Marcos Vinícius', '11954321098'], ['Patrícia Gomes', '11943210987'], ['Diego Fernandes', '11932109876'],
    ['Larissa Martins', '11921098765'], ['Thiago Alves', '11910987654'], ['Fernanda Dias', '11998877665'],
    ['Gustavo Ribeiro', '11988776655'],
  ];
  const etapas: Cliente['etapa'][] = ['cliente', 'recorrente', 'vip', 'lead', 'negociacao', 'cliente', 'cliente', 'lead', 'recorrente', 'cliente'];
  const clientes: Cliente[] = nomes.map(([nome, tel], i) => ({
    id: uid(),
    nome,
    cpf: cpfDemo(i),
    telefone: tel,
    email: nome.split(' ')[0].toLowerCase() + '@email.com',
    nascimento: `199${i % 10}-${String((i % 12) + 1).padStart(2, '0')}-${String(((i * 3) % 27) + 1).padStart(2, '0')}`,
    endereco: `Rua das Flores, ${100 + i * 7}`,
    cidade: 'São Paulo',
    observacoes: '',
    tags: i % 3 === 0 ? ['iPhone'] : i % 3 === 1 ? ['Samsung'] : ['Acessórios'],
    origem: ['Instagram', 'Indicação', 'Google', 'Passou na loja'][i % 4],
    etapa: etapas[i],
    criadoEm: ago(60 - i * 4),
    interacoes: [],
  }));

  const P = (p: Partial<Produto>): Produto => ({
    id: uid(), sku: '', codigoBarras: '', nome: '', categoria: 'acessorio', marca: '', modelo: '', custo: 0, preco: 0, estoque: 0, estoqueMin: 0,
    localizacao: '', fotos: [], descricao: '', noCatalogo: false, destaque: false, ativo: true, criadoEm: ago(30), ...p,
  });
  let sku = 1;
  const S = () => 'P' + String(sku++).padStart(5, '0');
  const produtos: Produto[] = [
    P({ sku: S(), nome: 'iPhone 15 Pro Max 256GB Titânio Natural', categoria: 'aparelho', marca: 'Apple', modelo: 'iPhone 15 Pro Max', condicao: 'seminovo', armazenamento: '256GB', cor: 'Titânio Natural', bateria: 91, imei: '356789123456780', custo: 4800, preco: 6299, estoque: 1, garantiaDias: 90, noCatalogo: true, destaque: true, descricao: 'Impecável, sem marcas de uso. Acompanha cabo USB-C.' }),
    P({ sku: S(), nome: 'iPhone 14 128GB Meia-noite', categoria: 'aparelho', marca: 'Apple', modelo: 'iPhone 14', condicao: 'seminovo', armazenamento: '128GB', cor: 'Meia-noite', bateria: 88, imei: '353456789012348', custo: 2700, preco: 3499, estoque: 1, garantiaDias: 90, noCatalogo: true, destaque: true }),
    P({ sku: S(), nome: 'iPhone 13 128GB Azul', categoria: 'aparelho', marca: 'Apple', modelo: 'iPhone 13', condicao: 'seminovo', armazenamento: '128GB', cor: 'Azul', bateria: 85, imei: '352345678901235', custo: 2050, preco: 2699, estoque: 1, garantiaDias: 90, noCatalogo: true }),
    P({ sku: S(), nome: 'iPhone 16 128GB Preto (lacrado)', categoria: 'aparelho', marca: 'Apple', modelo: 'iPhone 16', condicao: 'novo', armazenamento: '128GB', cor: 'Preto', bateria: 100, imei: '357890123456785', custo: 5100, preco: 5999, estoque: 1, garantiaDias: 365, noCatalogo: true, destaque: true }),
    P({ sku: S(), nome: 'Galaxy S24 Ultra 256GB Titanium Gray', categoria: 'aparelho', marca: 'Samsung', modelo: 'Galaxy S24 Ultra', condicao: 'seminovo', armazenamento: '256GB', cor: 'Titanium Gray', bateria: 94, imei: '351234567890124', custo: 3900, preco: 4999, estoque: 1, garantiaDias: 90, noCatalogo: true }),
    P({ sku: S(), nome: 'Galaxy A55 5G 128GB Azul (novo)', categoria: 'aparelho', marca: 'Samsung', modelo: 'Galaxy A55', condicao: 'novo', armazenamento: '128GB', cor: 'Azul', bateria: 100, imei: '359876543210983', custo: 1550, preco: 1999, estoque: 2, garantiaDias: 365, noCatalogo: true }),
    P({ sku: S(), nome: 'Redmi Note 14 Pro 256GB', categoria: 'aparelho', marca: 'Xiaomi', modelo: 'Redmi Note 14 Pro', condicao: 'novo', armazenamento: '256GB', cor: 'Preto', bateria: 100, custo: 1350, preco: 1799, estoque: 3, garantiaDias: 365, noCatalogo: true }),
    P({ sku: S(), nome: 'Moto G85 5G 256GB', categoria: 'aparelho', marca: 'Motorola', modelo: 'Moto G85', condicao: 'vitrine', armazenamento: '256GB', cor: 'Grafite', bateria: 100, custo: 1150, preco: 1499, estoque: 1, garantiaDias: 180, noCatalogo: true }),
    P({ sku: S(), codigoBarras: '7891234567895', nome: 'Película 3D iPhone 15/16', tipoPeca: 'pelicula', modelo: 'iPhone 15/16', marca: 'Genérica', custo: 6, preco: 39.9, estoque: 42, estoqueMin: 15, localizacao: 'Gaveta A1', garantiaDias: 0 }),
    P({ sku: S(), codigoBarras: '7891234567901', nome: 'Capa Silicone MagSafe iPhone 15', tipoPeca: 'capinha', modelo: 'iPhone 15', marca: 'Genérica', custo: 18, preco: 79.9, estoque: 12, estoqueMin: 5, localizacao: 'Expositor', garantiaDias: 30 }),
    P({ sku: S(), codigoBarras: '7891234567918', nome: 'Carregador USB-C 20W', tipoPeca: 'carregador', marca: 'Genérica', custo: 22, preco: 89.9, estoque: 3, estoqueMin: 8, localizacao: 'Gaveta A3', garantiaDias: 90 }),
    P({ sku: S(), codigoBarras: '7891234567925', nome: 'Cabo USB-C / Lightning 1m', tipoPeca: 'cabo', marca: 'Genérica', custo: 9, preco: 49.9, estoque: 25, estoqueMin: 10, localizacao: 'Gaveta A3', garantiaDias: 90 }),
    P({ sku: S(), codigoBarras: '7891234567932', nome: 'Fone Bluetooth TWS', tipoPeca: 'fone', marca: 'Genérica', custo: 35, preco: 129.9, estoque: 7, estoqueMin: 4, garantiaDias: 90 }),
    P({ sku: S(), codigoBarras: '7891234567949', nome: 'Película Hydrogel Galaxy A32', tipoPeca: 'pelicula', modelo: 'Galaxy A32', marca: 'Genérica', custo: 4, preco: 29.9, estoque: 20, estoqueMin: 10, localizacao: 'Gaveta A1', garantiaDias: 0 }),
    P({ sku: S(), codigoBarras: '7891234567956', nome: 'Capinha anti-impacto Galaxy A32', tipoPeca: 'capinha', modelo: 'Galaxy A32', marca: 'Genérica', custo: 9, preco: 49.9, estoque: 2, estoqueMin: 4, localizacao: 'Expositor', garantiaDias: 30 }),
    P({ sku: S(), nome: 'Tela iPhone 11 (Incell)', categoria: 'peca', tipoPeca: 'tela', qualidade: 'Incell', marca: 'Apple', modelo: 'iPhone 11', custo: 120, preco: 0, estoque: 4, estoqueMin: 2, localizacao: 'Bancada - Caixa 2' }),
    P({ sku: S(), nome: 'Tela iPhone 13 OLED', categoria: 'peca', tipoPeca: 'tela', qualidade: 'OLED', marca: 'Apple', modelo: 'iPhone 13', custo: 420, preco: 0, estoque: 0, estoqueMin: 2, localizacao: 'Bancada - Caixa 2' }),
    P({ sku: S(), nome: 'Bateria iPhone 12/12 Pro', categoria: 'peca', tipoPeca: 'bateria', qualidade: 'Premium', marca: 'Apple', modelo: 'iPhone 12', custo: 85, preco: 0, estoque: 5, estoqueMin: 3, localizacao: 'Bancada - Caixa 1' }),
    P({ sku: S(), nome: 'Flex de carga iPhone XR', categoria: 'peca', tipoPeca: 'flex', marca: 'Apple', modelo: 'iPhone XR', custo: 35, preco: 0, estoque: 1, estoqueMin: 2, localizacao: 'Bancada - Caixa 3' }),
    P({ sku: S(), nome: 'Conector de carga Samsung A-series', categoria: 'peca', tipoPeca: 'conector', modelo: 'Galaxy A-series', marca: 'Samsung', custo: 12, preco: 0, estoque: 10, estoqueMin: 4, localizacao: 'Bancada - Caixa 3' }),
    P({ sku: S(), nome: 'Tela Galaxy A32 (Incell)', categoria: 'peca', tipoPeca: 'tela', qualidade: 'Incell', marca: 'Samsung', modelo: 'Galaxy A32', custo: 110, preco: 0, estoque: 1, estoqueMin: 1, localizacao: 'Bancada - Caixa 2' }),
    P({ sku: S(), nome: 'Bateria Moto G54', categoria: 'peca', tipoPeca: 'bateria', qualidade: 'Original', marca: 'Motorola', modelo: 'Moto G54', custo: 70, preco: 0, estoque: 2, estoqueMin: 1, localizacao: 'Bancada - Caixa 1' }),
    P({ sku: S(), nome: 'Câmera traseira iPhone 11', categoria: 'peca', tipoPeca: 'camera', qualidade: 'Retirada (usada)', marca: 'Apple', modelo: 'iPhone 11', custo: 90, preco: 0, estoque: 1, estoqueMin: 0, localizacao: 'Bancada - Caixa 4' }),
  ];
  const byName = (n: string) => produtos.find((p) => p.nome.startsWith(n))!;
  const fornecedores = [
    { id: uid(), nome: 'Distribuidora Peças Express', contato: 'Marcelo', telefone: '11955554444', cnpj: '', obs: 'Entrega em 24h' },
    { id: uid(), nome: 'Importadora Mobile Center', contato: 'Sandra', telefone: '11944443333', cnpj: '', obs: 'Aparelhos seminovos' },
  ];
  // peças e acessórios vêm da distribuidora de peças
  for (const p of produtos) if (p.categoria === 'peca' || p.categoria === 'acessorio') p.fornecedorId = fornecedores[0].id;

  // Vendas dos últimos 30 dias
  const vendas: Venda[] = [];
  const lancamentos: Lancamento[] = [];
  let numVenda = base.seq.venda;
  const acessorios = produtos.filter((p) => p.categoria === 'acessorio');
  for (let d = 29; d >= 0; d--) {
    const qtd = (d * 7) % 4;
    for (let k = 0; k < qtd; k++) {
      const a1 = acessorios[(d + k) % acessorios.length];
      const a2 = acessorios[(d + k + 2) % acessorios.length];
      const itens: ItemVenda[] = [a1, a2].map((p) => ({ produtoId: p.id, descricao: p.nome, qtd: 1, preco: p.preco, custo: p.custo, garantiaDias: p.garantiaDias || 0 }));
      const big = d % 6 === 0 && k === 0;
      if (big) itens.push({ descricao: 'iPhone 12 64GB Branco (seminovo)', qtd: 1, preco: 2199, custo: 1650, garantiaDias: 90 });
      const subtotal = itens.reduce((s, i) => s + i.preco * i.qtd, 0);
      const forma = (['pix', 'credito', 'dinheiro', 'debito'] as const)[(d + k) % 4];
      const data = ago(d, 10 + k * 2);
      const v: Venda = {
        id: uid(), numero: numVenda++, data, clienteId: clientes[(d + k) % clientes.length].id, vendedorId: vend.id,
        itens, subtotal, desconto: 0, acrescimo: 0, total: subtotal, pagamentos: [{ forma, valor: subtotal, parcelas: forma === 'credito' ? 3 : 1 }], status: 'concluida', obs: '',
      };
      vendas.push(v);
      lancamentos.push({ id: uid(), tipo: 'receita', descricao: `Venda nº ${v.numero}`, categoria: 'Vendas', valor: subtotal, data: data.slice(0, 10), vencimento: data.slice(0, 10), pago: true, forma, ref: v.id });
    }
  }

  // Ordens de serviço em vários estágios
  const mkOS = (i: number, p: Partial<OS>): OS => {
    const criada = ago(p.status === 'entregue' ? 12 - i : 4 - (i % 4), 9 + i);
    return {
      id: uid(), numero: base.seq.os + i, criadaEm: criada, atualizadaEm: criada, clienteId: clientes[i % clientes.length].id,
      tecnicoId: tec.id, atendenteId: vend.id,
      aparelho: { tipo: 'celular', marca: 'Apple', modelo: 'iPhone 11', cor: 'Preto', imei: '', serial: '', senhaTipo: 'pin', senha: '1234', padrao: [], acessorios: 'Sem acessórios', estado: 'Riscos leves na carcaça' },
      checklist: Object.fromEntries(CHECKLIST_PADRAO.map((c) => [c, 'ok'])),
      defeito: '', laudo: '', observacoes: '', itens: [], desconto: 0, status: 'aberta', prioridade: 'normal',
      previsao: addDays(criada, 3).slice(0, 10), garantiaDias: 90, pagamentos: [], sinal: 0,
      historico: [{ data: criada, status: 'aberta', texto: 'Ordem de serviço aberta' }], fotos: [],
      ...p,
    };
  };
  const tela11 = byName('Tela iPhone 11');
  const bat12 = byName('Bateria iPhone 12');
  const tela13 = byName('Tela iPhone 13');
  const conectorA = byName('Conector de carga Samsung');
  const ordens: OS[] = [
    mkOS(0, { defeito: 'Tela quebrada após queda, touch funcionando parcialmente.', status: 'em_reparo', laudo: 'Display danificado. Substituição da tela.', checklist: { ...Object.fromEntries(CHECKLIST_PADRAO.map((c) => [c, 'ok'])), 'Tela / Display': 'defeito', Touch: 'defeito' },
      itens: [{ id: uid(), tipo: 'peca', produtoId: tela11.id, descricao: 'Tela iPhone 11 (Incell)', qtd: 1, preco: 389, custo: tela11.custo, qualidade: 'Incell' }, { id: uid(), tipo: 'servico', descricao: 'Mão de obra — troca de tela', qtd: 1, preco: 60, custo: 0 }] }),
    mkOS(1, { aparelho: { tipo: 'celular', marca: 'Apple', modelo: 'iPhone 12', cor: 'Branco', imei: '', serial: '', senhaTipo: 'nenhuma', senha: '', padrao: [], acessorios: 'Capinha', estado: 'Bom estado' }, defeito: 'Bateria descarregando muito rápido, saúde 72%.', status: 'pronta', laudo: 'Bateria com 72% de saúde e 980 ciclos. Substituída.',
      itens: [{ id: uid(), tipo: 'peca', produtoId: bat12.id, descricao: 'Bateria iPhone 12', qtd: 1, preco: 299, custo: bat12.custo, qualidade: 'Premium', baixado: 1 }], estoqueBaixado: true }),
    mkOS(2, { aparelho: { tipo: 'celular', marca: 'Samsung', modelo: 'Galaxy A32', cor: 'Preto', imei: '', serial: '', senhaTipo: 'padrao', senha: '', padrao: [1, 2, 3, 5, 7, 8, 9], acessorios: '', estado: '' }, defeito: 'Não carrega, só funciona com cabo em posição específica.', status: 'orcamento', laudo: 'Conector de carga com mau contato. Necessária substituição.',
      itens: [{ id: uid(), tipo: 'peca', produtoId: conectorA.id, descricao: 'Conector de carga Samsung A-series', qtd: 1, preco: 69, custo: conectorA.custo }, { id: uid(), tipo: 'servico', descricao: 'Mão de obra — troca do conector', qtd: 1, preco: 80, custo: 0 }] }),
    mkOS(3, { aparelho: { tipo: 'celular', marca: 'Apple', modelo: 'iPhone XR', cor: 'Vermelho', imei: '', serial: '', senhaTipo: 'pin', senha: '000000', padrao: [], acessorios: '', estado: '' }, defeito: 'Reinicia sozinho a cada 3 minutos.', status: 'analise', prioridade: 'urgente', laudo: 'Panic log: Missing sensor(s): mic1 — flex de carga.' }),
    mkOS(4, { aparelho: { tipo: 'celular', marca: 'Motorola', modelo: 'Moto G54', cor: 'Azul', imei: '', serial: '', senhaTipo: 'nenhuma', senha: '', padrao: [], acessorios: '', estado: '' }, defeito: 'Câmera traseira não foca.', status: 'aguardando_peca', laudo: 'Módulo da câmera traseira com defeito no foco. Peça encomendada.',
      // peça que a loja não tem cadastrada: vai sozinha para a lista de pedidos
      itens: [{ id: uid(), tipo: 'peca', descricao: 'Câmera traseira Moto G54', qtd: 1, preco: 189, custo: 0 }, { id: uid(), tipo: 'servico', descricao: 'Mão de obra — troca da câmera', qtd: 1, preco: 60, custo: 0 }] }),
    mkOS(5, { aparelho: { tipo: 'celular', marca: 'Apple', modelo: 'iPhone 13', cor: 'Rosa', imei: '', serial: '', senhaTipo: 'pin', senha: '4321', padrao: [], acessorios: '', estado: '' }, defeito: 'Tela com manchas verdes e touch falhando.', status: 'aberta', laudo: 'Display OLED danificado. Troca da tela.',
      // peça cadastrada mas sem estoque: também vai para a lista de pedidos
      itens: [{ id: uid(), tipo: 'peca', produtoId: tela13.id, descricao: 'Tela iPhone 13 OLED', qtd: 1, preco: 899, custo: tela13.custo, qualidade: 'OLED' }, { id: uid(), tipo: 'servico', descricao: 'Mão de obra — troca de tela', qtd: 1, preco: 80, custo: 0 }] }),
    mkOS(6, { defeito: 'Troca de tela', status: 'entregue', laudo: 'Tela substituída.', itens: [{ id: uid(), tipo: 'servico', descricao: 'Troca de tela iPhone 11', qtd: 1, preco: 449, custo: 120 }], estoqueBaixado: true, pagamentos: [{ forma: 'pix', valor: 449 }], entregueEm: ago(8) }),
    mkOS(7, { aparelho: { tipo: 'celular', marca: 'Xiaomi', modelo: 'Redmi Note 13', cor: 'Preto', imei: '', serial: '', senhaTipo: 'nenhuma', senha: '', padrao: [], acessorios: '', estado: '' }, defeito: 'Software travado na logo (bootloop).', status: 'entregue', laudo: 'Reinstalação da ROM oficial via Mi Flash.', itens: [{ id: uid(), tipo: 'servico', descricao: 'Reinstalação de software', qtd: 1, preco: 120, custo: 0 }], estoqueBaixado: true, pagamentos: [{ forma: 'dinheiro', valor: 120 }], entregueEm: ago(5) }),
  ];
  for (const o of ordens.filter((x) => x.status === 'entregue')) {
    const total = o.itens.reduce((s, i) => s + i.preco * i.qtd, 0);
    lancamentos.push({ id: uid(), tipo: 'receita', descricao: `OS nº ${o.numero}`, categoria: 'Serviços', valor: total, data: o.entregueEm!.slice(0, 10), vencimento: o.entregueEm!.slice(0, 10), pago: true, forma: o.pagamentos[0].forma, ref: o.id });
  }
  lancamentos.push(
    { id: uid(), tipo: 'despesa', descricao: 'Aluguel da loja', categoria: 'Aluguel', valor: 2800, data: ago(10).slice(0, 10), vencimento: ago(10).slice(0, 10), pago: true, forma: 'pix' },
    { id: uid(), tipo: 'despesa', descricao: 'Energia elétrica', categoria: 'Contas', valor: 420, data: ago(3).slice(0, 10), vencimento: addDays(now.toISOString(), 5).slice(0, 10), pago: false },
    { id: uid(), tipo: 'despesa', descricao: 'Compra de peças — fornecedor', categoria: 'Fornecedores', valor: 1350, data: ago(6).slice(0, 10), vencimento: addDays(now.toISOString(), 12).slice(0, 10), pago: false },
  );

  return {
    usuarios,
    clientes,
    produtos,
    vendas: vendas.reverse(),
    ordens,
    lancamentos,
    fornecedores,
    seq: { os: base.seq.os + ordens.length, venda: numVenda, sku, compra: 1 },
  };
}
