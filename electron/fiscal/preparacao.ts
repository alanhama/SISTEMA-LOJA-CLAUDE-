/**
 * Prepara a nota a partir do que já existe no sistema (venda, OS, compra de usado, devolução) — sem cadastro
 * paralelo. Devolve a nota no formato neutro + a lista do que falta (pendências), em linguagem simples.
 * Regras usadas (confirmadas em fontes oficiais/secundárias, ver MEMORIA-DO-PROJETO.md › Módulo fiscal):
 *  - NFC-e (modelo 65): só consumidor final, dentro do estado, destinatário não contribuinte; acima de
 *    R$ 200.000 é obrigatória a NF-e (Ajuste SINIEF 19/16).
 *  - Conserto: mão de obra = serviço (ISS, NFS-e); peças empregadas = mercadoria (ICMS, NF-e/NFC-e)
 *    — LC 116/2003, item 14.01 "(exceto peças e partes empregadas, que ficam sujeitas ao ICMS)".
 *  - Compra de usado de pessoa física: NF-e de ENTRADA emitida pela própria loja (não é venda).
 *  - Devolução: NF-e de entrada com finalidade 4 referenciando a chave da nota de venda.
 * CFOP, CST/CSOSN, NCM e alíquotas NUNCA são inventados: vêm dos perfis confirmados pelo contador e do
 * cadastro do produto. Sem eles, a pendência explica o que falta.
 */
import type { EmpresaFiscal, EnderecoFiscal, ItemNota, ModeloDoc, NotaMercadoria, NotaServico, Operacao, PagamentoNota, Pendencia, PerfilFiscal, Pessoa } from './tipos';
import { cepValido, cestValido, cnpjValido, cpfValido, ncmValido, problemasPerfil, soDigitos } from './validacao';

export interface ProdutoIn {
  id: string;
  nome: string;
  sku: string;
  categoria: string;
  condicao?: string;
  codigoBarras?: string;
  fiscal?: { ncm?: string; cest?: string; origem?: string; unidade?: string; perfilId?: string };
}

export interface ClienteIn {
  nome: string;
  documento?: string;
  email?: string;
  telefone?: string;
  inscricaoEstadual?: string;
  endereco?: EnderecoFiscal;
}

export interface VendaIn {
  id: string;
  numero: number;
  data: string;
  itens: { produtoId?: string; descricao: string; qtd: number; preco: number; imei?: string }[];
  subtotal: number;
  desconto: number;
  pagamentos: { forma: string; valor: number }[];
}

export interface OSIn {
  id: string;
  numero: number;
  itens: { id: string; tipo: 'servico' | 'peca'; produtoId?: string; descricao: string; qtd: number; preco: number }[];
  desconto: number;
  aparelho: { marca: string; modelo: string; imei?: string };
  pagamentos: { forma: string; valor: number }[];
}

export interface CompraIn {
  id: string;
  numero: number;
  data: string;
  vendedor: ClienteIn;
  produto: ProdutoIn;
  descricao: string;
  imei?: string;
  valor: number;
  formaPagamento: string;
}

export interface Preparo<N> {
  nota?: N;
  origemItens: string[];
  pendencias: Pendencia[];
  avisos: string[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
export const USADOS = ['seminovo', 'recondicionado', 'usado'];

/** Código do meio de pagamento do leiaute NF-e/NFC-e (tPag). */
export const FORMA_TPAG: Record<string, { codigo: string; descricao?: string }> = {
  dinheiro: { codigo: '01' },
  credito: { codigo: '03' },
  debito: { codigo: '04' },
  crediario: { codigo: '05' },
  pix: { codigo: '17' },
  troca: { codigo: '99', descricao: 'Aparelho usado recebido como parte do pagamento' },
};

function pessoa(c: ClienteIn | undefined): { p?: Pessoa; problemas: string[] } {
  if (!c) return { problemas: [] };
  const d = soDigitos(c.documento);
  const problemas: string[] = [];
  const p: Pessoa = { nome: c.nome.trim(), email: c.email, telefone: c.telefone, endereco: c.endereco, inscricaoEstadual: soDigitos(c.inscricaoEstadual) || undefined };
  if (d.length === 11) cpfValido(d) ? (p.cpf = d) : problemas.push(`O CPF ${c.documento} do cliente não é válido.`);
  else if (d.length === 14) cnpjValido(d) ? (p.cnpj = d) : problemas.push(`O CNPJ ${c.documento} do cliente não é válido.`);
  else if (d) problemas.push(`O documento "${c.documento}" do cliente não é CPF (11 números) nem CNPJ (14 números).`);
  return { p, problemas };
}

const enderecoCompleto = (e?: EnderecoFiscal) => !!e && !!e.logradouro?.trim() && !!e.numero?.trim() && !!e.bairro?.trim() && !!e.municipio?.trim() && !!e.uf && cepValido(e.cep);

/** Perfil fiscal confirmado para a operação e o produto (o do produto tem prioridade). */
export function perfilPara(e: EmpresaFiscal, op: Operacao, prod?: ProdutoIn): PerfilFiscal | undefined {
  const usado = !!prod?.condicao && USADOS.includes(prod.condicao);
  const validos = e.perfis.filter((p) => p.operacao === op && !problemasPerfil(p, e.regime).length);
  if (prod?.fiscal?.perfilId) {
    const p = validos.find((x) => x.id === prod.fiscal!.perfilId);
    if (p) return p;
  }
  const cabe = validos.filter((p) => (!p.categorias.length || (prod && p.categorias.includes(prod.categoria))) && (!p.somenteUsados || usado));
  // o mais específico primeiro: só-usados, depois com categorias, depois genérico
  return cabe.sort((a, b) => Number(!!b.somenteUsados) - Number(!!a.somenteUsados) || b.categorias.length - a.categorias.length)[0];
}

/** Rateia o desconto da venda/OS entre os itens (o último fica com o resto dos centavos). */
function ratearDesconto(valores: number[], desconto: number) {
  const total = valores.reduce((t, v) => t + v, 0);
  if (!desconto || !total) return valores.map(() => 0);
  let resto = r2(desconto);
  return valores.map((v, i) => {
    if (i === valores.length - 1) return r2(resto);
    const d = r2((desconto * v) / total);
    resto = r2(resto - d);
    return d;
  });
}

function itemMercadoria(numero: number, origemItem: string, prod: ProdutoIn | undefined, descricao: string, qtd: number, preco: number, perfil: PerfilFiscal | undefined, interestadual: boolean, pend: Pendencia[], extra?: string): ItemNota | null {
  if (!(qtd > 0) || !(preco >= 0)) {
    pend.push({ campo: `item ${numero}`, mensagem: `"${descricao}" está com quantidade ou preço inválido.`, quem: 'operador' });
    return null;
  }
  if (!prod) {
    pend.push({ campo: `item ${numero}`, mensagem: `"${descricao}" foi lançado como item avulso, sem cadastro. Cadastre-o no estoque (com NCM) para poder sair na nota.`, quem: 'loja' });
    return null;
  }
  if (prod.categoria === 'servico') {
    pend.push({ campo: `item ${numero}`, mensagem: `"${descricao}" é um serviço: serviço não vai em nota de mercadoria (vai na NFS-e).`, quem: 'operador' });
    return null;
  }
  const f = prod.fiscal || {};
  if (!f.ncm || !ncmValido(f.ncm)) pend.push({ campo: `ncm:${prod.id}`, mensagem: `Falta o NCM (8 números) de "${prod.nome}" no cadastro do produto — o contador informa.`, quem: 'contador' });
  if (f.cest && !cestValido(f.cest)) pend.push({ campo: `cest:${prod.id}`, mensagem: `O CEST de "${prod.nome}" precisa ter 7 números.`, quem: 'contador' });
  if (f.origem === undefined || f.origem === '' || !/^[0-8]$/.test(f.origem)) pend.push({ campo: `origem:${prod.id}`, mensagem: `Falta a origem da mercadoria de "${prod.nome}" (0 = nacional, 1 ou 2 = estrangeira…) no cadastro do produto.`, quem: 'contador' });
  if (!perfil) {
    pend.push({ campo: `perfil:${prod.id}`, mensagem: `Não há perfil fiscal confirmado para "${prod.nome}" (${prod.categoria}${prod.condicao ? `, ${prod.condicao}` : ''}). Cadastre em Configurações › Notas fiscais › Tributação.`, quem: 'contador' });
    return null;
  }
  const cfop = interestadual ? perfil.cfopForaEstado : perfil.cfopDentroEstado;
  if (!cfop) {
    pend.push({ campo: `cfop:${perfil.id}`, mensagem: `O perfil "${perfil.nome}" não tem CFOP para ${interestadual ? 'outro estado' : 'dentro do estado'}.`, quem: 'contador' });
    return null;
  }
  return {
    numero,
    origemItem,
    codigo: prod.sku || prod.id.slice(0, 20),
    descricao: descricao.slice(0, 120),
    ncm: soDigitos(f.ncm),
    cest: f.cest ? soDigitos(f.cest) : undefined,
    cfop: soDigitos(cfop),
    unidade: (f.unidade || 'UN').toUpperCase().slice(0, 6),
    quantidade: qtd,
    valorUnitario: r2(preco),
    valorBruto: r2(preco * qtd),
    desconto: 0,
    origemMercadoria: f.origem || '0',
    icmsSituacao: soDigitos(perfil.icmsSituacao),
    icmsAliquota: perfil.icmsAliquota,
    pisSituacao: soDigitos(perfil.pisSituacao),
    cofinsSituacao: soDigitos(perfil.cofinsSituacao),
    informacoesAdicionais: extra,
  };
}

function pagamentosDe(pags: { forma: string; valor: number }[], total: number, pend: Pendencia[]): PagamentoNota[] {
  const out: PagamentoNota[] = pags.filter((p) => p.valor > 0).map((p) => ({ forma: FORMA_TPAG[p.forma]?.codigo || '99', valor: r2(p.valor), descricao: FORMA_TPAG[p.forma]?.descricao }));
  if (!out.length) return [{ forma: '90', valor: 0 }];
  const soma = r2(out.reduce((t, p) => t + p.valor, 0));
  const dif = r2(total - soma);
  if (Math.abs(dif) <= 0.05) out[out.length - 1].valor = r2(out[out.length - 1].valor + dif);
  else if (dif < 0) {
    // pagou mais que o total (ex.: troco em dinheiro ou juros do cartão): informa só o valor da nota
    let sobra = -dif;
    for (let i = out.length - 1; i >= 0 && sobra > 0; i--) {
      const tira = Math.min(sobra, out[i].valor);
      out[i].valor = r2(out[i].valor - tira);
      sobra = r2(sobra - tira);
    }
    return out.filter((p) => p.valor > 0);
  } else pend.push({ campo: 'pagamentos', mensagem: `Os pagamentos (R$ ${soma.toFixed(2)}) não fecham com o total da nota (R$ ${total.toFixed(2)}).`, quem: 'operador' });
  return out;
}

const interestadualCom = (e: EmpresaFiscal, dest?: Pessoa) => !!dest?.endereco?.uf && dest.endereco.uf !== e.endereco.uf;

/** Regras de destinatário por modelo (NFC-e x NF-e). */
function conferirDestinatario(modelo: 'nfe' | 'nfce', e: EmpresaFiscal, dest: Pessoa | undefined, total: number, pend: Pendencia[], obrigatorioNFe = true) {
  if (modelo === 'nfce') {
    if (interestadualCom(e, dest)) pend.push({ campo: 'modelo', mensagem: 'NFC-e só pode ser emitida para venda dentro do estado. Este cliente é de outro estado: emita NF-e (modelo 55).', quem: 'operador' });
    if (dest?.inscricaoEstadual) pend.push({ campo: 'modelo', mensagem: 'O cliente tem inscrição estadual (empresa contribuinte): NFC-e não serve. Emita NF-e (modelo 55).', quem: 'operador' });
    if (total >= 200000) pend.push({ campo: 'modelo', mensagem: 'Acima de R$ 200.000 a NFC-e não é permitida: emita NF-e.', quem: 'operador' });
    return;
  }
  if (!obrigatorioNFe) return;
  if (!dest || (!dest.cpf && !dest.cnpj)) pend.push({ campo: 'destinatario', mensagem: 'A NF-e precisa do cliente com CPF ou CNPJ.', quem: 'operador' });
  if (dest && !dest.nome) pend.push({ campo: 'destinatario', mensagem: 'Falta o nome do cliente.', quem: 'operador' });
  if (dest && !enderecoCompleto(dest.endereco)) pend.push({ campo: 'endereco', mensagem: 'A NF-e precisa do endereço completo do cliente (rua, número, bairro, cidade, UF e CEP).', quem: 'operador' });
}

/** Venda do PDV → NFC-e (consumidor) ou NF-e (empresa, outro estado ou quando a loja preferir). */
export function prepararVenda(e: EmpresaFiscal, modelo: 'nfe' | 'nfce', venda: VendaIn, produtos: Record<string, ProdutoIn>, cliente?: ClienteIn, jaFaturados: Set<string> = new Set()): Preparo<NotaMercadoria> {
  const pend: Pendencia[] = [];
  const avisos: string[] = [];
  const { p: dest, problemas } = pessoa(cliente);
  problemas.forEach((m) => pend.push({ campo: 'destinatario', mensagem: m, quem: 'operador' }));
  const interestadual = interestadualCom(e, dest);
  if (!venda.itens.length) return { origemItens: [], pendencias: [{ campo: 'itens', mensagem: 'Esta venda não tem itens.', quem: 'operador' }], avisos };
  const itensVenda = venda.itens.map((it, i) => ({ it, chave: `item${i}` })).filter((x) => !jaFaturados.has(x.chave));
  if (!itensVenda.length) return { origemItens: [], pendencias: [{ campo: 'itens', mensagem: 'Todos os itens desta venda já estão em nota fiscal.', quem: 'operador' }], avisos };
  const itens: ItemNota[] = [];
  itensVenda.forEach(({ it, chave }, i) => {
    const prod = it.produtoId ? produtos[it.produtoId] : undefined;
    const item = itemMercadoria(i + 1, chave, prod, it.descricao, it.qtd, it.preco, perfilPara(e, 'venda', prod), interestadual, pend, it.imei ? `IMEI ${it.imei}` : undefined);
    if (item) itens.push(item);
  });
  const descontoTotal = jaFaturados.size ? 0 : venda.desconto;
  const descontos = ratearDesconto(itens.map((x) => x.valorBruto), descontoTotal);
  itens.forEach((x, i) => (x.desconto = descontos[i]));
  const total = r2(itens.reduce((t, x) => t + x.valorBruto - x.desconto, 0));
  conferirDestinatario(modelo, e, dest, total, pend);
  const perfil = perfilPara(e, 'venda', itensVenda[0].it.produtoId ? produtos[itensVenda[0].it.produtoId!] : undefined);
  if (venda.pagamentos.some((p) => p.forma === 'troca')) avisos.push('Esta venda recebeu um aparelho usado na troca: registre a entrada dele em Estoque › Compra de usado (nota de entrada), se o contador orientar.');
  const nota: NotaMercadoria = {
    modelo,
    operacao: 'venda',
    naturezaOperacao: perfil?.naturezaOperacao || 'Venda de mercadoria',
    tipoDocumento: 1,
    finalidade: 1,
    consumidorFinal: !dest?.inscricaoEstadual,
    presenca: 1,
    localDestino: interestadual ? 2 : 1,
    dataEmissao: new Date().toISOString(),
    destinatario: dest && (dest.cpf || dest.cnpj) ? dest : undefined,
    itens,
    pagamentos: pagamentosDe(venda.pagamentos, total, pend),
    valorTotal: total,
    informacoesAdicionais: [`Venda nº ${venda.numero}`, perfil?.informacoesAdicionais].filter(Boolean).join(' · '),
  };
  return { nota: pend.length ? undefined : nota, origemItens: itensVenda.map((x) => x.chave), pendencias: pend, avisos };
}

/**
 * OS → até duas notas: NFS-e da mão de obra e nota de mercadoria das peças.
 * Cada parte só sai uma vez (itens já faturados ficam de fora).
 */
export function prepararOS(e: EmpresaFiscal, parte: 'servico' | 'pecas', modeloPecas: 'nfe' | 'nfce', os: OSIn, produtos: Record<string, ProdutoIn>, cliente?: ClienteIn, jaFaturados: Set<string> = new Set()): Preparo<NotaServico | NotaMercadoria> {
  const pend: Pendencia[] = [];
  const { p: dest, problemas } = pessoa(cliente);
  problemas.forEach((m) => pend.push({ campo: 'destinatario', mensagem: m, quem: 'operador' }));
  const totalOS = os.itens.reduce((t, i) => t + i.qtd * i.preco, 0);
  const daParte = os.itens.filter((i) => (parte === 'servico' ? i.tipo === 'servico' : i.tipo === 'peca') && !jaFaturados.has(i.id));
  if (!daParte.length)
    return { origemItens: [], pendencias: [{ campo: 'itens', mensagem: parte === 'servico' ? 'Não há mão de obra a faturar nesta OS (ou ela já está em NFS-e).' : 'Não há peças a faturar nesta OS (ou já estão em nota).', quem: 'operador' }], avisos: [] };
  const valorParte = daParte.reduce((t, i) => t + i.qtd * i.preco, 0);
  const descontoParte = totalOS ? r2((os.desconto * valorParte) / totalOS) : 0;
  const aparelho = [os.aparelho.marca, os.aparelho.modelo].filter(Boolean).join(' ');

  if (parte === 'servico') {
    const s = e.servico;
    if (!s.itemListaServico || s.aliquotaIss === undefined || !s.confirmadoContador)
      pend.push({ campo: 'servico', mensagem: 'A tributação do serviço (item da lista, alíquota do ISS) ainda não foi confirmada pelo contador em Configurações › Notas fiscais.', quem: 'contador' });
    if (e.nfse.padrao === 'nacional' && !s.codigoTributacaoNacional)
      pend.push({ campo: 'servico', mensagem: 'Falta o código de tributação nacional do serviço (6 números) — o contador informa.', quem: 'contador' });
    const nota: NotaServico = {
      modelo: 'nfse',
      operacao: 'servico_os',
      dataEmissao: new Date().toISOString(),
      tomador: dest && (dest.cpf || dest.cnpj) ? dest : undefined,
      discriminacao: `Conserto de ${aparelho || 'aparelho'}${os.aparelho.imei ? ` (IMEI ${os.aparelho.imei})` : ''} — OS nº ${os.numero}: ${daParte.map((i) => `${i.qtd > 1 ? `${i.qtd}x ` : ''}${i.descricao}`).join('; ')}`.slice(0, 2000),
      valorServicos: r2(valorParte),
      desconto: descontoParte,
      itemListaServico: s.itemListaServico,
      codigoTributacaoNacional: s.codigoTributacaoNacional,
      codigoTributarioMunicipio: s.codigoTributarioMunicipio,
      aliquotaIss: s.aliquotaIss,
      issRetido: s.issRetido,
      codigoMunicipioPrestacao: e.endereco.codigoMunicipio,
      origemItens: daParte.map((i) => i.id),
    };
    return { nota: pend.length ? undefined : nota, origemItens: nota.origemItens, pendencias: pend, avisos: [] };
  }

  const interestadual = interestadualCom(e, dest);
  const itens: ItemNota[] = [];
  daParte.forEach((it, i) => {
    const prod = it.produtoId ? produtos[it.produtoId] : undefined;
    const perfil = perfilPara(e, 'pecas_os', prod) || perfilPara(e, 'venda', prod);
    const item = itemMercadoria(i + 1, it.id, prod, it.descricao, it.qtd, it.preco, perfil, interestadual, pend, `Peça empregada no conserto — OS nº ${os.numero}`);
    if (item) itens.push(item);
  });
  const descontos = ratearDesconto(itens.map((x) => x.valorBruto), descontoParte);
  itens.forEach((x, i) => (x.desconto = descontos[i]));
  const total = r2(itens.reduce((t, x) => t + x.valorBruto - x.desconto, 0));
  conferirDestinatario(modeloPecas, e, dest, total, pend);
  // pagamentos da OS proporcionais ao valor das peças
  const pagos = os.pagamentos.reduce((t, p) => t + p.valor, 0);
  const pags = pagos ? os.pagamentos.map((p) => ({ forma: p.forma, valor: r2((p.valor * total) / pagos) })) : [];
  const perfil = perfilPara(e, 'pecas_os', daParte[0].produtoId ? produtos[daParte[0].produtoId] : undefined) || perfilPara(e, 'venda');
  const nota: NotaMercadoria = {
    modelo: modeloPecas,
    operacao: 'pecas_os',
    naturezaOperacao: perfil?.naturezaOperacao || 'Venda de mercadoria',
    tipoDocumento: 1,
    finalidade: 1,
    consumidorFinal: !dest?.inscricaoEstadual,
    presenca: 1,
    localDestino: interestadual ? 2 : 1,
    dataEmissao: new Date().toISOString(),
    destinatario: dest && (dest.cpf || dest.cnpj) ? dest : undefined,
    itens,
    pagamentos: pags.length ? pagamentosDe(pags, total, pend) : [{ forma: '90', valor: 0 }],
    valorTotal: total,
    informacoesAdicionais: [`Peças empregadas no conserto — OS nº ${os.numero} (${aparelho})`, perfil?.informacoesAdicionais].filter(Boolean).join(' · '),
  };
  return { nota: pend.length ? undefined : nota, origemItens: daParte.map((i) => i.id), pendencias: pend, avisos: [] };
}

/** Compra de aparelho usado de pessoa física → NF-e de ENTRADA emitida pela loja. */
export function prepararCompraUsado(e: EmpresaFiscal, c: CompraIn): Preparo<NotaMercadoria> {
  const pend: Pendencia[] = [];
  const { p: vendedor, problemas } = pessoa(c.vendedor);
  problemas.forEach((m) => pend.push({ campo: 'vendedor', mensagem: m, quem: 'operador' }));
  if (!vendedor?.cpf) pend.push({ campo: 'vendedor', mensagem: 'A nota de entrada precisa do CPF de quem vendeu o aparelho.', quem: 'operador' });
  if (!enderecoCompleto(vendedor?.endereco)) pend.push({ campo: 'vendedor', mensagem: 'A nota de entrada precisa do endereço completo de quem vendeu (rua, número, bairro, cidade, UF e CEP).', quem: 'operador' });
  if (!(c.valor > 0)) pend.push({ campo: 'valor', mensagem: 'Informe o valor pago pelo aparelho.', quem: 'operador' });
  const perfil = perfilPara(e, 'compra_usado_pf', c.produto);
  if (!perfil) pend.push({ campo: 'perfil', mensagem: 'Não há perfil fiscal confirmado para "Compra de aparelho usado de pessoa física". O contador define CFOP e CST/CSOSN em Configurações › Notas fiscais › Tributação.', quem: 'contador' });
  const interestadual = interestadualCom(e, vendedor);
  const item = perfil ? itemMercadoria(1, 'aparelho', c.produto, c.descricao, 1, c.valor, perfil, interestadual, pend, c.imei ? `IMEI ${c.imei} — aparelho usado` : 'Aparelho usado') : null;
  const nota: NotaMercadoria = {
    modelo: 'nfe',
    operacao: 'compra_usado_pf',
    naturezaOperacao: perfil?.naturezaOperacao || '',
    tipoDocumento: 0,
    finalidade: 1,
    consumidorFinal: false,
    presenca: 1,
    localDestino: interestadual ? 2 : 1,
    dataEmissao: new Date().toISOString(),
    destinatario: vendedor,
    itens: item ? [item] : [],
    pagamentos: [{ forma: FORMA_TPAG[c.formaPagamento]?.codigo || '99', valor: r2(c.valor) }],
    valorTotal: r2(c.valor),
    informacoesAdicionais: ['Aparelho usado adquirido de pessoa física não contribuinte do ICMS', `Compra nº ${c.numero}`, perfil?.informacoesAdicionais].filter(Boolean).join(' · '),
  };
  return { nota: pend.length ? undefined : nota, origemItens: ['aparelho'], pendencias: pend, avisos: [] };
}

/** Devolução de mercadoria de uma nota de venda autorizada → NF-e de entrada, finalidade 4. */
export function prepararDevolucao(e: EmpresaFiscal, original: { chave?: string; nota: NotaMercadoria; numero?: string }, itensDevolvidos: { origemItem: string; quantidade: number }[], cliente?: ClienteIn): Preparo<NotaMercadoria> {
  const pend: Pendencia[] = [];
  if (!original.chave) pend.push({ campo: 'chave', mensagem: 'A nota de venda original não tem chave de acesso (não foi autorizada).', quem: 'operador' });
  const { p: dest, problemas } = pessoa(cliente || (original.nota.destinatario ? { nome: original.nota.destinatario.nome, documento: original.nota.destinatario.cpf || original.nota.destinatario.cnpj, endereco: original.nota.destinatario.endereco } : undefined));
  problemas.forEach((m) => pend.push({ campo: 'destinatario', mensagem: m, quem: 'operador' }));
  conferirDestinatario('nfe', e, dest, 0, pend);
  const perfil = perfilPara(e, 'devolucao_venda');
  if (!perfil) pend.push({ campo: 'perfil', mensagem: 'Não há perfil fiscal confirmado para "Devolução de venda" (CFOP de devolução, ex.: o contador informa). Cadastre em Configurações › Notas fiscais › Tributação.', quem: 'contador' });
  const interestadual = interestadualCom(e, dest);
  const itens: ItemNota[] = [];
  for (const d of itensDevolvidos) {
    const o = original.nota.itens.find((i) => i.origemItem === d.origemItem);
    if (!o || d.quantidade <= 0) continue;
    if (d.quantidade > o.quantidade) pend.push({ campo: 'quantidade', mensagem: `Não dá para devolver ${d.quantidade} de "${o.descricao}": a venda teve ${o.quantidade}.`, quem: 'operador' });
    const prop = d.quantidade / o.quantidade;
    if (perfil)
      itens.push({ ...o, numero: itens.length + 1, cfop: soDigitos(interestadual ? perfil.cfopForaEstado || '' : perfil.cfopDentroEstado), quantidade: d.quantidade, valorBruto: r2(o.valorUnitario * d.quantidade), desconto: r2(o.desconto * prop), icmsSituacao: soDigitos(perfil.icmsSituacao), pisSituacao: soDigitos(perfil.pisSituacao), cofinsSituacao: soDigitos(perfil.cofinsSituacao) });
  }
  if (!itens.length && perfil) pend.push({ campo: 'itens', mensagem: 'Escolha os itens e as quantidades devolvidas.', quem: 'operador' });
  const total = r2(itens.reduce((t, x) => t + x.valorBruto - x.desconto, 0));
  const nota: NotaMercadoria = {
    modelo: 'nfe',
    operacao: 'devolucao_venda',
    naturezaOperacao: perfil?.naturezaOperacao || '',
    tipoDocumento: 0,
    finalidade: 4,
    consumidorFinal: !dest?.inscricaoEstadual,
    presenca: 1,
    localDestino: interestadual ? 2 : 1,
    dataEmissao: new Date().toISOString(),
    destinatario: dest,
    itens,
    pagamentos: [{ forma: '90', valor: 0 }],
    valorTotal: total,
    informacoesAdicionais: [`Devolução referente à nota nº ${original.numero || ''} (chave ${original.chave || ''})`, perfil?.informacoesAdicionais].filter(Boolean).join(' · '),
    chavesReferenciadas: original.chave ? [soDigitos(original.chave)] : [],
  };
  return { nota: pend.length ? undefined : nota, origemItens: itens.map((i) => `dev-${i.origemItem}`), pendencias: pend, avisos: [] };
}

/** Sugestão do modelo para a venda (o operador pode trocar): NF-e quando o cliente é empresa/contribuinte ou de outro estado. */
export function modeloSugerido(e: EmpresaFiscal, cliente?: ClienteIn): ModeloDoc {
  const doc = soDigitos(cliente?.documento);
  const outroEstado = !!cliente?.endereco?.uf && cliente.endereco.uf !== e.endereco.uf;
  if (outroEstado || soDigitos(cliente?.inscricaoEstadual) || (!e.nfce.habilitado && e.nfe.habilitado)) return 'nfe';
  if (doc.length === 14 && e.nfe.habilitado && soDigitos(cliente?.inscricaoEstadual)) return 'nfe';
  return e.nfce.habilitado ? 'nfce' : 'nfe';
}
